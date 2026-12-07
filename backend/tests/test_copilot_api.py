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


def test_get_db_rolls_back_on_exception_and_always_closes(monkeypatch) -> None:
    from app.core import database

    events: list[str] = []

    class FakeSession:
        def rollback(self) -> None:
            events.append("rollback")

        def close(self) -> None:
            events.append("close")

    monkeypatch.setattr(database, "get_session_factory", lambda: (lambda: FakeSession()))
    gen = database.get_db()
    session = next(gen)
    assert isinstance(session, FakeSession)
    with pytest.raises(RuntimeError):
        gen.throw(RuntimeError("boom"))

    assert events == ["rollback", "close"]


def test_copilot_releases_read_session_before_ollama_generation(
    client, monkeypatch
) -> None:
    from datetime import date
    from sqlalchemy.orm import Session

    from app.services import copilot
    from app.services.retrieval import RetrievedPassage

    test_client, service = client
    timeline: list[str] = []

    class TrackedSession(Session):
        def close(self) -> None:
            timeline.append("session_closed")

    app.dependency_overrides[get_db] = lambda: TrackedSession()
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: (
            timeline.append("retrieval_done"),
            [
                RetrievedPassage(
                    document_id="DOC-A",
                    document_title="Act A",
                    jurisdiction="Central",
                    page_number=1,
                    section_reference="Section 1",
                    content="Every employer shall maintain records.",
                    source_page_text="Every employer shall maintain records.",
                    relevance_score=0.9,
                    publication_date=None,
                    commencement_date=None,
                    effective_from=date(2020, 1, 1),
                    effective_until=None,
                )
            ],
        )[1],
    )

    async def _generate(**_kwargs):
        timeline.append("llm_called")
        return LLMGeneration(
            model="qwen2.5:3b",
            response=(
                '{"assumedDateUsed":"2026-12-05","abstentionTriggered":false,'
                '"directStatutorySummary":"Employers must keep records.",'
                '"contextualInference":"Grounded.",'
                '"citations":[{"evidenceIndex":1,'
                '"verbatimQuote":"Every employer shall maintain records.",'
                '"roleInAnswer":"States duty."}],'
                '"verificationNotice":"Verified."}'
            ),
        )

    service.generate.side_effect = _generate
    resp = test_client.post(
        "/api/v1/copilot/",
        json={"query": "What must employers maintain?"},
    )

    assert resp.status_code == 200
    assert timeline == ["retrieval_done", "session_closed", "llm_called"]


def test_app_lifespan_disposes_database_engine_on_shutdown(monkeypatch) -> None:
    import asyncio
    from app import main

    disposed = []
    monkeypatch.setattr(main, "dispose_engine", lambda: disposed.append(True))

    async def _run_lifespan():
        async with main._lifespan(main.app):
            pass

    asyncio.run(_run_lifespan())
    assert disposed == [True]


def test_copilot_invalid_ollama_url_maps_to_sanitized_503(
    client, monkeypatch
) -> None:
    from datetime import date

    from app.core.config import settings
    from app.services import copilot
    from app.services.llm_service import OllamaLLMService
    from app.services.retrieval import RetrievedPassage

    _test_client, _mock_service = client
    app.dependency_overrides[get_ollama_service] = lambda: OllamaLLMService()
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(settings, "OLLAMA_BASE_URL", "localhost:11434")
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Act A",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall maintain records.",
                source_page_text="Every employer shall maintain records.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=date(2020, 1, 1),
                effective_until=None,
            )
        ],
    )

    resp = _test_client.post(
        "/api/v1/copilot/",
        json={"query": "What must employers maintain?"},
    )
    assert resp.status_code == 503
    assert resp.json() == {"detail": "A required backend service configuration is missing."}
    assert "localhost:11434" not in resp.text


@pytest.mark.parametrize(
    ("error", "expected_status", "expected_detail"),
    [
        (OllamaTimeoutError("secret timeout"), 504, "Local model inference timed out."),
        (OllamaUnavailableError("secret host"), 503, "Local model service is unavailable."),
        (OllamaProviderError("secret upstream"), 502, "Local model inference failed."),
    ],
)
def test_app_exception_handlers_sanitize_unhandled_ollama_errors(
    error: Exception, expected_status: int, expected_detail: str
) -> None:
    from app.core.config import Settings
    from app.main import create_app

    registered_app = create_app(Settings(_env_file=None))

    @registered_app.get("/_test/ollama-err")
    async def _raise_ollama():
        raise error

    with TestClient(registered_app, raise_server_exceptions=False) as err_client:
        resp = err_client.get("/_test/ollama-err")

    assert resp.status_code == expected_status
    assert resp.json() == {"detail": expected_detail}
    assert "secret" not in resp.text
