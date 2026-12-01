from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

from app.api.v1.routes.copilot import get_ollama_service
from app.main import app
from app.services.llm_service import LLMGeneration


@pytest.fixture
def client():
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response="An offer is a clear proposal.",
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service
    with TestClient(app) as test_client:
        yield test_client, service
    app.dependency_overrides.pop(get_ollama_service, None)


def test_generate_endpoint_returns_local_model_response(client) -> None:
    test_client, service = client

    response = test_client.post(
        "/api/v1/copilot/generate",
        json={"prompt": "Explain the meaning of an offer."},
    )

    assert response.status_code == 200
    assert response.json() == {
        "model": "qwen2.5:3b",
        "response": "An offer is a clear proposal.",
        "provider": "ollama",
    }
    service.generate.assert_awaited_once_with("Explain the meaning of an offer.")


@pytest.mark.parametrize(
    "payload",
    [
        {"prompt": ""},
        {"prompt": "   "},
        {"prompt": "x" * 8001},
        {},
        {"prompt": 42},
        {"unexpected": "field"},
    ],
)
def test_generate_endpoint_rejects_invalid_requests(client, payload) -> None:
    test_client, service = client

    response = test_client.post("/api/v1/copilot/generate", json=payload)

    assert response.status_code == 422
    service.generate.assert_not_awaited()
