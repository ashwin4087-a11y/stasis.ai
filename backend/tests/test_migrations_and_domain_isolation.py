from datetime import datetime, timezone
from io import StringIO
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.dialects import postgresql

from app.core.config import settings
from app.core.database import get_db
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.main import app
from app.services import ingestion, retrieval
from app.services.ingestion import ExtractedChunk, ExtractedPage
from app.services.retrieval import search_hybrid

BACKEND_DIR = Path(__file__).resolve().parents[1]
client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def _offline_alembic_config(monkeypatch, output_buffer: StringIO) -> Config:
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        "postgresql+psycopg://user:pass@localhost:5432/stasis_offline",
    )
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.output_buffer = output_buffer
    return cfg


def test_alembic_0002_upgrade_and_downgrade_offline_sql(monkeypatch) -> None:
    upgrade_buf = StringIO()
    upgrade_cfg = _offline_alembic_config(monkeypatch, upgrade_buf)
    script = ScriptDirectory.from_config(upgrade_cfg)
    assert script.get_current_head() == "0002_domain_hnsw"

    command.upgrade(upgrade_cfg, "0001_documents:0002_domain_hnsw", sql=True)
    upgrade_sql = upgrade_buf.getvalue()

    assert "ADD COLUMN domain VARCHAR(32) DEFAULT 'legal' NOT NULL" in upgrade_sql
    assert "CONSTRAINT ck_documents_domain CHECK (domain IN ('legal', 'academic'))" in upgrade_sql
    assert "CREATE INDEX ix_documents_domain ON documents (domain)" in upgrade_sql
    assert "DROP INDEX ix_document_chunks_embedding_cosine" in upgrade_sql
    assert "USING hnsw (embedding vector_cosine_ops)" in upgrade_sql
    assert "m = 16" in upgrade_sql
    assert "ef_construction = 64" in upgrade_sql

    downgrade_buf = StringIO()
    downgrade_cfg = _offline_alembic_config(monkeypatch, downgrade_buf)
    command.downgrade(downgrade_cfg, "0002_domain_hnsw:0001_documents", sql=True)
    downgrade_sql = downgrade_buf.getvalue()

    assert "USING ivfflat (embedding vector_cosine_ops)" in downgrade_sql
    assert "lists = 100" in downgrade_sql
    assert "DROP INDEX ix_documents_domain" in downgrade_sql
    assert "DROP CONSTRAINT ck_documents_domain" in downgrade_sql
    assert "DROP COLUMN domain" in downgrade_sql


def test_ingest_pdf_persists_requested_domain_and_defaults_to_legal(
    monkeypatch, tmp_path
) -> None:
    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(
        ingestion,
        "extract_pdf_chunks",
        lambda *_args, **_kwargs: (
            1,
            [ExtractedPage(1, "Abstract Attention is all you need.")],
            [ExtractedChunk(1, "Abstract", "Abstract Attention is all you need.", 0)],
        ),
    )
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[0.1] * 384 for _ in texts])

    class EmptyQuery:
        def filter_by(self, **_kwargs):
            return self

        def first(self):
            return None

    class FakeSession:
        def query(self, _model):
            return EmptyQuery()

        def add(self, _obj) -> None:
            pass

        def flush(self) -> None:
            pass

        def commit(self) -> None:
            pass

        def rollback(self) -> None:
            pass

    academic_doc = ingestion.ingest_pdf(
        FakeSession(),
        original_filename="paper.pdf",
        pdf_bytes=b"%PDF-1.7 academic",
        domain="academic",
    )
    default_doc = ingestion.ingest_pdf(
        FakeSession(),
        original_filename="act.pdf",
        pdf_bytes=b"%PDF-1.7 legal",
    )

    assert academic_doc.domain == "academic"
    assert default_doc.domain == "legal"


def test_documents_api_returns_and_filters_domain(monkeypatch) -> None:
    from app.api.v1.routes import documents

    academic_doc = DocumentModel(
        id="doc-acad",
        original_filename="paper.pdf",
        title="paper",
        sha256_checksum="a" * 64,
        page_count=1,
        storage_path="doc-acad.pdf",
        domain="academic",
        created_at=datetime.now(timezone.utc),
    )
    academic_doc.pages = [
        DocumentPageModel(
            id="page-1",
            document_id="doc-acad",
            page_number=1,
            source_text="Abstract.",
            chunks=[
                DocumentChunkModel(
                    id="chunk-1",
                    page_id="page-1",
                    page_number=1,
                    section_reference="Abstract",
                    chunk_index=0,
                    content="Abstract.",
                    embedding=[0.0] * 384,
                )
            ],
        )
    ]

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(documents, "ingest_pdf", lambda *_args, **_kwargs: academic_doc)

    upload_resp = client.post(
        "/api/v1/documents/upload",
        data={"domain": "academic"},
        files={"file": ("paper.pdf", b"%PDF-1.7 paper", "application/pdf")},
    )
    assert upload_resp.status_code == 201
    assert upload_resp.json()["domain"] == "academic"

    compiled_filters: list[str] = []

    class FakeListQuery:
        def filter(self, *criteria):
            for criterion in criteria:
                compiled = criterion.compile(dialect=postgresql.dialect())
                compiled_filters.append(f"{compiled} :: {dict(compiled.params)}")
            return self

        def order_by(self, *_args):
            return self

        def all(self):
            return [academic_doc]

    class FakeListDB:
        def query(self, _model):
            return FakeListQuery()

    app.dependency_overrides[get_db] = lambda: FakeListDB()
    list_resp = client.get("/api/v1/documents/?domain=academic")
    assert list_resp.status_code == 200
    assert list_resp.json()["items"][0]["domain"] == "academic"
    assert any(
        "documents.domain = " in expr and "'academic'" in expr
        for expr in compiled_filters
    )


def test_search_hybrid_enforces_domain_filter_across_semantic_and_keyword_queries(
    monkeypatch,
) -> None:
    doc_acad = DocumentModel(
        id="doc-acad",
        original_filename="paper.pdf",
        title="Transformer Paper",
        sha256_checksum="e" * 64,
        page_count=1,
        storage_path="doc-acad.pdf",
        domain="academic",
    )
    page_acad = DocumentPageModel(
        id="page-acad",
        document_id="doc-acad",
        page_number=1,
        source_text="Multi-head attention allows joint attending.",
    )
    chunk_acad = DocumentChunkModel(
        id="chunk-acad",
        page_id="page-acad",
        page_number=1,
        section_reference="3.2.2 Multi-Head Attention",
        chunk_index=0,
        content="Multi-head attention allows joint attending.",
        embedding=[0.0] * 384,
    )
    captured_filters: list[list[str]] = []

    class RecordingQuery:
        def __init__(self, rows):
            self.rows = rows
            self.filters: list[str] = []

        def join(self, *_args):
            return self

        def filter(self, *criteria):
            for criterion in criteria:
                compiled = criterion.compile(dialect=postgresql.dialect())
                self.filters.append(f"{compiled} :: {dict(compiled.params)}")
            return self

        def order_by(self, *_args):
            return self

        def limit(self, *_args):
            return self

        def all(self):
            captured_filters.append(self.filters)
            return self.rows

    class RecordingSession:
        calls = 0

        def query(self, *_args):
            self.calls += 1
            if self.calls == 1:
                return RecordingQuery([(chunk_acad, page_acad, doc_acad, 0.1)])
            return RecordingQuery([(chunk_acad, page_acad, doc_acad)])

    monkeypatch.setattr(retrieval, "embed_texts", lambda _texts: [[0.0] * 384])
    monkeypatch.setattr(retrieval, "rerank", lambda _q, _p: [0.95])
    monkeypatch.setattr(settings, "RERANK_MIN_SCORE", -8.5)

    results = search_hybrid(
        RecordingSession(),
        "attention mechanism",
        document_ids=["doc-acad", "doc-legal"],
        domain="academic",
    )

    assert len(results) == 1
    assert results[0].domain == "academic"
    assert len(captured_filters) == 2
    for query_filters in captured_filters:
        assert any(
            "documents.domain = " in expr and "'academic'" in expr
            for expr in query_filters
        )
        assert any("documents.id IN" in expr for expr in query_filters)

    with pytest.raises(ValueError):
        search_hybrid(RecordingSession(), "attention", domain="unknown")  # type: ignore[arg-type]
