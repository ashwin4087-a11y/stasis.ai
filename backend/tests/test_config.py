import pytest
from pydantic import ValidationError

from app.core.config import Settings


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


