from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.prompts import (
    ACADEMIC_COPILOT_PROMPT_VERSION as DEFAULT_ACADEMIC_COPILOT_PROMPT_VERSION,
    COPILOT_PROMPT_VERSION as DEFAULT_COPILOT_PROMPT_VERSION,
)

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_DEFAULT_ENV_FILE = _BACKEND_DIR / ".env"
LOCAL_DEV_ENVIRONMENTS = frozenset({"development", "dev", "local"})


def is_development_environment(environment: str) -> bool:
    """Return True only when ENVIRONMENT denotes a local development workspace."""
    return environment.strip().lower() in LOCAL_DEV_ENVIRONMENTS


def read_secret(value: SecretStr | str | None) -> str:
    """Extract raw string from a SecretStr or plain fallback string."""
    if isinstance(value, SecretStr):
        return value.get_secret_value()
    return str(value or "")


def normalize_database_url(raw_url: str) -> str:
    """Normalize bare postgresql:// URLs to psycopg v3 without altering other dialects."""
    cleaned = raw_url.strip()
    if not cleaned:
        return ""
    parsed = urlsplit(cleaned)
    scheme = parsed.scheme.lower()
    if scheme in {"postgresql", "postgresql+psycopg"}:
        suffix = cleaned[len(parsed.scheme) :]
        if not suffix.startswith("://") or not parsed.hostname or not parsed.path.strip("/"):
            raise ValueError(
                "DATABASE_URL must be a valid PostgreSQL connection URL including host and database name."
            )
        return f"postgresql+psycopg{suffix}"
    if not scheme or "://" not in cleaned:
        raise ValueError("DATABASE_URL must be a valid SQLAlchemy database URL.")
    return cleaned


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_DEFAULT_ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=True,
        hide_input_in_errors=True,
    )

    PROJECT_NAME: str = "STASIS.ai Legal Intelligence Engine"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # PostgreSQL + pgvector connection string
    DATABASE_URL: SecretStr = SecretStr("")
    DB_CONNECT_TIMEOUT_SECONDS: int = Field(default=5, gt=0)

    # Local storage path for uploaded legal PDFs (gitignored)
    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = Field(default=25, gt=0)
    MAX_CHUNK_CHARS: int = Field(default=1600, gt=0)

    # Local Ollama LLM configuration
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "qwen2.5:3b"
    OLLAMA_TIMEOUT_SECONDS: float = Field(default=120.0, gt=0)
    OLLAMA_TEMPERATURE: float = Field(default=0.0, ge=0.0)
    OLLAMA_NUM_CTX: int = Field(default=8192, gt=0)
    OLLAMA_SEED: int = 42
    OLLAMA_REPEAT_PENALTY: float = Field(default=1.05, gt=0.0)
    SENTENCE_TRANSFORMER_MODEL_NAME: str = ""
    CROSS_ENCODER_MODEL_NAME: str = ""
    PRELOAD_LOCAL_MODELS: bool = False
    EMBEDDING_DIMENSIONS: int = 384
    COPILOT_PROMPT_VERSION: str = DEFAULT_COPILOT_PROMPT_VERSION
    ACADEMIC_COPILOT_PROMPT_VERSION: str = DEFAULT_ACADEMIC_COPILOT_PROMPT_VERSION
    DEFAULT_TIMEZONE: str = "Asia/Kolkata"

    # Retrieval settings (PostgreSQL full-text keyword search + pgvector + RRF)
    RRF_K: int = 60
    TOP_K_PROVISIONS: int = 6
    RETRIEVAL_CANDIDATES: int = 30
    SEMANTIC_DISTANCE_THRESHOLD: float = 0.80
    RERANK_MIN_SCORE: float = -8.5

    # API authentication token enforced through X-Stasis-Api-Key
    STASIS_API_TOKEN: SecretStr = SecretStr("")

    # Public Evaluator Mode (gated behind STASIS_EVALUATOR_MODE=true; off by default)
    STASIS_EVALUATOR_MODE: bool = False
    STASIS_EVALUATOR_PASSWORD: SecretStr = SecretStr("")
    STASIS_EVALUATOR_PASSWORD_HASH: SecretStr = SecretStr("")
    STASIS_EVALUATOR_SESSION_SECRET: SecretStr = SecretStr("")
    STASIS_EVALUATOR_DATABASE_URL: SecretStr = SecretStr("")
    STASIS_EVALUATOR_COOKIE_SECURE: bool = True
    STASIS_EVALUATOR_COOKIE_SAMESITE: Literal["strict", "lax"] = "strict"
    STASIS_EVALUATOR_SESSION_TTL_SECONDS: int = Field(default=14400, gt=0)
    STASIS_EVALUATOR_IDLE_TIMEOUT_SECONDS: int = Field(default=1800, gt=0)
    STASIS_EVALUATOR_TRUSTED_PROXY_HOPS: int = Field(default=1, ge=0, le=5)
    STASIS_EVALUATOR_LOGIN_MAX_ATTEMPTS_PER_IP: int = Field(default=5, gt=0)
    STASIS_EVALUATOR_LOGIN_WINDOW_SECONDS: int = Field(default=300, gt=0)
    STASIS_EVALUATOR_LOGIN_GLOBAL_FAILURE_LIMIT: int = Field(default=20, gt=0)
    STASIS_EVALUATOR_LOGIN_LOCKOUT_SECONDS: int = Field(default=300, gt=0)
    STASIS_EVALUATOR_COPILOT_MAX_ATTEMPTS_PER_IP: int = Field(default=12, gt=0)
    STASIS_EVALUATOR_COPILOT_WINDOW_SECONDS: int = Field(default=300, gt=0)
    STASIS_EVALUATOR_COPILOT_CONCURRENCY: int = Field(default=1, ge=1, le=2)
    STASIS_EVALUATOR_COPILOT_TIMEOUT_SECONDS: float = Field(default=90.0, gt=0)
    STASIS_EVALUATOR_COPILOT_MAX_QUERY_CHARS: int = Field(default=600, ge=2, le=1500)
    STASIS_EVALUATOR_DIST_DIR: str = "../dist"
    STASIS_EVALUATOR_HOST: str = "127.0.0.1"
    STASIS_EVALUATOR_PORT: int = Field(default=8001, ge=1024, le=65535)

    ALLOWED_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    @property
    def is_development(self) -> bool:
        return is_development_environment(self.ENVIRONMENT)

    def get_database_url(self) -> str:
        return normalize_database_url(read_secret(self.DATABASE_URL))

    def get_evaluator_database_url(self) -> str:
        return normalize_database_url(read_secret(self.STASIS_EVALUATOR_DATABASE_URL))

    def get_active_database_url(self) -> str:
        if self.STASIS_EVALUATOR_MODE:
            return self.get_evaluator_database_url()
        return self.get_database_url()

    def get_api_token(self) -> str:
        return read_secret(self.STASIS_API_TOKEN).strip()

    def get_evaluator_password(self) -> str:
        return read_secret(self.STASIS_EVALUATOR_PASSWORD)

    def get_evaluator_password_hash(self) -> str:
        return read_secret(self.STASIS_EVALUATOR_PASSWORD_HASH).strip()

    def get_evaluator_session_secret(self) -> str:
        return read_secret(self.STASIS_EVALUATOR_SESSION_SECRET).strip()

    @field_validator("DATABASE_URL", "STASIS_EVALUATOR_DATABASE_URL", mode="after")
    @classmethod
    def _validate_and_normalize_database_url(cls, value: SecretStr) -> SecretStr:
        raw_db_url = read_secret(value)
        if not raw_db_url.strip():
            return SecretStr("")
        return SecretStr(normalize_database_url(raw_db_url))

    @model_validator(mode="after")
    def _validate_security_posture(self) -> "Settings":
        self.ENVIRONMENT = self.ENVIRONMENT.strip() or "development"
        if any(origin.strip() == "*" for origin in self.ALLOWED_ORIGINS):
            raise ValueError(
                "Wildcard '*' is not allowed in ALLOWED_ORIGINS; configure explicit origins."
            )
        if not self.is_development and not self.STASIS_EVALUATOR_MODE and not self.get_api_token():
            raise ValueError(
                "STASIS_API_TOKEN must be configured when ENVIRONMENT is not a local development environment."
            )
        if self.STASIS_EVALUATOR_MODE:
            self._validate_evaluator_settings()
        return self

    def _validate_evaluator_settings(self) -> None:
        password = self.get_evaluator_password()
        password_hash = self.get_evaluator_password_hash()
        if password_hash:
            parts = password_hash.split("$")
            if len(parts) != 3 or parts[0] != "scrypt" or not parts[1] or not parts[2]:
                raise ValueError(
                    "STASIS_EVALUATOR_PASSWORD_HASH must use the scrypt$<salt_hex>$<hash_hex> format."
                )
            try:
                bytes.fromhex(parts[1])
                bytes.fromhex(parts[2])
            except ValueError as exc:
                raise ValueError(
                    "STASIS_EVALUATOR_PASSWORD_HASH contains invalid hex encoding."
                ) from exc
        elif len(password.strip()) < 20:
            raise ValueError(
                "STASIS_EVALUATOR_PASSWORD must be at least 20 characters in evaluator mode."
            )

        if len(self.get_evaluator_session_secret()) < 32:
            raise ValueError(
                "STASIS_EVALUATOR_SESSION_SECRET must be at least 32 characters in evaluator mode."
            )

        eval_db_url = self.get_evaluator_database_url()
        if not eval_db_url:
            raise ValueError(
                "STASIS_EVALUATOR_DATABASE_URL must be configured when STASIS_EVALUATOR_MODE=true."
            )
        dev_db_url = self.get_database_url()
        if dev_db_url:
            parsed_eval = urlsplit(eval_db_url)
            parsed_dev = urlsplit(dev_db_url)
            if (
                eval_db_url == dev_db_url
                or (
                    (parsed_eval.hostname or "").lower() == (parsed_dev.hostname or "").lower()
                    and parsed_eval.port == parsed_dev.port
                    and parsed_eval.path.strip("/") == parsed_dev.path.strip("/")
                )
            ):
                raise ValueError(
                    "STASIS_EVALUATOR_DATABASE_URL must target a separate demo database from DATABASE_URL."
                )

        if self.STASIS_EVALUATOR_HOST.strip().lower() not in {"127.0.0.1", "localhost", "::1"}:
            raise ValueError(
                "STASIS_EVALUATOR_HOST must remain bound to a loopback address (127.0.0.1, localhost, or ::1)."
            )


settings = Settings()
