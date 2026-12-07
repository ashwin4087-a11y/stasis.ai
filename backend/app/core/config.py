from pathlib import Path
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

    def get_api_token(self) -> str:
        return read_secret(self.STASIS_API_TOKEN).strip()

    @field_validator("DATABASE_URL", mode="after")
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
        if not self.is_development and not self.get_api_token():
            raise ValueError(
                "STASIS_API_TOKEN must be configured when ENVIRONMENT is not a local development environment."
            )
        return self


settings = Settings()
