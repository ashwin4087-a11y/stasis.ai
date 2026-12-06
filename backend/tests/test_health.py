from fastapi.testclient import TestClient

from app.core.database import get_db
from app.main import app

client = TestClient(app)


def test_root_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["horizon"] == "Horizon 1 Foundation"
    assert "database_configured" not in payload
    assert "DATABASE_URL" not in response.text


def test_v1_health_endpoint() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["api_version"] == "v1"
    assert "ingestion" in payload["services"]
    assert "temporal" in payload["services"]
    assert "postgres_version" not in payload["database"]
    assert "error" not in payload["database"]
    assert "DATABASE_URL" not in response.text


def test_v1_health_endpoint_sanitizes_unconfigured_database(monkeypatch) -> None:
    from pydantic import SecretStr

    from app.core.config import settings

    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr(""))
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "degraded"
    assert payload["database"] == {
        "connected": False,
        "vector_extension_available": False,
    }


def test_unimplemented_persistence_routes_do_not_return_success_shaped_placeholders() -> None:
    assert client.get("/api/v1/claims/").status_code == 501
    assert client.get("/api/v1/findings/").status_code == 501
    assert client.post("/api/v1/analysis/jobs").status_code == 501
    assert client.get("/api/v1/analysis/jobs/unknown").status_code == 501


def test_document_chunk_route_returns_not_found_for_unknown_document() -> None:
    class EmptyDatabase:
        def get(self, _model, _document_id):
            return None

    app.dependency_overrides[get_db] = lambda: EmptyDatabase()
    try:
        response = client.get("/api/v1/documents/unknown/chunks")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
