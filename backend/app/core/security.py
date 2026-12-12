"""API token authentication enforced via X-Stasis-Api-Key or Evaluator Session."""

import hmac

from fastapi import HTTPException, Request, Security
from fastapi.security import APIKeyHeader

from app.core.config import settings

_api_key_header = APIKeyHeader(name="X-Stasis-Api-Key", auto_error=False)


def require_api_key(
    request: Request,
    api_key: str | None = Security(_api_key_header),
) -> None:
    """Enforce evaluator session in evaluator mode, or X-Stasis-Api-Key otherwise."""
    active_config = getattr(request.app.state, "config", settings)
    if active_config.STASIS_EVALUATOR_MODE:
        session_payload = getattr(request.state, "evaluator_session", None)
        if isinstance(session_payload, dict) and session_payload.get("role") == "evaluator":
            return
        raise HTTPException(
            status_code=401,
            detail="Authentication required.",
        )

    expected_token = settings.get_api_token()
    if not expected_token:
        if settings.is_development:
            return
        raise HTTPException(
            status_code=503,
            detail="API authentication is not configured for this environment.",
        )
    if not api_key or not hmac.compare_digest(
        api_key.encode("utf-8"), expected_token.encode("utf-8")
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing API key.",
        )
