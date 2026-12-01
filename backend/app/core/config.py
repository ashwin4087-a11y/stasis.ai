from pydantic_settings import BaseSettings
from pydantic import Field
from typing import List


class Settings(BaseSettings):
    PROJECT_NAME: str = "STASIS.ai Legal Intelligence Engine"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # PostgreSQL + pgvector connection string
    DATABASE_URL: str = "postgresql+psycopg://user:password@localhost:5432/stasis_db"

    # Local storage path for uploaded legal PDFs (gitignored)
    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = 25

    # External LLM key and model configuration (kept in environment variables)
    GEMINI_API_KEY: str = ""
    COPILOT_MODEL_NAME: str = "gemini-4-hydrogen"
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "qwen2.5:3b"
    OLLAMA_TIMEOUT_SECONDS: float = Field(default=120.0, gt=0)
    COPILOT_PROMPT_VERSION: str = "v1.0.0"
    DEFAULT_TIMEZONE: str = "Asia/Kolkata"

    # Retrieval settings (PostgreSQL full-text keyword search + pgvector + RRF)
    RRF_K: int = 60
    TOP_K_PROVISIONS: int = 6
    CROSS_ENCODER_ENABLED: bool = False

    # Optional API authentication token, enforced through X-Stasis-Api-Key when configured
    STASIS_API_TOKEN: str = ""

    ALLOWED_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173"]

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
