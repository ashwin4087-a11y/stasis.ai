from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.exc import OperationalError

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import FileStorageError
from app.db.models import DocumentModel
from app.main import app
from app.services import ingestion

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def test_delete_document_removes_db_row_and_physical_pdf(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    pdf_path = tmp_path / "doc-1.pdf"
    pdf_path.write_bytes(b"%PDF-1.7 sample")
    doc = DocumentModel(
        id="doc-1",
        original_filename="sample.pdf",
        title="sample",
        sha256_checksum="a" * 64,
        page_count=1,
        storage_path="doc-1.pdf",
        domain="legal",
    )
    events: list[str] = []

    class FakeDB:
        def get(self, _model, doc_id: str):
            return doc if doc_id == "doc-1" else None

        def delete(self, obj) -> None:
            assert obj is doc
            events.append("delete")

        def commit(self) -> None:
            events.append("commit")

        def rollback(self) -> None:
            events.append("rollback")

    app.dependency_overrides[get_db] = lambda: FakeDB()
    resp = client.delete("/api/v1/documents/doc-1")

    assert resp.status_code == 200
    assert resp.json() == {
        "document_id": "doc-1",
        "deleted": True,
        "file_deleted": True,
    }
    assert events == ["delete", "commit"]
    assert not pdf_path.exists()
    assert list(tmp_path.iterdir()) == []


def test_delete_document_returns_404_when_missing(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))

    class EmptyDB:
        def get(self, _model, _doc_id: str):
            return None

    app.dependency_overrides[get_db] = lambda: EmptyDB()
    resp = client.delete("/api/v1/documents/nonexistent")

    assert resp.status_code == 404


def test_delete_document_succeeds_when_physical_pdf_is_already_missing(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    doc = DocumentModel(
        id="doc-missing-file",
        original_filename="missing.pdf",
        title="missing",
        sha256_checksum="b" * 64,
        page_count=1,
        storage_path="doc-missing-file.pdf",
        domain="academic",
    )

    class FakeDB:
        def get(self, _model, doc_id: str):
            return doc if doc_id == "doc-missing-file" else None

        def delete(self, _obj) -> None:
            pass

        def commit(self) -> None:
            pass

        def rollback(self) -> None:
            pass

    app.dependency_overrides[get_db] = lambda: FakeDB()
    resp = client.delete("/api/v1/documents/doc-missing-file")

    assert resp.status_code == 200
    assert resp.json() == {
        "document_id": "doc-missing-file",
        "deleted": True,
        "file_deleted": False,
    }


def test_delete_document_restores_pdf_and_rolls_back_on_database_failure(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    pdf_path = tmp_path / "doc-db-fail.pdf"
    pdf_path.write_bytes(b"%PDF-1.7 preserve me")
    doc = DocumentModel(
        id="doc-db-fail",
        original_filename="preserve.pdf",
        title="preserve",
        sha256_checksum="c" * 64,
        page_count=1,
        storage_path="doc-db-fail.pdf",
        domain="legal",
    )
    events: list[str] = []

    class FailingCommitDB:
        def get(self, _model, _doc_id: str):
            return doc

        def delete(self, _obj) -> None:
            events.append("delete")

        def commit(self) -> None:
            raise OperationalError("stmt", {}, Exception("db failed"))

        def rollback(self) -> None:
            events.append("rollback")

    app.dependency_overrides[get_db] = lambda: FailingCommitDB()
    resp = client.delete("/api/v1/documents/doc-db-fail")

    assert resp.status_code == 503
    assert events == ["delete", "rollback"]
    assert pdf_path.exists()
    assert pdf_path.read_bytes() == b"%PDF-1.7 preserve me"
    assert [p.name for p in tmp_path.iterdir()] == ["doc-db-fail.pdf"]


def test_delete_document_aborts_on_filesystem_failure_without_deleting_db(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    pdf_path = tmp_path / "doc-fs-fail.pdf"
    pdf_path.write_bytes(b"%PDF-1.7 locked")
    doc = DocumentModel(
        id="doc-fs-fail",
        original_filename="locked.pdf",
        title="locked",
        sha256_checksum="d" * 64,
        page_count=1,
        storage_path="doc-fs-fail.pdf",
        domain="legal",
    )
    events: list[str] = []

    def fail_rename(self: Path, _target: Path) -> Path:
        raise PermissionError("file in use")

    monkeypatch.setattr(Path, "rename", fail_rename)

    class GuardedDB:
        def get(self, _model, _doc_id: str):
            return doc

        def delete(self, _obj) -> None:
            events.append("delete")

        def commit(self) -> None:
            events.append("commit")

    app.dependency_overrides[get_db] = lambda: GuardedDB()
    resp = client.delete("/api/v1/documents/doc-fs-fail")

    assert resp.status_code == 503
    assert events == []
    assert pdf_path.exists()


def test_delete_document_blocks_path_traversal_storage_path(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    doc = DocumentModel(
        id="doc-traversal",
        original_filename="evil.pdf",
        title="evil",
        sha256_checksum="e" * 64,
        page_count=1,
        storage_path="../escape.pdf",
        domain="legal",
    )

    class FakeDB:
        def get(self, _model, _doc_id: str):
            return doc

    app.dependency_overrides[get_db] = lambda: FakeDB()
    resp = client.delete("/api/v1/documents/doc-traversal")

    assert resp.status_code == 503


def test_storage_reconciliation_inspects_orphans_without_deleting(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    tracked = tmp_path / "tracked.pdf"
    orphan = tmp_path / "orphan.pdf"
    tracked.write_bytes(b"%PDF-1.7 tracked")
    orphan.write_bytes(b"%PDF-1.7 orphan")

    class FakeQuery:
        def all(self):
            return [("tracked.pdf",), ("missing.pdf",)]

    class FakeDB:
        def query(self, *_args):
            return FakeQuery()

    app.dependency_overrides[get_db] = lambda: FakeDB()
    resp = client.get("/api/v1/documents/storage/reconciliation")

    assert resp.status_code == 200
    payload = resp.json()
    assert payload["dry_run"] is True
    assert payload["tracked_files"] == 2
    assert payload["orphan_files"] == ["orphan.pdf"]
    assert payload["missing_files"] == ["missing.pdf"]
    assert tracked.exists()
    assert orphan.exists()


def test_remove_verified_orphan_file_only_removes_untracked_files(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    tracked = tmp_path / "tracked.pdf"
    orphan = tmp_path / "orphan.pdf"
    tracked.write_bytes(b"%PDF-1.7 tracked")
    orphan.write_bytes(b"%PDF-1.7 orphan")

    class LookupQuery:
        def __init__(self, result):
            self._result = result

        def filter_by(self, **kwargs):
            self._hit = kwargs.get("storage_path") == "tracked.pdf"
            return self

        def first(self):
            return ("doc-tracked",) if self._hit else None

    class FakeDB:
        def query(self, *_args):
            return LookupQuery(None)

    with pytest.raises(FileStorageError):
        ingestion.remove_verified_orphan_file(FakeDB(), "tracked.pdf")
    assert tracked.exists()

    assert ingestion.remove_verified_orphan_file(FakeDB(), "orphan.pdf") is True
    assert not orphan.exists()
    assert ingestion.remove_verified_orphan_file(FakeDB(), "orphan.pdf") is False


def test_delete_endpoint_requires_api_key_when_configured(monkeypatch) -> None:
    monkeypatch.setattr(settings, "STASIS_API_TOKEN", "top-secret-token")

    resp = client.delete("/api/v1/documents/doc-1")
    assert resp.status_code == 401
