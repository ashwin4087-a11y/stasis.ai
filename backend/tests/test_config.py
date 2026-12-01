import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_ollama_settings_have_local_defaults() -> None:
    config = Settings(_env_file=None)

    assert config.OLLAMA_BASE_URL == "http://localhost:11434"
    assert config.OLLAMA_MODEL == "qwen2.5:3b"
    assert config.OLLAMA_TIMEOUT_SECONDS == 120.0


def test_ollama_settings_can_be_overridden() -> None:
    config = Settings(
        _env_file=None,
        OLLAMA_BASE_URL="http://127.0.0.1:11435",
        OLLAMA_MODEL="qwen2.5:7b",
        OLLAMA_TIMEOUT_SECONDS=45,
    )

    assert config.OLLAMA_BASE_URL == "http://127.0.0.1:11435"
    assert config.OLLAMA_MODEL == "qwen2.5:7b"
    assert config.OLLAMA_TIMEOUT_SECONDS == 45.0


def test_ollama_timeout_must_be_positive() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, OLLAMA_TIMEOUT_SECONDS=0)
