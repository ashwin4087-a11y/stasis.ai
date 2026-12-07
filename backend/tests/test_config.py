from pathlib import Path

import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import _DEFAULT_ENV_FILE, Settings


def test_ollama_settings_have_local_defaults() -> None:
    config = Settings(_env_file=None)

    assert config.OLLAMA_BASE_URL == "http://localhost:11434"
    assert config.OLLAMA_MODEL == "qwen2.5:3b"
    assert config.OLLAMA_TIMEOUT_SECONDS == 120.0
    assert config.OLLAMA_TEMPERATURE == 0.0
    assert config.OLLAMA_NUM_CTX == 8192
    assert config.OLLAMA_SEED == 42
    assert config.OLLAMA_REPEAT_PENALTY == 1.05


def test_ollama_settings_can_be_overridden() -> None:
    config = Settings(
        _env_file=None,
        OLLAMA_BASE_URL="http://127.0.0.1:11435",
        OLLAMA_MODEL="qwen2.5:7b",
        OLLAMA_TIMEOUT_SECONDS=45,
        OLLAMA_TEMPERATURE=0.2,
        OLLAMA_NUM_CTX=4096,
        OLLAMA_SEED=99,
        OLLAMA_REPEAT_PENALTY=1.2,
    )

    assert config.OLLAMA_BASE_URL == "http://127.0.0.1:11435"
    assert config.OLLAMA_MODEL == "qwen2.5:7b"
    assert config.OLLAMA_TIMEOUT_SECONDS == 45.0
    assert config.OLLAMA_TEMPERATURE == 0.2
    assert config.OLLAMA_NUM_CTX == 4096
    assert config.OLLAMA_SEED == 99
    assert config.OLLAMA_REPEAT_PENALTY == 1.2


def test_ollama_timeout_must_be_positive() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, OLLAMA_TIMEOUT_SECONDS=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, OLLAMA_NUM_CTX=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, OLLAMA_TEMPERATURE=-0.1)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, OLLAMA_REPEAT_PENALTY=0)


def test_retrieval_threshold_defaults_and_overrides() -> None:
    config = Settings(_env_file=None)
    assert config.SEMANTIC_DISTANCE_THRESHOLD == 0.80
    assert config.RERANK_MIN_SCORE == -8.5

    overridden = Settings(
        _env_file=None,
        SEMANTIC_DISTANCE_THRESHOLD=0.75,
        RERANK_MIN_SCORE=-5.0,
    )
    assert overridden.SEMANTIC_DISTANCE_THRESHOLD == 0.75
    assert overridden.RERANK_MIN_SCORE == -5.0


def test_prompt_versions_share_single_source_of_truth() -> None:
    from app.core.domains import ACADEMIC_DOMAIN_PROFILE, LEGAL_DOMAIN_PROFILE
    from app.core.prompts import (
        ACADEMIC_COPILOT_PROMPT_VERSION,
        COPILOT_PROMPT_VERSION,
    )

    config = Settings(_env_file=None)
    assert config.COPILOT_PROMPT_VERSION == COPILOT_PROMPT_VERSION
    assert LEGAL_DOMAIN_PROFILE.prompt_version == COPILOT_PROMPT_VERSION
    assert config.ACADEMIC_COPILOT_PROMPT_VERSION == ACADEMIC_COPILOT_PROMPT_VERSION
    assert ACADEMIC_DOMAIN_PROFILE.prompt_version == ACADEMIC_COPILOT_PROMPT_VERSION


def test_model_preload_is_opt_in_only(monkeypatch) -> None:
    from fastapi.testclient import TestClient

    from app import main
    from app.core.config import settings

    config = Settings(_env_file=None)
    assert config.PRELOAD_LOCAL_MODELS is False

    calls: list[str] = []
    monkeypatch.setattr(main, "warmup_local_models", lambda: calls.append("warmed"))

    monkeypatch.setattr(settings, "PRELOAD_LOCAL_MODELS", False)
    with TestClient(main.app):
        pass
    assert calls == []

    monkeypatch.setattr(settings, "PRELOAD_LOCAL_MODELS", True)
    with TestClient(main.app):
        pass
    assert calls == ["warmed"]


def test_env_file_is_anchored_to_backend_directory(monkeypatch, tmp_path) -> None:
    expected_env = Path(__file__).resolve().parents[1] / ".env"
    assert _DEFAULT_ENV_FILE == expected_env
    assert Settings.model_config["env_file"] == expected_env

    # Loading default settings stays anchored regardless of current working directory.
    monkeypatch.chdir(tmp_path)
    isolated = tmp_path / "isolated.env"
    isolated.write_text("OLLAMA_MODEL=cwd-override\n", encoding="utf-8")
    loaded = Settings(_env_file=isolated)
    assert loaded.OLLAMA_MODEL == "cwd-override"


def test_sensitive_settings_use_secret_str_and_mask_values() -> None:
    config = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DATABASE_URL="postgresql+psycopg://postgres:super-db-pass@localhost:5432/stasis_ai",
        STASIS_API_TOKEN="super-api-secret",
    )

    assert isinstance(config.DATABASE_URL, SecretStr)
    assert isinstance(config.STASIS_API_TOKEN, SecretStr)
    assert config.get_database_url() == (
        "postgresql+psycopg://postgres:super-db-pass@localhost:5432/stasis_ai"
    )
    assert config.get_api_token() == "super-api-secret"
    assert "super-db-pass" not in repr(config)
    assert "super-api-secret" not in repr(config)
    assert "super-db-pass" not in str(config)
    assert "super-api-secret" not in str(config)


@pytest.mark.parametrize("environment", ["production", "staging", "prod", "qa"])
def test_non_development_environment_requires_api_token(environment: str) -> None:
    with pytest.raises(ValidationError, match="STASIS_API_TOKEN"):
        Settings(_env_file=None, ENVIRONMENT=environment, STASIS_API_TOKEN="")

    with pytest.raises(ValidationError, match="STASIS_API_TOKEN"):
        Settings(_env_file=None, ENVIRONMENT=environment, STASIS_API_TOKEN="   ")

    valid = Settings(
        _env_file=None,
        ENVIRONMENT=environment,
        STASIS_API_TOKEN="valid-prod-token",
    )
    assert valid.is_development is False


@pytest.mark.parametrize("environment", ["development", "dev", "local"])
def test_local_development_environments_allow_empty_api_token(
    environment: str,
) -> None:
    config = Settings(_env_file=None, ENVIRONMENT=environment, STASIS_API_TOKEN="")
    assert config.is_development is True


def test_allowed_origins_include_vite_preview_and_reject_wildcard() -> None:
    config = Settings(_env_file=None)
    assert "http://localhost:4173" in config.ALLOWED_ORIGINS
    assert "http://127.0.0.1:4173" in config.ALLOWED_ORIGINS
    assert "http://localhost:5173" in config.ALLOWED_ORIGINS
    assert "http://127.0.0.1:5173" in config.ALLOWED_ORIGINS

    with pytest.raises(ValidationError, match="Wildcard"):
        Settings(_env_file=None, ALLOWED_ORIGINS=["*"])


def test_database_url_normalizes_bare_postgresql_without_touching_other_dialects() -> None:
    from app.core.config import normalize_database_url

    explicit = Settings(
        _env_file=None,
        DATABASE_URL="postgresql+psycopg://username:password@localhost:5432/stasis",
    )
    assert (
        explicit.get_database_url()
        == "postgresql+psycopg://username:password@localhost:5432/stasis"
    )

    bare = Settings(
        _env_file=None,
        DATABASE_URL="  postgresql://username:p%40ss@localhost:5432/stasis?sslmode=require  ",
    )
    assert (
        bare.get_database_url()
        == "postgresql+psycopg://username:p%40ss@localhost:5432/stasis?sslmode=require"
    )

    upper = Settings(
        _env_file=None,
        DATABASE_URL="POSTGRESQL://username:password@localhost:5432/stasis",
    )
    assert (
        upper.get_database_url()
        == "postgresql+psycopg://username:password@localhost:5432/stasis"
    )

    assert normalize_database_url("") == ""
    assert (
        normalize_database_url("postgresql+asyncpg://user:pass@localhost:5432/stasis")
        == "postgresql+asyncpg://user:pass@localhost:5432/stasis"
    )
    assert (
        normalize_database_url("sqlite:///./local_test.db")
        == "sqlite:///./local_test.db"
    )


@pytest.mark.parametrize(
    "bad_url",
    [
        "not-a-database-url",
        "postgresql://localhost",
        "postgresql://username:secret-db-pass@localhost",
        "postgresql+psycopg://username:secret-db-pass@/stasis",
    ],
)
def test_invalid_database_url_is_rejected_without_exposing_credentials(
    bad_url: str, monkeypatch, caplog
) -> None:
    from app.core.config import settings
    from app.core.database import get_engine, verify_postgres_connection
    from app.core.errors import BackendConfigurationError

    with pytest.raises(ValidationError) as exc_info:
        Settings(_env_file=None, DATABASE_URL=bad_url)
    assert "secret-db-pass" not in str(exc_info.value)

    caplog.clear()
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr(bad_url))
    get_engine.cache_clear()
    try:
        with pytest.raises(BackendConfigurationError) as cfg_exc:
            get_engine()
        assert "secret-db-pass" not in str(cfg_exc.value)

        probe = verify_postgres_connection()
        assert probe == {"connected": False, "vector_extension_available": False}
        assert "secret-db-pass" not in caplog.text
    finally:
        get_engine.cache_clear()


def test_db_connect_timeout_validation_and_dialect_connect_args(
    monkeypatch, caplog
) -> None:
    from fastapi.testclient import TestClient

    from app.core import database
    from app.core.config import settings
    from app.main import create_app

    default_cfg = Settings(_env_file=None)
    assert default_cfg.DB_CONNECT_TIMEOUT_SECONDS == 5
    custom_cfg = Settings(_env_file=None, DB_CONNECT_TIMEOUT_SECONDS=12)
    assert custom_cfg.DB_CONNECT_TIMEOUT_SECONDS == 12

    for bad_timeout in (0, -1):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, DB_CONNECT_TIMEOUT_SECONDS=bad_timeout)

    captured_calls: list[tuple[str, dict[str, object]]] = []
    real_create_engine = database.create_engine

    def _spy_create_engine(url: str, **kwargs: object):
        captured_calls.append((url, kwargs))
        if url.startswith("sqlite"):
            return real_create_engine(url, **kwargs)
        return "fake-engine"

    monkeypatch.setattr(database, "create_engine", _spy_create_engine)
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        SecretStr("postgresql+psycopg://user:secret-pass@localhost:5432/stasis"),
    )
    monkeypatch.setattr(settings, "DB_CONNECT_TIMEOUT_SECONDS", 9)
    database.get_engine.cache_clear()
    try:
        assert database.get_engine() == "fake-engine"
        assert captured_calls[-1][1]["connect_args"] == {"connect_timeout": 9}

        # Non-PostgreSQL dialects must not receive libpq connect_timeout connect_args.
        database.get_engine.cache_clear()
        monkeypatch.setattr(settings, "DATABASE_URL", SecretStr("sqlite:///:memory:"))
        engine = database.get_engine()
        assert engine is not None
        assert "connect_args" not in captured_calls[-1][1]
        engine.dispose()
    finally:
        database.get_engine.cache_clear()

    # Startup diagnostics warn on missing embedding/reranker config without logging secrets.
    caplog.clear()
    with caplog.at_level("WARNING"):
        startup_cfg = Settings(
            _env_file=None,
            DATABASE_URL="postgresql://user:secret-pass@localhost:5432/stasis",
            STASIS_API_TOKEN="super-secret-token",
            SENTENCE_TRANSFORMER_MODEL_NAME="",
            CROSS_ENCODER_MODEL_NAME="",
        )
        with TestClient(create_app(startup_cfg)):
            pass
    assert "SENTENCE_TRANSFORMER_MODEL_NAME is not configured" in caplog.text
    assert "CROSS_ENCODER_MODEL_NAME is not configured" in caplog.text
    assert "secret-pass" not in caplog.text
    assert "super-secret-token" not in caplog.text


def test_production_startup_warnings_flag_insecure_origins_and_remote_http_ollama(
    caplog,
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    # Non-development mode warns on default http://localhost origins and remote plaintext Ollama
    # without disclosing credentials, tokens, or raw URLs.
    caplog.clear()
    with caplog.at_level("WARNING"):
        insecure_prod = Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DATABASE_URL="postgresql://user:prod-db-secret@db.internal:5432/stasis",
            STASIS_API_TOKEN="prod-api-secret",
            OLLAMA_BASE_URL="http://ollama-user:ollama-pass@ollama.internal:11434",
            SENTENCE_TRANSFORMER_MODEL_NAME="sentence-transformers/all-MiniLM-L6-v2",
            CROSS_ENCODER_MODEL_NAME="cross-encoder/ms-marco-MiniLM-L-6-v2",
        )
        with TestClient(create_app(insecure_prod)):
            pass

    assert "ALLOWED_ORIGINS includes non-HTTPS or localhost origins" in caplog.text
    assert "OLLAMA_BASE_URL uses plaintext HTTP for a non-loopback host" in caplog.text
    for secret in ("prod-db-secret", "prod-api-secret", "ollama-pass", "ollama.internal"):
        assert secret not in caplog.text

    # Hardened production posture (HTTPS origin or empty same-origin CORS + loopback/HTTPS Ollama)
    # emits no production transport warnings.
    caplog.clear()
    with caplog.at_level("WARNING"):
        hardened_prod = Settings(
            _env_file=None,
            ENVIRONMENT="production",
            STASIS_API_TOKEN="prod-api-secret",
            ALLOWED_ORIGINS=["https://stasis.example.com"],
            OLLAMA_BASE_URL="http://127.0.0.1:11434",
            SENTENCE_TRANSFORMER_MODEL_NAME="sentence-transformers/all-MiniLM-L6-v2",
            CROSS_ENCODER_MODEL_NAME="cross-encoder/ms-marco-MiniLM-L-6-v2",
        )
        with TestClient(create_app(hardened_prod)):
            pass

    assert "ALLOWED_ORIGINS includes non-HTTPS or localhost origins" not in caplog.text
    assert "OLLAMA_BASE_URL uses plaintext HTTP for a non-loopback host" not in caplog.text
