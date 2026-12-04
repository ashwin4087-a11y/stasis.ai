from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.prompts import (
    ACADEMIC_COPILOT_PROMPT_VERSION as DEFAULT_ACADEMIC_COPILOT_PROMPT_VERSION,
    COPILOT_PROMPT_VERSION as DEFAULT_COPILOT_PROMPT_VERSION,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=True)

    PROJECT_NAME: str = "STASIS.ai Legal Intelligence Engine"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # PostgreSQL + pgvector connection string
    DATABASE_URL: str = ""

    # Local storage path for uploaded legal PDFs (gitignored)
    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = 25
    MAX_CHUNK_CHARS: int = 1600

    # External LLM key and model configuration (kept in environment variables)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL_NAME: str = ""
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

    # Optional API authentication token, enforced through X-Stasis-Api-Key when configured
    STASIS_API_TOKEN: str = ""

    ALLOWED_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


settings = Settings()
