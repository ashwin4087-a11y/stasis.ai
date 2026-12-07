from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import DocumentNotFoundError
from app.db.models import DocumentChunkModel, DocumentModel
from app.main import app
from app.services.document_comparison import (
    compare_document_versions,
    extract_conservative_family_and_version,
    resolve_document_versions,
)


def _make_doc(
    doc_id: str,
    title: str,
    *,
    domain: str = "legal",
    created_at: datetime | None = None,
    page_count: int = 2,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=doc_id,
        title=title,
        original_filename=f"{title}.pdf",
        sha256_checksum=f"sha-{doc_id}",
        page_count=page_count,
        domain=domain,
        jurisdiction="Central" if domain == "legal" else "Academic",
        publication_date=None,
        commencement_date=None,
        effective_from=None,
        effective_until=None,
        created_at=created_at or datetime(2026, 12, 1, tzinfo=timezone.utc),
    )


def _make_chunk(
    chunk_id: str,
    doc_id: str,
    *,
    chunk_index: int,
    page_number: int,
    section_reference: str,
    content: str,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=chunk_id,
        document_id=doc_id,
        chunk_index=chunk_index,
        page_number=page_number,
        section_reference=section_reference,
        content=content,
    )


class _FakeQuery:
    def __init__(self, rows: list[SimpleNamespace]) -> None:
        self._rows = list(rows)

    def join(self, *_args: object, **_kwargs: object) -> "_FakeQuery":
        return self

    def filter(self, *criteria: object) -> "_FakeQuery":
        filtered = self._rows
        for criterion in criteria:
            left = getattr(criterion, "left", None)
            right = getattr(criterion, "right", None)
            key = getattr(left, "key", None)
            if key is None:
                continue
            value = getattr(right, "value", None)
            if isinstance(value, (list, tuple, set)):
                filtered = [row for row in filtered if getattr(row, key) in value]
            else:
                filtered = [row for row in filtered if getattr(row, key) == value]
        return _FakeQuery(filtered)

    def order_by(self, *clauses: object) -> "_FakeQuery":
        rows = list(self._rows)
        for clause in reversed(clauses):
            element = getattr(clause, "element", clause)
            key = getattr(element, "key", None)
            if key is None:
                continue
            reverse = "DESC" in str(clause).upper()
            rows.sort(key=lambda row: getattr(row, key), reverse=reverse)
        return _FakeQuery(rows)

    def all(self) -> list[SimpleNamespace]:
        return list(self._rows)

    def first(self) -> SimpleNamespace | None:
        return self._rows[0] if self._rows else None


class _FakeDB:
    def __init__(
        self,
        documents: list[SimpleNamespace],
        chunks: list[SimpleNamespace],
    ) -> None:
        self._documents = documents
        self._chunks = chunks

    def get(self, model: object, ident: str) -> SimpleNamespace | None:
        if model is DocumentModel:
            return next((doc for doc in self._documents if doc.id == ident), None)
        if model is DocumentChunkModel:
            return next((chunk for chunk in self._chunks if chunk.id == ident), None)
        return None

    def query(self, model: object) -> _FakeQuery:
        if model is DocumentModel:
            return _FakeQuery(self._documents)
        if model is DocumentChunkModel:
            return _FakeQuery(self._chunks)
        return _FakeQuery([])


def test_conservative_family_resolution_keeps_standalone_and_weak_matches_separate() -> None:
    docs = [
        _make_doc("solo-1", "employment-policy"),
        _make_doc("weak-1", "employment-policy-india"),
        _make_doc("weak-2", "employment-policy-singapore"),
        _make_doc(
            "fam-v1",
            "labour-code-v1",
            created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
        ),
        _make_doc(
            "fam-v2",
            "labour-code-v2",
            created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
        ),
    ]

    resolved = resolve_document_versions(docs)

    assert resolved["solo-1"].version_label is None
    assert resolved["solo-1"].total_versions == 1
    assert resolved["weak-1"].version_label is None
    assert resolved["weak-2"].version_label is None

    assert resolved["fam-v1"].document_family == "labour-code"
    assert resolved["fam-v1"].version_label == "v1"
    assert resolved["fam-v1"].version_number == 1
    assert resolved["fam-v1"].total_versions == 2
    assert resolved["fam-v1"].previous_version_id is None

    assert resolved["fam-v2"].document_family == "labour-code"
    assert resolved["fam-v2"].version_label == "v2"
    assert resolved["fam-v2"].version_number == 2
    assert resolved["fam-v2"].total_versions == 2
    assert resolved["fam-v2"].previous_version_id == "fam-v1"


def test_renamed_explicit_versions_and_domain_isolation() -> None:
    family_a, ver_a = extract_conservative_family_and_version("Safety Charter rev2")
    family_b, ver_b = extract_conservative_family_and_version("Safety Charter")
    assert family_a == family_b == "safety charter"
    assert ver_a == (2,)
    assert ver_b is None

    legal_doc = _make_doc(
        "doc-legal",
        "transformer-paper-v1",
        domain="legal",
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    academic_doc = _make_doc(
        "doc-academic",
        "transformer-paper-v2",
        domain="academic",
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )

    resolved = resolve_document_versions([legal_doc, academic_doc])
    assert resolved["doc-legal"].version_label is None
    assert resolved["doc-legal"].total_versions == 1
    assert resolved["doc-academic"].version_label is None
    assert resolved["doc-academic"].total_versions == 1


def test_compare_handles_duplicates_reordered_chunks_and_provenance() -> None:
    doc_v1 = _make_doc(
        "doc-v1",
        "compliance-policy-v1",
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    doc_v2 = _make_doc(
        "doc-v2",
        "compliance-policy-v2",
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    chunks = [
        _make_chunk(
            "b-dup-1",
            "doc-v1",
            chunk_index=0,
            page_number=1,
            section_reference="Section 1",
            content="Standard compliance notice.",
        ),
        _make_chunk(
            "b-dup-2",
            "doc-v1",
            chunk_index=1,
            page_number=2,
            section_reference="Section 1",
            content="Standard compliance notice.",
        ),
        _make_chunk(
            "b-mod",
            "doc-v1",
            chunk_index=2,
            page_number=2,
            section_reference="Section 2",
            content="Employers must submit quarterly registers within 30 days.",
        ),
        _make_chunk(
            "b-reordered",
            "doc-v1",
            chunk_index=3,
            page_number=3,
            section_reference="Section 3",
            content="Annual audit records shall be retained for five years.",
        ),
        # Target reverses order of reordered chunk, keeps only ONE duplicate, and modifies Section 2.
        _make_chunk(
            "t-reordered",
            "doc-v2",
            chunk_index=0,
            page_number=1,
            section_reference="Section 3",
            content="Annual audit records shall be retained for five years.",
        ),
        _make_chunk(
            "t-dup-1",
            "doc-v2",
            chunk_index=1,
            page_number=2,
            section_reference="Section 1",
            content="Standard compliance notice.",
        ),
        _make_chunk(
            "t-mod",
            "doc-v2",
            chunk_index=2,
            page_number=3,
            section_reference="Section 2",
            content="Employers must submit quarterly registers within 45 days.",
        ),
    ]
    db = _FakeDB([doc_v1, doc_v2], chunks)

    result = compare_document_versions(
        db,
        base_document_id="doc-v1",
        target_document_id="doc-v2",
        include_unchanged=True,
    )

    assert result.relationship == "same_family"
    assert result.document_family == "compliance-policy"
    assert result.summary.total_base_chunks == 4
    assert result.summary.total_target_chunks == 3
    # 2 identical base passages vs 1 target passage -> 1 unchanged + 1 removed (plus 1 reordered unchanged)
    assert result.summary.unchanged_count == 2
    assert result.summary.removed_count == 1
    assert result.summary.modified_count == 1
    assert result.summary.added_count == 0

    mod_item = next(c for c in result.changes if c.change_type == "modified")
    assert mod_item.base_passage is not None
    assert mod_item.target_passage is not None
    assert mod_item.base_passage.chunk_id == "b-mod"
    assert mod_item.base_passage.page_number == 2
    assert mod_item.base_passage.section_reference == "Section 2"
    assert mod_item.target_passage.chunk_id == "t-mod"
    assert mod_item.target_passage.page_number == 3
    assert any(seg.kind == "remove" and "30" in seg.text for seg in mod_item.diff_segments)
    assert any(seg.kind == "add" and "45" in seg.text for seg in mod_item.diff_segments)

    reordered_unchanged = [
        c for c in result.changes if c.change_type == "unchanged" and c.reordered
    ]
    assert [c.base_passage.chunk_id for c in reordered_unchanged] == ["b-reordered"]
    assert reordered_unchanged[0].target_passage.chunk_id == "t-reordered"
    assert mod_item.reordered is False


def test_duplicate_passages_prioritize_exact_section_match_over_sequential_order() -> None:
    doc_v1 = _make_doc(
        "dup-v1",
        "factory-rules-v1",
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    doc_v2 = _make_doc(
        "dup-v2",
        "factory-rules-v2",
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    chunks = [
        _make_chunk(
            "b-sec1-dup",
            "dup-v1",
            chunk_index=0,
            page_number=1,
            section_reference="Section 1",
            content="Standard compliance notice.",
        ),
        _make_chunk(
            "b-sec2-dup",
            "dup-v1",
            chunk_index=1,
            page_number=2,
            section_reference="Section 2",
            content="Standard compliance notice.",
        ),
        # Target removes Section 1 and shifts Section 2 to page 1 / index 0.
        _make_chunk(
            "t-sec2-dup",
            "dup-v2",
            chunk_index=0,
            page_number=1,
            section_reference="Section 2",
            content="Standard compliance notice.",
        ),
    ]
    db = _FakeDB([doc_v1, doc_v2], chunks)

    forward = compare_document_versions(
        db,
        base_document_id="dup-v1",
        target_document_id="dup-v2",
        include_unchanged=True,
    )
    assert forward.summary.unchanged_count == 1
    assert forward.summary.removed_count == 1
    assert forward.summary.added_count == 0
    unchanged = next(c for c in forward.changes if c.change_type == "unchanged")
    removed = next(c for c in forward.changes if c.change_type == "removed")
    assert unchanged.base_passage.chunk_id == "b-sec2-dup"
    assert unchanged.target_passage.chunk_id == "t-sec2-dup"
    assert unchanged.reordered is False
    assert removed.base_passage.chunk_id == "b-sec1-dup"

    # Symmetric case: target contains duplicate sections while base has only Section 2.
    reverse = compare_document_versions(
        db,
        base_document_id="dup-v2",
        target_document_id="dup-v1",
        include_unchanged=True,
    )
    assert reverse.summary.unchanged_count == 1
    assert reverse.summary.added_count == 1
    assert reverse.summary.removed_count == 0
    rev_unchanged = next(c for c in reverse.changes if c.change_type == "unchanged")
    rev_added = next(c for c in reverse.changes if c.change_type == "added")
    assert rev_unchanged.base_passage.chunk_id == "t-sec2-dup"
    assert rev_unchanged.target_passage.chunk_id == "b-sec2-dup"
    assert rev_unchanged.reordered is False
    assert rev_added.target_passage.chunk_id == "b-sec1-dup"


def test_page_shift_without_order_swap_is_not_reordered_while_true_move_is() -> None:
    doc_v1 = _make_doc(
        "shift-v1",
        "wage-rules-v1",
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    doc_v2 = _make_doc(
        "shift-v2",
        "wage-rules-v2",
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    shift_chunks = [
        _make_chunk(
            "s-b0-del",
            "shift-v1",
            chunk_index=0,
            page_number=1,
            section_reference="Section 1",
            content="Transitional registration clause repealed in the updated code.",
        ),
        _make_chunk(
            "s-b1-un",
            "shift-v1",
            chunk_index=1,
            page_number=2,
            section_reference="Section 2",
            content="Employers shall maintain digital muster rolls at each establishment.",
        ),
        _make_chunk(
            "s-b2-mod",
            "shift-v1",
            chunk_index=2,
            page_number=2,
            section_reference="Section 3",
            content="Quarterly safety filings are due within 30 days of period close.",
        ),
        # Target deletes Section 1, shifting Section 2 & 3 up onto page 1 in identical order.
        _make_chunk(
            "s-t0-un",
            "shift-v2",
            chunk_index=0,
            page_number=1,
            section_reference="Section 2",
            content="Employers shall maintain digital muster rolls at each establishment.",
        ),
        _make_chunk(
            "s-t1-mod",
            "shift-v2",
            chunk_index=1,
            page_number=1,
            section_reference="Section 3",
            content="Quarterly safety filings are due within 45 days of period close.",
        ),
    ]
    shift_res = compare_document_versions(
        _FakeDB([doc_v1, doc_v2], shift_chunks),
        base_document_id="shift-v1",
        target_document_id="shift-v2",
        include_unchanged=True,
    )
    assert shift_res.summary.unchanged_count == 1
    assert shift_res.summary.modified_count == 1
    assert shift_res.summary.removed_count == 1
    assert all(not change.reordered for change in shift_res.changes)

    # Now actually move the modified Section 3 ahead of Section 2 (relative swap).
    move_doc_v1 = _make_doc("move-v1", "move-rules-v1")
    move_doc_v2 = _make_doc("move-v2", "move-rules-v2")
    move_chunks = [
        _make_chunk(
            "m-b0",
            "move-v1",
            chunk_index=0,
            page_number=1,
            section_reference="Section 1",
            content="First static obligation for general factories.",
        ),
        _make_chunk(
            "m-b1",
            "move-v1",
            chunk_index=1,
            page_number=2,
            section_reference="Section 2",
            content="Second static obligation for warehouse ventilation.",
        ),
        _make_chunk(
            "m-b2-mod",
            "move-v1",
            chunk_index=2,
            page_number=3,
            section_reference="Section 3",
            content="Quarterly safety filings are due within 30 days of period close.",
        ),
        # Target moves modified Section 3 to index 0 / page 1 before Section 1 and Section 2.
        _make_chunk(
            "m-t0-mod",
            "move-v2",
            chunk_index=0,
            page_number=1,
            section_reference="Section 3",
            content="Quarterly safety filings are due within 45 days of period close.",
        ),
        _make_chunk(
            "m-t1",
            "move-v2",
            chunk_index=1,
            page_number=1,
            section_reference="Section 1",
            content="First static obligation for general factories.",
        ),
        _make_chunk(
            "m-t2",
            "move-v2",
            chunk_index=2,
            page_number=2,
            section_reference="Section 2",
            content="Second static obligation for warehouse ventilation.",
        ),
    ]
    move_res = compare_document_versions(
        _FakeDB([move_doc_v1, move_doc_v2], move_chunks),
        base_document_id="move-v1",
        target_document_id="move-v2",
        include_unchanged=True,
    )
    reordered_items = [c for c in move_res.changes if c.reordered]
    assert len(reordered_items) == 1
    assert reordered_items[0].change_type == "modified"
    assert reordered_items[0].base_passage.chunk_id == "m-b2-mod"
    assert reordered_items[0].target_passage.chunk_id == "m-t0-mod"


def test_uncertain_low_similarity_passages_split_into_added_and_removed() -> None:
    doc_a = _make_doc("doc-a", "policy-a", domain="legal")
    doc_b = _make_doc("doc-b", "paper-b", domain="academic")
    chunks = [
        _make_chunk(
            "c-a1",
            "doc-a",
            chunk_index=0,
            page_number=1,
            section_reference="Clause 4",
            content="Minimum wage boards review regional cost indices annually.",
        ),
        _make_chunk(
            "c-b1",
            "doc-b",
            chunk_index=0,
            page_number=1,
            section_reference="Section 3.2",
            content="Scaled dot-product attention divides queries by sqrt(d_k).",
        ),
    ]
    db = _FakeDB([doc_a, doc_b], chunks)

    result = compare_document_versions(
        db, base_document_id="doc-a", target_document_id="doc-b"
    )

    assert result.relationship == "cross_document"
    assert result.summary.modified_count == 0
    assert result.summary.removed_count == 1
    assert result.summary.added_count == 1


def test_compare_missing_document_id_raises_not_found() -> None:
    doc_a = _make_doc("doc-a", "existing-doc")
    db = _FakeDB([doc_a], [])

    with pytest.raises(DocumentNotFoundError):
        compare_document_versions(
            db, base_document_id="doc-a", target_document_id="missing-id"
        )


def test_documents_routes_list_compare_missing_404_and_api_key_enforcement(monkeypatch) -> None:
    doc_v1 = _make_doc(
        "doc-v1",
        "code-on-wages-v1",
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    doc_v2 = _make_doc(
        "doc-v2",
        "code-on-wages-v2",
        created_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    chunks = [
        _make_chunk(
            "c1",
            "doc-v1",
            chunk_index=0,
            page_number=1,
            section_reference="Section 5",
            content="Payment of wages before the seventh day of the month.",
        ),
        _make_chunk(
            "c2",
            "doc-v2",
            chunk_index=0,
            page_number=1,
            section_reference="Section 5",
            content="Payment of wages before the tenth day of the month.",
        ),
    ]
    db = _FakeDB([doc_v1, doc_v2], chunks)
    app.dependency_overrides[get_db] = lambda: db

    try:
        with TestClient(app) as client:
            list_res = client.get("/api/v1/documents/")
            assert list_res.status_code == 200
            items_by_id = {item["id"]: item for item in list_res.json()["items"]}
            assert items_by_id["doc-v1"]["version_label"] == "v1"
            assert items_by_id["doc-v2"]["version_label"] == "v2"
            assert items_by_id["doc-v2"]["previous_version_id"] == "doc-v1"

            cmp_res = client.post(
                "/api/v1/documents/compare",
                json={"baseDocumentId": "doc-v1", "targetDocumentId": "doc-v2"},
            )
            assert cmp_res.status_code == 200
            payload = cmp_res.json()
            assert payload["relationship"] == "same_family"
            assert payload["summary"]["modifiedCount"] == 1
            assert payload["changes"][0]["basePassage"]["chunkId"] == "c1"
            assert payload["changes"][0]["targetPassage"]["chunkId"] == "c2"

            missing_res = client.post(
                "/api/v1/documents/compare",
                json={"baseDocumentId": "doc-v1", "targetDocumentId": "does-not-exist"},
            )
            assert missing_res.status_code == 404

            monkeypatch.setattr(settings, "STASIS_API_TOKEN", "secret-token")
            unauth_res = client.post(
                "/api/v1/documents/compare",
                json={"baseDocumentId": "doc-v1", "targetDocumentId": "doc-v2"},
            )
            assert unauth_res.status_code == 401

            auth_res = client.post(
                "/api/v1/documents/compare",
                headers={"X-Stasis-Api-Key": "secret-token"},
                json={"baseDocumentId": "doc-v1", "targetDocumentId": "doc-v2"},
            )
            assert auth_res.status_code == 200
    finally:
        app.dependency_overrides.pop(get_db, None)
