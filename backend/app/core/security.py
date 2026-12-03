"""Optional API token authentication enforced via X-Stasis-Api-Key."""

import hmac

from fastapi import HTTPException, Security
from fastapi.security import APIKeyHeader

from app.core.config import settings

_api_key_header = APIKeyHeader(name="X-Stasis-Api-Key", auto_error=False)


def require_api_key(
    api_key: str | None = Security(_api_key_header),
) -> None:
    """Enforce X-Stasis-Api-Key with constant-time comparison when STASIS_API_TOKEN is set."""
    expected_token = settings.STASIS_API_TOKEN.strip()
    if not expected_token:
        return
    if not api_key or not hmac.compare_digest(
        api_key.encode("utf-8"), expected_token.encode("utf-8")
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing API key.",
        )
