from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

from app.api.v1.routes.copilot import get_ollama_service
from app.core.config import settings
from app.core.database import get_db
from app.main import app
from app.services import copilot
from app.services.llm_service import LLMGeneration

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def test_api_allows_requests_when_token_not_configured(monkeypatch) -> None:
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "")
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_args, **_kwargs: [])
    service = Mock()
    service.generate = AsyncMock()
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post("/api/v1/copilot/", json={"query": "What is required?"})

    assert response.status_code == 200
    assert response.json()["abstentionTriggered"] is True


@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        ("GET", "/api/v1/documents/", None),
        ("GET", "/api/v1/claims/", None),
        ("GET", "/api/v1/findings/", None),
        ("POST", "/api/v1/analysis/jobs", None),
        ("POST", "/api/v1/copilot/", {"query": "What is required?"}),
        ("POST", "/api/v1/policy-audit/", {"policyText": "Policy", "obligations": [{"obligationId": "OB-1", "title": "Rule"}]}),
        ("POST", "/api/v1/agent-workflow/", {"researchObjective": "Check compliance"}),
    ],
)
def test_business_routers_reject_missing_or_invalid_api_key_when_configured(
    monkeypatch, method: str, path: str, payload: dict | None
) -> None:
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "top-secret-token")

    missing = client.request(method, path, json=payload)
    wrong = client.request(
        method,
        path,
        json=payload,
        headers={"X-Stasis-Api-Key": "wrong-token"},
    )

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert "top-secret-token" not in missing.text
    assert "top-secret-token" not in wrong.text


def test_health_endpoints_remain_public_and_valid_key_allows_business_routes(
    monkeypatch,
) -> None:
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "top-secret-token")

    assert client.get("/health").status_code == 200
    assert client.get("/api/v1/health").status_code == 200

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_args, **_kwargs: [])
    service = Mock()
    service.generate = AsyncMock()
    app.dependency_overrides[get_ollama_service] = lambda: service

    authorized = client.post(
        "/api/v1/copilot/",
        json={"query": "What is required?"},
        headers={"X-Stasis-Api-Key": "top-secret-token"},
    )
    assert authorized.status_code == 200
    assert authorized.json()["abstentionTriggered"] is True

    # Stub 501 route also authenticates cleanly before hitting the 501 handler.
    claims_resp = client.get(
        "/api/v1/claims/",
        headers={"X-Stasis-Api-Key": "top-secret-token"},
    )
    assert claims_resp.status_code == 501
