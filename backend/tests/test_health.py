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


def test_v1_health_runs_database_probe_in_threadpool_without_disclosing_secrets(
    monkeypatch, caplog
) -> None:
    from pydantic import SecretStr

    from app.api.v1 import router as v1_router
    from app.core.config import settings

    threadpool_calls: list[str] = []
    real_run_in_threadpool = v1_router.run_in_threadpool

    async def _spy_threadpool(func, *args, **kwargs):
        threadpool_calls.append(getattr(func, "__name__", repr(func)))
        return await real_run_in_threadpool(func, *args, **kwargs)

    monkeypatch.setattr(v1_router, "run_in_threadpool", _spy_threadpool)
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        SecretStr("postgresql+psycopg://user:secret-db-pass@localhost:5432/stasis"),
    )
    monkeypatch.setattr(
        v1_router,
        "verify_postgres_connection",
        lambda: {"connected": False, "vector_extension_available": False},
    )

    caplog.clear()
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert len(threadpool_calls) == 1
    payload = response.json()
    assert set(payload.keys()) == {"status", "api_version", "database", "services"}
    assert payload["status"] == "degraded"
    assert payload["database"] == {
        "connected": False,
        "vector_extension_available": False,
    }
    assert "secret-db-pass" not in response.text
    assert "secret-db-pass" not in caplog.text
