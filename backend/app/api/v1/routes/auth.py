"""Authentication routes for Public Evaluator Mode."""

import json
import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.core.config import Settings, settings
from app.core.evaluator import (
    EvaluatorRuntimeState,
    clear_session_cookie,
    create_session_token,
    extract_client_ip,
    set_session_cookie,
    verify_evaluator_password,
)

router = APIRouter()
logger = logging.getLogger(__name__)
_MAX_LOGIN_BODY_BYTES = 4096


def _require_evaluator_mode(request: Request) -> tuple[Settings, EvaluatorRuntimeState]:
    config: Settings = getattr(request.app.state, "config", settings)
    state: EvaluatorRuntimeState | None = getattr(request.app.state, "evaluator", None)
    if not config.STASIS_EVALUATOR_MODE or state is None:
        raise HTTPException(status_code=404, detail="Not Found")
    return config, state


@router.post("/login")
async def evaluator_login(request: Request) -> JSONResponse:
    """Authenticate shared evaluator password and issue a signed HttpOnly cookie."""
    config, state = _require_evaluator_mode(request)
    client_ip = extract_client_ip(request, config.STASIS_EVALUATOR_TRUSTED_PROXY_HOPS)

    allowed, retry_after = state.login_limiter.check_allowed(client_ip)
    if not allowed:
        logger.warning("Evaluator login rate-limited (client_ip=%s).", client_ip)
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": str(retry_after)},
            content={"detail": "Too many login attempts. Please wait and try again."},
        )

    candidate_password: str | None = None
    try:
        raw_body = await request.body()
        if len(raw_body) <= _MAX_LOGIN_BODY_BYTES:
            parsed = json.loads(raw_body.decode("utf-8"))
            if (
                isinstance(parsed, dict)
                and set(parsed.keys()) <= {"password"}
                and isinstance(parsed.get("password"), str)
            ):
                candidate_password = parsed["password"]
    except Exception:
        candidate_password = None

    if not verify_evaluator_password(candidate_password, config):
        ip_failures, total_failures = state.login_limiter.record_failure(client_ip)
        logger.warning(
            "Evaluator login failed (client_ip=%s ip_failures=%d total_failures=%d).",
            client_ip,
            ip_failures,
            total_failures,
        )
        return JSONResponse(
            status_code=401,
            content={"detail": "Invalid credentials"},
        )

    total_successes = state.login_limiter.record_success(client_ip)
    logger.info(
        "Evaluator login succeeded (client_ip=%s total_successes=%d).",
        client_ip,
        total_successes,
    )
    token = create_session_token(config)
    response = JSONResponse(status_code=200, content={"role": "evaluator"})
    set_session_cookie(response, token, config)
    return response


@router.post("/logout")
async def evaluator_logout(request: Request) -> JSONResponse:
    """Clear the evaluator session cookie."""
    config, _state = _require_evaluator_mode(request)
    response = JSONResponse(status_code=200, content={"status": "logged_out"})
    clear_session_cookie(response, config)
    return response


@router.get("/session")
async def evaluator_session(request: Request) -> dict[str, str]:
    """Return the authenticated session role only."""
    _require_evaluator_mode(request)
    session_payload = getattr(request.state, "evaluator_session", None)
    if not isinstance(session_payload, dict) or session_payload.get("role") != "evaluator":
        raise HTTPException(status_code=401, detail="Authentication required.")
    return {"role": "evaluator"}
