import fitz
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from app.core.database import get_db
from app.main import app
from app.services.embeddings import embed_texts, rerank
from app.services.ingestion import _split_long_text, extract_pdf_chunks
from app.services.retrieval import reciprocal_rank_fusion, search_hybrid
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def _sample_pdf() -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((50, 50), "Section 4(2)")
    page.insert_text((50, 80), "The employer shall file the return within 30 days.")
    content = document.tobytes()
    document.close()
    return content


def test_pdf_extraction_preserves_page_and_section_reference() -> None:
    page_count, pages, chunks = extract_pdf_chunks(_sample_pdf())

    assert page_count == 1
    assert len(pages) == 1
    assert "Section 4(2)" in pages[0].source_text
    assert chunks
    assert chunks[0].page_number == 1
    assert chunks[0].section_reference == "Section 4(2)"
    assert "within 30 days" in chunks[0].content


def test_chunk_splitting_respects_configured_character_limit(monkeypatch) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "MAX_CHUNK_CHARS", 20)
    chunks = _split_long_text("x" * 45, settings.MAX_CHUNK_CHARS)

    assert [len(chunk) for chunk in chunks] == [20, 20, 5]


def test_hybrid_rank_fusion_combines_both_rankings() -> None:
    ranked = reciprocal_rank_fusion(
        [["semantic-first", "shared"], ["keyword-first", "shared"]],
        rank_constant=60,
    )

    assert ranked[0][0] == "shared"
    assert len(ranked) == 3


def test_embedding_generation_checks_dimensions(monkeypatch) -> None:
    from app.core.config import settings
    from app.services import embeddings

    class FakeVectors:
        def tolist(self):
            return [[0.0] * settings.EMBEDDING_DIMENSIONS]

    class FakeModel:
        def encode(self, _texts, **_kwargs):
            return FakeVectors()

    monkeypatch.setattr(embeddings, "_embedding_model", lambda: FakeModel())

    vectors = embed_texts(["A provision."])

    assert len(vectors) == 1
    assert len(vectors[0]) == settings.EMBEDDING_DIMENSIONS


def test_cross_encoder_returns_scores_for_each_passage(monkeypatch) -> None:
    from app.services import embeddings

    class FakeScores:
        def tolist(self):
            return [0.8, 0.2]

    class FakeModel:
        def predict(self, _pairs, **_kwargs):
            return FakeScores()

    monkeypatch.setattr(embeddings, "_cross_encoder", lambda: FakeModel())

    assert rerank("query", ["relevant passage", "other passage"]) == [0.8, 0.2]


def test_hybrid_search_merges_rankings_and_uses_reranker(monkeypatch) -> None:
    from app.services import retrieval

    document = DocumentModel(
        id="doc-1",
        original_filename="source.pdf",
        title="Source",
        sha256_checksum="a" * 64,
        page_count=2,
        storage_path="source.pdf",
    )
    page_one = DocumentPageModel(
        id="page-1",
        document_id="doc-1",
        page_number=1,
        source_text="semantic result",
    )
    page_two = DocumentPageModel(
        id="page-2",
        document_id="doc-1",
        page_number=2,
        source_text="keyword and semantic result",
    )
    semantic_first = DocumentChunkModel(
        id="semantic-first",
        page_id="page-1",
        page_number=1,
        section_reference="Section 1",
        chunk_index=0,
        content="semantic result",
        embedding=[0.0] * 384,
    )
    shared = DocumentChunkModel(
        id="shared",
        page_id="page-2",
        page_number=2,
        section_reference="Section 2",
        chunk_index=1,
        content="keyword and semantic result",
        embedding=[0.0] * 384,
    )

    class FakeQuery:
        def __init__(self, rows):
            self.rows = rows

        def join(self, *_args):
            return self

        def filter(self, *_args):
            return self

        def order_by(self, *_args):
            return self

        def limit(self, *_args):
            return self

        def all(self):
            return self.rows

    class FakeSession:
        calls = 0

        def query(self, *_args):
            self.calls += 1
            if self.calls == 1:
                return FakeQuery(
                    [
                        (semantic_first, page_one, document, 0.1),
                        (shared, page_two, document, 0.2),
                    ]
                )
            return FakeQuery([(shared, page_two, document)])

    monkeypatch.setattr(retrieval, "embed_texts", lambda _texts: [[0.0] * 384])
    monkeypatch.setattr(retrieval, "rerank", lambda _query, _passages: [0.9, 0.2])

    results = search_hybrid(FakeSession(), "query")

    assert results[0].content == "keyword and semantic result"
    assert results[0].page_number == 2
    assert len(results) == 2


def test_pdf_upload_rejects_non_pdf_and_invalid_pdf_signature() -> None:
    app.dependency_overrides[get_db] = lambda: None
    wrong_extension = client.post(
        "/api/v1/documents/upload",
        files={"file": ("sample.txt", b"not a PDF", "application/pdf")},
    )
    wrong_signature = client.post(
        "/api/v1/documents/upload",
        files={"file": ("sample.pdf", b"not a PDF", "application/pdf")},
    )

    assert wrong_extension.status_code == 415
    assert wrong_signature.status_code == 415


def test_pdf_upload_returns_persisted_page_chunk_references(monkeypatch) -> None:
    from app.api.v1.routes import documents

    app.dependency_overrides[get_db] = lambda: None
    stored = DocumentModel(
        id="doc-id",
        original_filename="source.pdf",
        title="source",
        sha256_checksum="b" * 64,
        page_count=1,
        storage_path="doc-id.pdf",
        created_at=datetime.now(timezone.utc),
    )
    page = DocumentPageModel(
        id="page-id",
        document_id="doc-id",
        page_number=1,
        source_text="Original passage.",
    )
    page.chunks = [
        DocumentChunkModel(
            id="chunk-id",
            page_id="page-id",
            page_number=1,
            section_reference="Section 4",
            chunk_index=0,
            content="Original passage.",
            embedding=[0.0] * 384,
        )
    ]
    stored.pages = [page]
    monkeypatch.setattr(documents, "ingest_pdf", lambda *_args, **_kwargs: stored)

    response = client.post(
        "/api/v1/documents/upload",
        files={"file": ("source.pdf", b"%PDF-1.7 placeholder", "application/pdf")},
    )

    assert response.status_code == 201
    assert response.json()["chunks"][0]["page_number"] == 1
    assert response.json()["chunks"][0]["section_reference"] == "Section 4"
    assert response.json()["chunks"][0]["content"] == "Original passage."
