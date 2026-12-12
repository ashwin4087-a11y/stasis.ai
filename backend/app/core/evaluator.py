"""Evaluator mode security primitives using Python stdlib only."""

from __future__ import annotations

import asyncio
import base64
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
import hashlib
import hmac
import ipaddress
import json
import logging
import re
import secrets
import threading
import time

from fastapi import Request
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import Settings

logger = logging.getLogger(__name__)

SESSION_COOKIE_NAME = "stasis_evaluator_session"
_LOOPBACK_NAMES = frozenset({"localhost", "127.0.0.1", "::1"})
_DOCUMENT_CHUNKS_RE = re.compile(r"^/api/v1/documents/([^/]+)/chunks$")
_STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

EVALUATOR_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "font-src 'self'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes | None:
    try:
        padding = "=" * (-len(text) % 4)
        return base64.urlsafe_b64decode((text + padding).encode("ascii"))
    except Exception:
        return None


def hash_evaluator_password(password: str, *, salt: bytes | None = None) -> str:
    """Create a stdlib scrypt password hash string (`scrypt$<salt_hex>$<digest_hex>`)."""
    salt_bytes = salt if salt is not None else secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt_bytes.hex()}${digest.hex()}"


def verify_evaluator_password(candidate: str | None, config: Settings) -> bool:
    """Verify the shared evaluator password in constant time without disclosing specifics."""
    candidate_bytes = (candidate or "").encode("utf-8")
    stored_hash = config.get_evaluator_password_hash()
    if stored_hash:
        parts = stored_hash.split("$")
        if len(parts) == 3 and parts[0] == "scrypt":
            try:
                salt_bytes = bytes.fromhex(parts[1])
                expected_digest = bytes.fromhex(parts[2])
            except ValueError:
                salt_bytes = b"\x00" * 16
                expected_digest = b"\x00" * 32
                actual_digest = hashlib.scrypt(
                    candidate_bytes, salt=salt_bytes, n=2**14, r=8, p=1, dklen=32
                )
                hmac.compare_digest(actual_digest, expected_digest)
                return False
            actual_digest = hashlib.scrypt(
                candidate_bytes,
                salt=salt_bytes,
                n=2**14,
                r=8,
                p=1,
                dklen=len(expected_digest),
            )
            return bool(candidate) and hmac.compare_digest(actual_digest, expected_digest)

    expected = config.get_evaluator_password()
    expected_bytes = expected.encode("utf-8")
    matches = hmac.compare_digest(candidate_bytes, expected_bytes)
    return bool(candidate) and bool(expected) and matches


def create_session_token(
    config: Settings,
    *,
    now: int | None = None,
) -> str:
    """Mint a newly signed HMAC-SHA256 session cookie token."""
    current = int(time.time()) if now is None else int(now)
    exp = current + config.STASIS_EVALUATOR_SESSION_TTL_SECONDS
    idle_exp = min(exp, current + config.STASIS_EVALUATOR_IDLE_TIMEOUT_SECONDS)
    payload = {
        "role": "evaluator",
        "iat": current,
        "exp": exp,
        "idle_exp": idle_exp,
        "sid": secrets.token_urlsafe(16),
    }
    return _sign_payload(payload, config.get_evaluator_session_secret())


def refresh_session_token(
    session_payload: dict[str, object],
    config: Settings,
    *,
    now: int | None = None,
) -> str:
    """Extend idle timeout up to the fixed absolute session expiry."""
    current = int(time.time()) if now is None else int(now)
    exp = int(session_payload["exp"])  # type: ignore[arg-type]
    idle_exp = min(exp, current + config.STASIS_EVALUATOR_IDLE_TIMEOUT_SECONDS)
    updated = {
        "role": "evaluator",
        "iat": int(session_payload["iat"]),  # type: ignore[arg-type]
        "exp": exp,
        "idle_exp": idle_exp,
        "sid": str(session_payload["sid"]),
    }
    return _sign_payload(updated, config.get_evaluator_session_secret())


def _sign_payload(payload: dict[str, object], secret: str) -> str:
    raw_json = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = _b64u_encode(raw_json)
    sig = hmac.new(
        secret.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{payload_b64}.{_b64u_encode(sig)}"


def verify_session_token(
    token: str | None,
    config: Settings,
    *,
    now: int | None = None,
) -> dict[str, object] | None:
    """Verify HMAC signature, role, absolute expiry, and idle timeout."""
    if not token or "." not in token:
        return None
    secret = config.get_evaluator_session_secret()
    if not secret:
        return None
    parts = token.split(".")
    if len(parts) != 2:
        return None
    payload_b64, sig_b64 = parts
    expected_sig = _b64u_encode(
        hmac.new(
            secret.encode("utf-8"),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
    )
    if not hmac.compare_digest(sig_b64, expected_sig):
        return None
    raw_payload = _b64u_decode(payload_b64)
    if raw_payload is None:
        return None
    try:
        payload = json.loads(raw_payload.decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict) or payload.get("role") != "evaluator":
        return None
    exp = payload.get("exp")
    idle_exp = payload.get("idle_exp")
    iat = payload.get("iat")
    sid = payload.get("sid")
    if (
        not isinstance(exp, int)
        or not isinstance(idle_exp, int)
        or not isinstance(iat, int)
        or not isinstance(sid, str)
        or not sid
    ):
        return None
    current = int(time.time()) if now is None else int(now)
    if current >= exp or current >= idle_exp:
        return None
    return payload


def _parse_ip(candidate: str) -> str | None:
    cleaned = candidate.strip()
    if not cleaned:
        return None
    if cleaned.startswith("[") and "]" in cleaned:
        cleaned = cleaned[1 : cleaned.index("]")]
    elif cleaned.count(":") == 1 and "." in cleaned:
        cleaned = cleaned.split(":", 1)[0]
    try:
        addr = ipaddress.ip_address(cleaned)
    except ValueError:
        return None
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return str(addr.ipv4_mapped)
    return str(addr)


def is_loopback_peer(host: str | None) -> bool:
    """Return True only when the direct TCP peer address is loopback."""
    if not host:
        return False
    lowered = host.strip().lower()
    if lowered in _LOOPBACK_NAMES:
        return True
    parsed = _parse_ip(lowered)
    if not parsed:
        return False
    return ipaddress.ip_address(parsed).is_loopback


def extract_client_ip(request: Request, trusted_proxy_hops: int) -> str:
    """Extract client IP, trusting forwarded headers only when the direct peer is loopback."""
    direct_host = request.client.host if request.client else None
    if not is_loopback_peer(direct_host) or trusted_proxy_hops <= 0:
        return _parse_ip(direct_host or "") or (direct_host or "unknown")

    xff = request.headers.get("X-Forwarded-For", "")
    if xff.strip():
        ips = [ip for part in xff.split(",") if (ip := _parse_ip(part))]
        if ips:
            index = max(0, len(ips) - trusted_proxy_hops)
            return ips[index]

    for header_name in ("X-Real-IP", "True-Client-IP"):
        raw = request.headers.get(header_name, "")
        if parsed := _parse_ip(raw):
            return parsed

    forwarded = request.headers.get("Forwarded", "")
    if forwarded:
        match = re.search(r'for=(?:"?\[?([^;\s",]+)\]?"?)', forwarded, re.IGNORECASE)
        if match and (parsed := _parse_ip(match.group(1))):
            return parsed

    return _parse_ip(direct_host or "") or (direct_host or "unknown")


class LoginRateLimiter:
    """In-memory per-IP and global failure rate limiter for evaluator login."""

    def __init__(
        self,
        *,
        max_attempts_per_ip: int,
        window_seconds: int,
        global_failure_limit: int,
        lockout_seconds: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max_attempts_per_ip = max_attempts_per_ip
        self._window_seconds = float(window_seconds)
        self._global_failure_limit = global_failure_limit
        self._lockout_seconds = float(lockout_seconds)
        self._clock = clock
        self._lock = threading.Lock()
        self._ip_failures: dict[str, deque[float]] = {}
        self._global_failures: deque[float] = deque()
        self._global_lockout_until: float = 0.0
        self._success_count: int = 0
        self._failure_count: int = 0

    def _prune(self, queue: deque[float], now: float) -> None:
        cutoff = now - self._window_seconds
        while queue and queue[0] <= cutoff:
            queue.popleft()

    def check_allowed(self, client_ip: str) -> tuple[bool, int]:
        now = self._clock()
        with self._lock:
            if now < self._global_lockout_until:
                retry = max(1, int(self._global_lockout_until - now))
                return False, retry
            ip_queue = self._ip_failures.get(client_ip)
            if ip_queue is not None:
                self._prune(ip_queue, now)
                if len(ip_queue) >= self._max_attempts_per_ip:
                    retry = max(1, int(ip_queue[0] + self._window_seconds - now))
                    return False, retry
            return True, 0

    def record_failure(self, client_ip: str) -> tuple[int, int]:
        now = self._clock()
        with self._lock:
            self._failure_count += 1
            ip_queue = self._ip_failures.setdefault(client_ip, deque())
            self._prune(ip_queue, now)
            ip_queue.append(now)

            self._prune(self._global_failures, now)
            self._global_failures.append(now)
            if len(self._global_failures) >= self._global_failure_limit:
                self._global_lockout_until = now + self._lockout_seconds
                self._global_failures.clear()
            return len(ip_queue), self._failure_count

    def record_success(self, client_ip: str) -> int:
        with self._lock:
            self._ip_failures.pop(client_ip, None)
            self._success_count += 1
            return self._success_count


class SlidingWindowRateLimiter:
    """In-memory per-IP sliding window rate limiter for expensive Copilot requests."""

    def __init__(
        self,
        *,
        max_requests: int,
        window_seconds: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max_requests = max_requests
        self._window_seconds = float(window_seconds)
        self._clock = clock
        self._lock = threading.Lock()
        self._requests: dict[str, deque[float]] = {}

    def allow(self, client_ip: str) -> tuple[bool, int]:
        now = self._clock()
        cutoff = now - self._window_seconds
        with self._lock:
            queue = self._requests.setdefault(client_ip, deque())
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if len(queue) >= self._max_requests:
                retry = max(1, int(queue[0] + self._window_seconds - now))
                return False, retry
            queue.append(now)
            return True, 0


@dataclass
class EvaluatorRuntimeState:
    config: Settings
    login_limiter: LoginRateLimiter
    copilot_limiter: SlidingWindowRateLimiter
    copilot_semaphore: asyncio.Semaphore

    @classmethod
    def from_settings(
        cls,
        config: Settings,
        *,
        clock: Callable[[], float] = time.monotonic,
    ) -> "EvaluatorRuntimeState":
        return cls(
            config=config,
            login_limiter=LoginRateLimiter(
                max_attempts_per_ip=config.STASIS_EVALUATOR_LOGIN_MAX_ATTEMPTS_PER_IP,
                window_seconds=config.STASIS_EVALUATOR_LOGIN_WINDOW_SECONDS,
                global_failure_limit=config.STASIS_EVALUATOR_LOGIN_GLOBAL_FAILURE_LIMIT,
                lockout_seconds=config.STASIS_EVALUATOR_LOGIN_LOCKOUT_SECONDS,
                clock=clock,
            ),
            copilot_limiter=SlidingWindowRateLimiter(
                max_requests=config.STASIS_EVALUATOR_COPILOT_MAX_ATTEMPTS_PER_IP,
                window_seconds=config.STASIS_EVALUATOR_COPILOT_WINDOW_SECONDS,
                clock=clock,
            ),
            copilot_semaphore=asyncio.Semaphore(config.STASIS_EVALUATOR_COPILOT_CONCURRENCY),
        )


def is_public_evaluator_route(method: str, path: str) -> bool:
    """Explicit allowlist of unauthenticated routes in evaluator mode."""
    normalized_method = method.upper()
    if normalized_method in {"GET", "HEAD"}:
        if path in {"/", "/login", "/health", "/api/v1/health", "/robots.txt"}:
            return True
        if path.startswith("/assets/") or path.startswith("/src/assets/"):
            return True
        return False
    if normalized_method == "POST" and path in {"/api/auth/login", "/api/auth/logout"}:
        return True
    return False


def is_evaluator_read_route_allowed(method: str, path: str) -> bool:
    """Explicit allowlist of authenticated read-only routes for role='evaluator'."""
    normalized_method = method.upper()
    if normalized_method in {"GET", "HEAD"}:
        if path in {"/api/auth/session", "/api/v1/documents/"}:
            return True
        match = _DOCUMENT_CHUNKS_RE.match(path)
        if match and match.group(1) != "storage":
            return True
        return False
    if normalized_method == "POST":
        return path in {
            "/api/auth/logout",
            "/api/v1/documents/compare",
            "/api/v1/copilot/",
        }
    return False


def has_valid_csrf_proof(request: Request) -> bool:
    """Require custom header or application/json content-type on state-changing requests."""
    if request.method.upper() not in _STATE_CHANGING_METHODS:
        return True
    if request.headers.get("X-Requested-With", "").strip():
        return True
    content_type = request.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
    return content_type == "application/json"


def apply_evaluator_security_headers(response, path: str) -> None:
    response.headers["Content-Security-Policy"] = EVALUATOR_CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"


def set_session_cookie(response, token: str, config: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=config.STASIS_EVALUATOR_SESSION_TTL_SECONDS,
        path="/",
        httponly=True,
        secure=config.STASIS_EVALUATOR_COOKIE_SECURE,
        samesite=config.STASIS_EVALUATOR_COOKIE_SAMESITE,
    )


def clear_session_cookie(response, config: Settings) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=config.STASIS_EVALUATOR_COOKIE_SECURE,
        samesite=config.STASIS_EVALUATOR_COOKIE_SAMESITE,
    )


class EvaluatorSecurityMiddleware(BaseHTTPMiddleware):
    """Default-deny enforcement, CSRF protection, session validation, and security headers."""

    async def dispatch(self, request: Request, call_next):
        config: Settings = getattr(request.app.state, "config", None)
        state: EvaluatorRuntimeState | None = getattr(request.app.state, "evaluator", None)
        if not config or not config.STASIS_EVALUATOR_MODE or state is None:
            return await call_next(request)

        path = request.url.path
        method = request.method.upper()
        request.state.evaluator_session = None

        if method in {"GET", "HEAD"} and path == "/robots.txt":
            response = PlainTextResponse("User-agent: *\nDisallow: /\n", status_code=200)
            apply_evaluator_security_headers(response, path)
            return response

        if method in _STATE_CHANGING_METHODS and not has_valid_csrf_proof(request):
            response = JSONResponse(
                status_code=403,
                content={"detail": "Missing required CSRF protection header."},
            )
            apply_evaluator_security_headers(response, path)
            return response

        if is_public_evaluator_route(method, path):
            response = await call_next(request)
            apply_evaluator_security_headers(response, path)
            return response

        raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
        session_payload = verify_session_token(raw_cookie, config)
        if session_payload is None:
            response = JSONResponse(
                status_code=401,
                content={"detail": "Authentication required."},
            )
            if raw_cookie:
                clear_session_cookie(response, config)
            apply_evaluator_security_headers(response, path)
            return response

        request.state.evaluator_session = session_payload

        if not is_evaluator_read_route_allowed(method, path):
            response = JSONResponse(
                status_code=403,
                content={"detail": "This action is disabled in read-only evaluator mode."},
            )
            apply_evaluator_security_headers(response, path)
            return response

        response = await call_next(request)
        if response.status_code < 500 and path != "/api/auth/logout":
            refreshed = refresh_session_token(session_payload, config)
            set_session_cookie(response, refreshed, config)
        apply_evaluator_security_headers(response, path)
        return response
