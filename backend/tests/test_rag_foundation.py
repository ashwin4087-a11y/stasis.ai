import fitz
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from app.core.database import get_db
from app.main import app
from app.services.embeddings import embed_texts, rerank
from app.services.ingestion import _split_long_text, extract_pdf_chunks
from app.services.retrieval import (
    build_keyword_query,
    reciprocal_rank_fusion,
    search_hybrid,
)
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


def test_build_keyword_query_preserves_legal_negations_sections_and_compounds() -> None:
    legal_query = build_keyword_query(
        "Why shall an employer not make deductions without consent unless exempt under Rule 51(1)?"
    )
    legal_terms = legal_query.split(" OR ")
    for required in ("shall", "employer", "not", "without", "unless", "exempt", "rule", "51", "1"):
        assert required in legal_terms
    for stopword in ("why", "an"):
        assert stopword not in legal_terms

    academic_query = build_keyword_query(
        "What were the results of the English-to-German and multi-head experiments?"
    )
    assert academic_query == "results OR english-to-german OR multi-head OR experiments"

    assert build_keyword_query("What is it?") == "what OR is OR it"
    assert build_keyword_query("???") == ""


def test_hybrid_search_applies_rerank_min_score_and_preserves_valid_low_scores(
    monkeypatch,
) -> None:
    from app.core.config import settings
    from app.services import retrieval

    document = DocumentModel(
        id="doc-1",
        original_filename="paper.pdf",
        title="Attention Is All You Need",
        sha256_checksum="c" * 64,
        page_count=6,
        storage_path="paper.pdf",
        jurisdiction=None,
    )
    page_two = DocumentPageModel(
        id="page-2",
        document_id="doc-1",
        page_number=2,
        source_text="Full page two text eschewing recurrence.",
    )
    page_twelve = DocumentPageModel(
        id="page-12",
        document_id="doc-1",
        page_number=12,
        source_text="Unrelated bibliography entry.",
    )
    valid_low_chunk = DocumentChunkModel(
        id="chunk-valid-low",
        page_id="page-2",
        page_number=2,
        section_reference=None,
        chunk_index=3,
        content="eschewing recurrence",
        embedding=[0.0] * 384,
    )
    noise_chunk = DocumentChunkModel(
        id="chunk-noise",
        page_id="page-12",
        page_number=12,
        section_reference=None,
        chunk_index=28,
        content="Unrelated bibliography entry.",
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
            if self.calls % 2 == 1:
                return FakeQuery([])
            return FakeQuery(
                [
                    (valid_low_chunk, page_two, document),
                    (noise_chunk, page_twelve, document),
                ]
            )

    monkeypatch.setattr(retrieval, "embed_texts", lambda _texts: [[0.0] * 384])
    monkeypatch.setattr(retrieval, "rerank", lambda _q, _p: [-7.35, -10.60])
    monkeypatch.setattr(settings, "RERANK_MIN_SCORE", -8.5)

    results = search_hybrid(FakeSession(), "Why did the authors avoid recurrence?")

    assert len(results) == 1
    assert results[0].content == "eschewing recurrence"
    assert results[0].page_number == 2
    assert results[0].document_id == "doc-1"
    assert results[0].source_page_text == "Full page two text eschewing recurrence."
    assert results[0].relevance_score == -7.35

    monkeypatch.setattr(retrieval, "rerank", lambda _q, _p: [-10.50, -11.20])
    assert search_hybrid(FakeSession(), "Unrelated query") == []


def test_extract_pdf_chunks_supports_academic_and_preserves_legal_headings() -> None:
    academic_pdf = fitz.open()
    page1 = academic_pdf.new_page()
    page1.insert_text((50, 50), "Abstract")
    page1.insert_text((50, 80), "We propose a Transformer network.")
    page2 = academic_pdf.new_page()
    page2.insert_text((50, 50), "1. Introduction")
    page2.insert_text((50, 80), "Sequence transduction models rely on attention.")
    page3 = academic_pdf.new_page()
    page3.insert_text((50, 50), "3.1")
    page3.insert_text((50, 70), "Encoder and Decoder Stacks")
    page3.insert_text((50, 100), "The encoder is composed of six identical layers.")
    page4 = academic_pdf.new_page()
    page4.insert_text((50, 50), "Conclusion")
    page4.insert_text((50, 80), "Self-attention accelerates training.")
    page5 = academic_pdf.new_page()
    page5.insert_text((50, 50), "References")
    page5.insert_text((50, 80), "[1] Vaswani et al. Attention Is All You Need.")
    page6 = academic_pdf.new_page()
    page6.insert_text((50, 50), "Appendix A: Proofs")
    page6.insert_text((50, 80), "Detailed derivations follow.")
    academic_bytes = academic_pdf.tobytes()
    academic_pdf.close()

    _pages_count, _pages, academic_chunks = extract_pdf_chunks(
        academic_bytes, domain="academic"
    )
    sections_by_page = {chunk.page_number: chunk.section_reference for chunk in academic_chunks}
    assert sections_by_page == {
        1: "Abstract",
        2: "1 Introduction",
        3: "3.1 Encoder and Decoder Stacks",
        4: "Conclusion",
        5: "References",
        6: "Appendix A: Proofs",
    }

    # Default legal extractor does not emit academic headings and preserves Section/Rule behavior.
    _legal_count, _legal_pages, legal_default_chunks = extract_pdf_chunks(academic_bytes)
    assert all(chunk.section_reference is None for chunk in legal_default_chunks)


def test_academic_heading_detection_ignores_table_metrics_and_page_numbers() -> None:
    from app.core.domains import detect_academic_heading

    assert detect_academic_heading("2", "") is None
    assert detect_academic_heading("28.4", "41.8") is None
    assert detect_academic_heading("2009", "making") is None
    assert detect_academic_heading("6", "512") is None
    assert detect_academic_heading("6", "identical layers.") is None
    assert detect_academic_heading("1", "Conclusion.") is None
    assert detect_academic_heading("Introduction") == "Introduction"
    assert detect_academic_heading("3.2.1", "Scaled Dot-Product Attention") == (
        "3.2.1 Scaled Dot-Product Attention"
    )


def test_hybrid_search_applies_document_ids_filter_to_both_queries(monkeypatch) -> None:
    from sqlalchemy.dialects import postgresql

    from app.core.config import settings
    from app.services import retrieval

    doc_a = DocumentModel(
        id="doc-a",
        original_filename="doc-a.pdf",
        title="Doc A",
        sha256_checksum="d" * 64,
        page_count=1,
        storage_path="doc-a.pdf",
    )
    page_a = DocumentPageModel(
        id="page-a",
        document_id="doc-a",
        page_number=1,
        source_text="Alpha attention mechanism.",
    )
    chunk_a = DocumentChunkModel(
        id="chunk-a",
        page_id="page-a",
        page_number=1,
        section_reference="Introduction",
        chunk_index=0,
        content="Alpha attention mechanism.",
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
                return RecordingQuery([(chunk_a, page_a, doc_a, 0.1)])
            return RecordingQuery([(chunk_a, page_a, doc_a)])

    embed_called = False

    def fake_embed(_texts):
        nonlocal embed_called
        embed_called = True
        return [[0.0] * 384]

    monkeypatch.setattr(retrieval, "embed_texts", fake_embed)
    monkeypatch.setattr(retrieval, "rerank", lambda _q, _p: [0.9])
    monkeypatch.setattr(settings, "RERANK_MIN_SCORE", -8.5)

    results = search_hybrid(
        RecordingSession(),
        "attention",
        document_ids=["doc-a", "doc-a", "doc-b"],
    )

    assert len(results) == 1
    assert results[0].document_id == "doc-a"
    assert len(captured_filters) == 2
    for query_filters in captured_filters:
        assert any(
            "documents.id IN" in expr and "['doc-a', 'doc-b']" in expr
            for expr in query_filters
        )

    # Empty document filter short-circuits safely without embedding or querying.
    embed_called = False
    assert (
        search_hybrid(RecordingSession(), "attention", document_ids=[]) == []
    )
    assert embed_called is False


def test_pdf_upload_forwards_optional_domain_parameter(monkeypatch) -> None:
    from app.api.v1.routes import documents

    app.dependency_overrides[get_db] = lambda: None
    recorded_kwargs: list[dict[str, object]] = []
    stored = DocumentModel(
        id="acad-id",
        original_filename="paper.pdf",
        title="paper",
        sha256_checksum="e" * 64,
        page_count=1,
        storage_path="acad-id.pdf",
        created_at=datetime.now(timezone.utc),
    )
    stored.pages = []

    def fake_ingest_pdf(_db, **kwargs):
        recorded_kwargs.append(kwargs)
        return stored

    monkeypatch.setattr(documents, "ingest_pdf", fake_ingest_pdf)

    response = client.post(
        "/api/v1/documents/upload",
        data={"domain": "academic"},
        files={"file": ("paper.pdf", b"%PDF-1.7 placeholder", "application/pdf")},
    )

    assert response.status_code == 201
    assert recorded_kwargs[0]["domain"] == "academic"


def test_extract_pdf_chunks_attributes_multiple_headings_on_same_page() -> None:
    multi_legal = fitz.open()
    legal_page = multi_legal.new_page()
    legal_page.insert_text((50, 50), "Section 4")
    legal_page.insert_text((50, 70), "Every employer shall maintain a safety register.")
    legal_page.insert_text((50, 100), "Section 5")
    legal_page.insert_text((50, 120), "An inspector may examine the register.")
    legal_bytes = multi_legal.tobytes()
    multi_legal.close()

    _cnt, _pgs, legal_chunks = extract_pdf_chunks(legal_bytes)
    assert [(c.section_reference, c.content) for c in legal_chunks] == [
        ("Section 4", "Section 4 Every employer shall maintain a safety register."),
        ("Section 5", "Section 5 An inspector may examine the register."),
    ]

    multi_acad = fitz.open()
    acad_page = multi_acad.new_page()
    acad_page.insert_text((50, 50), "1")
    acad_page.insert_text((50, 70), "Introduction")
    acad_page.insert_text((50, 90), "Recurrent networks are sequential.")
    acad_page.insert_text((50, 120), "2 Background")
    acad_page.insert_text((50, 140), "Prior work reduces sequential computation.")
    acad_bytes = multi_acad.tobytes()
    multi_acad.close()

    _cnt, _pgs, acad_chunks = extract_pdf_chunks(acad_bytes, domain="academic")
    assert [(c.section_reference, c.content) for c in acad_chunks] == [
        ("1 Introduction", "1 Introduction Recurrent networks are sequential."),
        ("2 Background", "2 Background Prior work reduces sequential computation."),
    ]


def test_sanitize_upload_filename_strips_paths_and_clamps_long_names() -> None:
    from app.core.errors import InvalidPDFError
    from app.services.ingestion import _sanitize_upload_filename

    name, title = _sanitize_upload_filename(r"C:\fakepath\..\..\acts\OSH Code.pdf")
    assert name == "OSH Code.pdf"
    assert title == "OSH Code"

    long_name, long_title = _sanitize_upload_filename(f"{'a' * 600}.pdf")
    assert len(long_name) == 512
    assert long_name.endswith(".pdf")
    assert len(long_title) <= 512

    for bad in ("", "..", ".", ".pdf"):
        with pytest.raises(InvalidPDFError):
            _sanitize_upload_filename(bad)


def test_extract_pdf_chunks_closes_fitz_document_on_failure(monkeypatch) -> None:
    import sys
    import types

    from app.core.errors import InvalidPDFError

    closed = []

    class FakeFitzDoc:
        needs_pass = True

        def close(self) -> None:
            closed.append(True)

    fake_fitz = types.SimpleNamespace(open=lambda **_kwargs: FakeFitzDoc())
    monkeypatch.setitem(sys.modules, "fitz", fake_fitz)

    with pytest.raises(InvalidPDFError):
        extract_pdf_chunks(b"%PDF-1.7 encrypted")

    assert closed == [True]


def test_ingest_pdf_short_circuits_duplicates_before_extraction(monkeypatch) -> None:
    from app.core.errors import DuplicateDocumentError
    from app.services import ingestion

    class DuplicateQuery:
        def filter_by(self, **_kwargs):
            return self

        def first(self):
            return DocumentModel(id="existing-id")

    class FakeDB:
        def query(self, _model):
            return DuplicateQuery()

    called = []
    monkeypatch.setattr(
        ingestion,
        "extract_pdf_chunks",
        lambda *_args, **_kwargs: called.append("extracted"),
    )

    with pytest.raises(DuplicateDocumentError):
        ingestion.ingest_pdf(
            FakeDB(),
            original_filename="dup.pdf",
            pdf_bytes=b"%PDF-1.7 duplicate",
        )

    assert called == []


def test_ingest_pdf_cleans_up_storage_file_when_commit_fails(monkeypatch, tmp_path) -> None:
    from sqlalchemy.exc import OperationalError

    from app.core.config import settings
    from app.services import ingestion
    from app.services.ingestion import ExtractedChunk, ExtractedPage

    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(
        ingestion,
        "extract_pdf_chunks",
        lambda *_args, **_kwargs: (
            1,
            [ExtractedPage(1, "Section 1 Notice.")],
            [ExtractedChunk(1, "Section 1", "Section 1 Notice.", 0)],
        ),
    )
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[0.1] * 384 for _ in texts])

    class EmptyQuery:
        def filter_by(self, **_kwargs):
            return self

        def first(self):
            return None

    events: list[str] = []

    class FailingCommitDB:
        def query(self, _model):
            return EmptyQuery()

        def add(self, _obj) -> None:
            events.append("add")

        def flush(self) -> None:
            events.append("flush")

        def commit(self) -> None:
            raise OperationalError("stmt", {}, Exception("db down"))

        def rollback(self) -> None:
            events.append("rollback")

    with pytest.raises(OperationalError):
        ingestion.ingest_pdf(
            FailingCommitDB(),
            original_filename="notice.pdf",
            pdf_bytes=b"%PDF-1.7 valid",
        )

    assert events == ["add", "flush", "rollback"]
    assert list(tmp_path.iterdir()) == []


def test_rerank_rejects_malformed_nested_scores_as_model_output_error(monkeypatch) -> None:
    import numpy as np

    from app.core.errors import ModelOutputError
    from app.services import embeddings

    class BadCrossEncoder:
        def predict(self, _pairs, **_kwargs):
            return np.array([[0.2, 0.8]])

    monkeypatch.setattr(embeddings, "_cross_encoder", lambda: BadCrossEncoder())

    with pytest.raises(ModelOutputError):
        rerank("query", ["passage"])


