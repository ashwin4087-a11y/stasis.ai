from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

from app.api.v1.routes.copilot import get_ollama_service
from app.core.database import get_db
from app.main import app
from app.services.llm_service import (
    LLMGeneration,
    OllamaProviderError,
    OllamaResponseError,
    OllamaTimeoutError,
    OllamaUnavailableError,
)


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


def test_existing_copilot_route_remains_registered(client) -> None:
    test_client, _service = client

    paths = test_client.get("/api/v1/openapi.json").json()["paths"]

    assert "/api/v1/copilot/" in paths
    assert "/api/v1/copilot/generate" in paths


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


@pytest.mark.parametrize(
    ("error", "status_code", "detail"),
    [
        (
            OllamaUnavailableError("private connection details"),
            503,
            "Local model service is unavailable.",
        ),
        (
            OllamaTimeoutError("private timeout details"),
            504,
            "Local model inference timed out.",
        ),
        (
            OllamaProviderError("private provider details"),
            502,
            "Local model inference failed.",
        ),
        (
            OllamaResponseError("private response details"),
            502,
            "Local model inference failed.",
        ),
    ],
)
def test_generate_endpoint_sanitizes_ollama_errors(
    client, error: Exception, status_code: int, detail: str
) -> None:
    test_client, service = client
    service.generate.side_effect = error

    response = test_client.post(
        "/api/v1/copilot/generate",
        json={"prompt": "Explain the meaning of an offer."},
    )

    assert response.status_code == status_code
    assert response.json() == {"detail": detail}
    assert "private" not in response.text


@pytest.mark.parametrize(
    ("error", "status_code", "detail"),
    [
        (
            OllamaUnavailableError("private connection details"),
            503,
            "Local model service is unavailable.",
        ),
        (
            OllamaTimeoutError("private timeout details"),
            504,
            "Local model inference timed out.",
        ),
        (
            OllamaProviderError("private provider details"),
            502,
            "Local model inference failed.",
        ),
        (
            OllamaResponseError("private response details"),
            502,
            "Local model inference failed.",
        ),
    ],
)
def test_rag_copilot_sanitizes_ollama_errors(
    client, monkeypatch, error: Exception, status_code: int, detail: str
) -> None:
    from datetime import date

    from app.services import copilot
    from app.services.retrieval import RetrievedPassage

    test_client, service = client
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=date(2020, 1, 1),
                commencement_date=date(2020, 2, 1),
                effective_from=date(2020, 2, 1),
                effective_until=None,
            )
        ],
    )
    service.generate.side_effect = error

    response = test_client.post(
        "/api/v1/copilot/",
        json={"query": "What does the source require?"},
    )

    assert response.status_code == status_code
    assert response.json() == {"detail": detail}
    assert "private" not in response.text
