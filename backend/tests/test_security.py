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
        ("GET", "/api/v1/documents/storage/reconciliation", None),
        ("GET", "/api/v1/documents/doc-1/chunks", None),
        ("DELETE", "/api/v1/documents/doc-1", None),
        ("GET", "/api/v1/claims/", None),
        ("POST", "/api/v1/claims/extract", {"documentTitle": "Act", "section": "Sec 1", "page": 1, "rawText": "Employers shall pay wages.", "jurisdiction": "India"}),
        ("GET", "/api/v1/findings/", None),
        ("POST", "/api/v1/findings/compare", {}),
        ("POST", "/api/v1/analysis/jobs", None),
        ("POST", "/api/v1/copilot/", {"query": "What is required?"}),
        ("POST", "/api/v1/copilot/generate", {"prompt": "Hello"}),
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


def test_non_development_runtime_fails_closed_if_api_token_missing(monkeypatch) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "")

    response = client.get("/api/v1/documents/")
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"].lower()


def test_error_responses_and_reconciliation_do_not_disclose_internals(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "")

    # Reconciliation exposes only the storage folder basename, never full OS paths.
    class FakeQuery:
        def all(self):
            return []

    class FakeDB:
        def query(self, *_args):
            return FakeQuery()

    app.dependency_overrides[get_db] = lambda: FakeDB()
    rec_resp = client.get("/api/v1/documents/storage/reconciliation")
    assert rec_resp.status_code == 200
    assert rec_resp.json()["storage_dir"] == tmp_path.name
    assert str(tmp_path) not in rec_resp.text

    # BackendConfigurationError never leaks internal variable names.
    from app.core.errors import BackendConfigurationError, FileStorageError
    from app.api.v1.routes import claims, documents

    monkeypatch.setattr(
        claims,
        "extract_claim",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            BackendConfigurationError("OLLAMA_MODEL is missing internally")
        ),
    )
    cfg_resp = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Act",
            "section": "Sec 1",
            "page": 1,
            "rawText": "Employers shall pay wages within seven days.",
            "jurisdiction": "India",
        },
    )
    assert cfg_resp.status_code == 503
    assert "OLLAMA_MODEL" not in cfg_resp.text

    # FileStorageError never leaks filesystem paths.
    monkeypatch.setattr(
        documents,
        "delete_document",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            FileStorageError(f"Failed writing to {tmp_path / 'secret.pdf'}")
        ),
    )
    storage_resp = client.delete("/api/v1/documents/doc-1")
    assert storage_resp.status_code == 503
    assert str(tmp_path) not in storage_resp.text
    assert "secret.pdf" not in storage_resp.text

    # Unhandled exceptions return sanitized JSON 500 without tracebacks or internal details.
    monkeypatch.setattr(
        documents,
        "delete_document",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            RuntimeError("internal secret crash info")
        ),
    )
    unhandled_client = TestClient(app, raise_server_exceptions=False)
    unhandled_resp = unhandled_client.delete("/api/v1/documents/doc-1")
    assert unhandled_resp.status_code == 500
    assert unhandled_resp.json()["detail"] == "An unexpected internal server error occurred."
    assert "internal secret crash info" not in unhandled_resp.text


def test_upload_sanitizes_traversal_rejects_control_chars_and_enforces_limit(
    monkeypatch,
) -> None:
    from datetime import datetime, timezone
    from app.api.v1.routes import documents
    from app.core.errors import InvalidPDFError
    from app.db.models import DocumentModel
    from app.services.ingestion import _sanitize_upload_filename

    safe_name, safe_title = _sanitize_upload_filename("../../nested\\evil.pdf")
    assert safe_name == "evil.pdf"
    assert safe_title == "evil"

    with pytest.raises(InvalidPDFError):
        _sanitize_upload_filename("bad\x00name.pdf")
    with pytest.raises(InvalidPDFError):
        _sanitize_upload_filename("bad\nname.pdf")

    app.dependency_overrides[get_db] = lambda: None

    # Control characters / null bytes in document_id are rejected cleanly without 500s.
    bad_id_resp = client.get("/api/v1/documents/bad%00id/chunks")
    assert bad_id_resp.status_code == 404

    # Oversized uploads return 413 without buffering beyond the configured cap.
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
    oversized_resp = client.post(
        "/api/v1/documents/upload",
        files={"file": ("big.pdf", b"%PDF-1.7 " + b"a" * (1024 * 1024 + 10), "application/pdf")},
    )
    assert oversized_resp.status_code == 413

    # Valid upload passes sanitized filename flow cleanly.
    captured_filenames: list[str] = []
    stored = DocumentModel(
        id="doc-ok",
        original_filename="evil.pdf",
        title="evil",
        sha256_checksum="c" * 64,
        page_count=1,
        storage_path="doc-ok.pdf",
        domain="legal",
        created_at=datetime.now(timezone.utc),
    )
    stored.pages = []

    def fake_ingest_pdf(_db, **kwargs):
        captured_filenames.append(kwargs["original_filename"])
        return stored

    monkeypatch.setattr(documents, "ingest_pdf", fake_ingest_pdf)
    ok_resp = client.post(
        "/api/v1/documents/upload",
        files={"file": ("../../evil.pdf", b"%PDF-1.7 valid", "application/pdf")},
    )
    assert ok_resp.status_code == 201
    assert captured_filenames == ["../../evil.pdf"]


def test_cors_and_production_openapi_exposure() -> None:
    from app.core.config import Settings
    from app.main import create_app

    default_dev_client = TestClient(create_app(Settings(_env_file=None)))

    # Vite preview port 4173 is allowed cleanly with explicit headers/methods.
    preflight = default_dev_client.options(
        "/api/v1/documents/",
        headers={
            "Origin": "http://localhost:4173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Stasis-Api-Key,Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:4173"
    assert preflight.headers.get("access-control-allow-credentials") is None

    disallowed = default_dev_client.options(
        "/api/v1/documents/",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert disallowed.headers.get("access-control-allow-origin") is None

    # Non-development apps disable OpenAPI / Swagger / ReDoc discovery routes.
    prod_app = create_app(
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            STASIS_API_TOKEN="prod-token",
        )
    )
    prod_client = TestClient(prod_app)
    assert prod_client.get("/docs").status_code == 404
    assert prod_client.get("/redoc").status_code == 404
    assert prod_client.get("/api/v1/openapi.json").status_code == 404
    assert prod_client.get("/health").status_code == 200
