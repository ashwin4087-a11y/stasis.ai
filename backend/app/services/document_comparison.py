"""Conservative document version lineage resolution and deterministic indexed-passage diffing."""

from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher
import re

from sqlalchemy.orm import Session

from app.core.errors import DocumentNotFoundError
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.schemas.documents import (
    DocumentComparisonSummary,
    DocumentPassageRef,
    DocumentRecord,
    DocumentVersionComparisonResponse,
    PassageDiffRecord,
    PassageDiffSegment,
    SimilarityThresholdsRecord,
)

# Documented similarity thresholds for classifying modified vs added/removed passages.
MIN_MODIFICATION_SEQUENCE_RATIO = 0.60
MIN_MODIFICATION_TOKEN_JACCARD = 0.45
SAME_SECTION_SEQUENCE_RATIO = 0.45
SAME_SECTION_TOKEN_JACCARD = 0.35

_EXPLICIT_VERSION_SUFFIX_RE = re.compile(
    r"""
    (?P<sep>[\s._-]+)?
    (?:
        (?:v|ver|version)[\s._-]*(?P<ver_num>\d+(?:\.\d+)*)
        |
        (?:rev|revision)[\s._-]*(?P<rev_num>\d+(?:\.\d+)*)
        |
        \((?P<paren_num>\d+)\)
    )
    \s*$
    """,
    re.IGNORECASE | re.VERBOSE,
)
_TOKEN_RE = re.compile(r"[a-z0-9]+")
_WS_TOKEN_RE = re.compile(r"\S+\s*")


@dataclass(frozen=True)
class ResolvedVersionMeta:
    document_family: str | None
    version_label: str | None
    version_number: int | None
    total_versions: int
    previous_version_id: str | None


def _parse_version_tuple(raw_num: str | None) -> tuple[int, ...] | None:
    if not raw_num:
        return None
    parts = [int(p) for p in raw_num.split(".") if p.isdigit()]
    return tuple(parts) if parts else None


def extract_conservative_family_and_version(
    title: str,
) -> tuple[str, tuple[int, ...] | None]:
    """Extract a conservative normalized family stem and optional explicit trailing version tuple."""
    candidate = title.strip()
    extracted_tuple: tuple[int, ...] | None = None

    # Strip at most two explicit trailing copy/version markers (e.g. "Policy v2 (1)").
    for _ in range(2):
        match = _EXPLICIT_VERSION_SUFFIX_RE.search(candidate)
        if not match:
            break
        prefix = candidate[: match.start()].strip(" ._-")
        if len(prefix) < 2:
            break
        raw_num = (
            match.group("ver_num")
            or match.group("rev_num")
            or match.group("paren_num")
        )
        if extracted_tuple is None:
            extracted_tuple = _parse_version_tuple(raw_num)
        candidate = prefix

    normalized_family = " ".join(re.split(r"[\s._-]+", candidate.strip())).strip()
    return normalized_family.casefold(), extracted_tuple


def resolve_document_versions(
    documents: list[DocumentModel],
) -> dict[str, ResolvedVersionMeta]:
    """Conservatively group documents sharing domain + normalized base family into chronological versions."""
    if not documents:
        return {}

    parsed: dict[str, tuple[str, str, tuple[int, ...] | None]] = {}
    groups: dict[tuple[str, str], list[DocumentModel]] = {}

    for doc in documents:
        domain = getattr(doc, "domain", None) or "legal"
        raw_name = (doc.title or doc.original_filename or doc.id).strip()
        family_key, explicit_ver = extract_conservative_family_and_version(raw_name)
        display_family = _display_family_name(raw_name)
        parsed[doc.id] = (family_key, display_family, explicit_ver)
        if family_key:
            groups.setdefault((domain, family_key), []).append(doc)

    resolved: dict[str, ResolvedVersionMeta] = {}
    for (_domain, _family_key), members in groups.items():
        if len(members) < 2:
            doc = members[0]
            resolved[doc.id] = ResolvedVersionMeta(
                document_family=None,
                version_label=None,
                version_number=None,
                total_versions=1,
                previous_version_id=None,
            )
            continue

        all_explicit = all(parsed[m.id][2] is not None for m in members)

        def _sort_key(doc: DocumentModel):
            explicit = parsed[doc.id][2]
            effective_date = (
                doc.effective_from
                or doc.publication_date
                or (doc.created_at.date() if doc.created_at else date.min)
            )
            if all_explicit:
                return (
                    explicit or (0,),
                    effective_date,
                    doc.created_at.timestamp() if doc.created_at else 0.0,
                    doc.id,
                )
            return (
                effective_date,
                doc.created_at.timestamp() if doc.created_at else 0.0,
                explicit or (0,),
                doc.id,
            )

        ordered = sorted(members, key=_sort_key)
        family_label = parsed[ordered[0].id][1]
        total = len(ordered)
        prev_id: str | None = None
        for idx, doc in enumerate(ordered, start=1):
            resolved[doc.id] = ResolvedVersionMeta(
                document_family=family_label,
                version_label=f"v{idx}",
                version_number=idx,
                total_versions=total,
                previous_version_id=prev_id,
            )
            prev_id = doc.id

    return resolved


def _display_family_name(title: str) -> str:
    candidate = title.strip()
    for _ in range(2):
        match = _EXPLICIT_VERSION_SUFFIX_RE.search(candidate)
        if not match:
            break
        prefix = candidate[: match.start()].strip(" ._-")
        if len(prefix) < 2:
            break
        candidate = prefix
    return " ".join(candidate.split()) or title.strip()


def to_document_record(
    doc: DocumentModel,
    version_meta: ResolvedVersionMeta | None = None,
) -> DocumentRecord:
    base = DocumentRecord.model_validate(doc)
    if version_meta is None:
        return base
    return base.model_copy(
        update={
            "document_family": version_meta.document_family,
            "version_label": version_meta.version_label,
            "version_number": version_meta.version_number,
            "total_versions": version_meta.total_versions,
            "previous_version_id": version_meta.previous_version_id,
        }
    )


def _normalize_passage_text(text: str) -> str:
    return " ".join(text.split()).casefold()


def _normalize_section(section: str | None) -> str | None:
    if not section:
        return None
    cleaned = " ".join(section.split()).casefold()
    if not cleaned or cleaned == "unlabeled page":
        return None
    return cleaned


def _content_tokens(text: str) -> set[str]:
    return set(_TOKEN_RE.findall(text.lower()))


def _compute_token_jaccard(tokens_a: set[str], tokens_b: set[str]) -> float:
    if not tokens_a and not tokens_b:
        return 1.0
    union = tokens_a | tokens_b
    if not union:
        return 0.0
    return len(tokens_a & tokens_b) / len(union)


def _build_word_diff_segments(
    before_text: str, after_text: str
) -> list[PassageDiffSegment]:
    tokens_a = _WS_TOKEN_RE.findall(before_text)
    tokens_b = _WS_TOKEN_RE.findall(after_text)
    matcher = SequenceMatcher(None, tokens_a, tokens_b, autojunk=False)
    segments: list[PassageDiffSegment] = []

    def _append(kind: str, chunk: str) -> None:
        if not chunk:
            return
        if segments and segments[-1].kind == kind:
            segments[-1] = PassageDiffSegment(
                kind=kind, text=f"{segments[-1].text}{chunk}"
            )
        else:
            segments.append(PassageDiffSegment(kind=kind, text=chunk))

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            _append("equal", "".join(tokens_a[i1:i2]))
        elif tag == "delete":
            _append("remove", "".join(tokens_a[i1:i2]))
        elif tag == "insert":
            _append("add", "".join(tokens_b[j1:j2]))
        elif tag == "replace":
            _append("remove", "".join(tokens_a[i1:i2]))
            _append("add", "".join(tokens_b[j1:j2]))
    return segments


def _load_ordered_chunks(db: Session, document_id: str) -> list[DocumentChunkModel]:
    return (
        db.query(DocumentChunkModel)
        .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
        .filter(DocumentPageModel.document_id == document_id)
        .order_by(DocumentChunkModel.page_number, DocumentChunkModel.chunk_index)
        .all()
    )


def _reordered_pair_keys(
    matched_pairs: list[tuple[int, int]],
    base_chunks: list[DocumentChunkModel],
    target_chunks: list[DocumentChunkModel],
) -> set[tuple[int, int]]:
    """Return matched (idx_a, idx_b) pairs that break monotonic document order.

    Uses a longest increasing subsequence (LIS) over target chunk indices ordered by
    base chunk index so pure page-number shifts from insertions or deletions do not
    spuriously mark sequential passages as reordered.
    """
    n = len(matched_pairs)
    if n <= 1:
        return set()

    ordered = sorted(matched_pairs, key=lambda pair: (pair[0], pair[1]))
    # DP state: (lis_len, -total_page_shift, -total_index_shift, prev_pos)
    dp_len = [1] * n
    dp_page_cost = [
        abs(base_chunks[a].page_number - target_chunks[b].page_number)
        for a, b in ordered
    ]
    dp_idx_cost = [abs(a - b) for a, b in ordered]
    parent = [-1] * n

    for i in range(n):
        a_i, b_i = ordered[i]
        page_diff_i = abs(base_chunks[a_i].page_number - target_chunks[b_i].page_number)
        idx_diff_i = abs(a_i - b_i)
        for j in range(i):
            _a_j, b_j = ordered[j]
            if b_j >= b_i:
                continue
            cand_len = dp_len[j] + 1
            cand_page_cost = dp_page_cost[j] + page_diff_i
            cand_idx_cost = dp_idx_cost[j] + idx_diff_i
            if (
                cand_len > dp_len[i]
                or (
                    cand_len == dp_len[i]
                    and (cand_page_cost, cand_idx_cost) < (dp_page_cost[i], dp_idx_cost[i])
                )
            ):
                dp_len[i] = cand_len
                dp_page_cost[i] = cand_page_cost
                dp_idx_cost[i] = cand_idx_cost
                parent[i] = j

    best_end = max(
        range(n),
        key=lambda i: (dp_len[i], -dp_page_cost[i], -dp_idx_cost[i], -i),
    )
    in_lis: set[tuple[int, int]] = set()
    cur = best_end
    while cur != -1:
        in_lis.add(ordered[cur])
        cur = parent[cur]

    return {pair for pair in ordered if pair not in in_lis}


def _to_passage_ref(chunk: DocumentChunkModel) -> DocumentPassageRef:
    return DocumentPassageRef(
        chunkId=chunk.id,
        pageNumber=chunk.page_number,
        sectionReference=chunk.section_reference or "Unlabeled page",
        content=chunk.content,
    )


def compare_document_versions(
    db: Session,
    *,
    base_document_id: str,
    target_document_id: str,
    include_unchanged: bool = False,
) -> DocumentVersionComparisonResponse:
    """Deterministically align and diff persisted indexed passages across two documents."""
    base_doc = db.get(DocumentModel, base_document_id)
    if base_doc is None:
        raise DocumentNotFoundError("Base document was not found.")
    target_doc = db.get(DocumentModel, target_document_id)
    if target_doc is None:
        raise DocumentNotFoundError("Target document was not found.")

    all_docs = db.query(DocumentModel).all()
    if all(d.id != base_doc.id for d in all_docs):
        all_docs.append(base_doc)
    if all(d.id != target_doc.id for d in all_docs):
        all_docs.append(target_doc)
    version_map = resolve_document_versions(all_docs)

    base_meta = version_map.get(base_doc.id)
    target_meta = version_map.get(target_doc.id)
    base_record = to_document_record(base_doc, base_meta)
    target_record = to_document_record(target_doc, target_meta)

    same_family = bool(
        base_meta
        and target_meta
        and base_meta.document_family is not None
        and base_meta.document_family == target_meta.document_family
        and (getattr(base_doc, "domain", None) or "legal")
        == (getattr(target_doc, "domain", None) or "legal")
    )

    base_chunks = _load_ordered_chunks(db, base_doc.id)
    target_chunks = _load_ordered_chunks(db, target_doc.id)

    base_norm = [_normalize_passage_text(c.content) for c in base_chunks]
    target_norm = [_normalize_passage_text(c.content) for c in target_chunks]
    base_sec = [_normalize_section(c.section_reference) for c in base_chunks]
    target_sec = [_normalize_section(c.section_reference) for c in target_chunks]

    matched_base: set[int] = set()
    matched_target: set[int] = set()
    entries: list[tuple[tuple[int, int, int], PassageDiffRecord]] = []

    # Pass 1: Global deterministic 1-to-1 exact normalized text matching,
    # prioritizing exact normalized text + exact section-reference pairs first.
    target_indices_by_text: dict[str, list[int]] = {}
    for idx_b, norm_b in enumerate(target_norm):
        target_indices_by_text.setdefault(norm_b, []).append(idx_b)

    exact_candidates: list[tuple[tuple[int, int, int, int], int, int]] = []
    for idx_a, norm_a in enumerate(base_norm):
        sec_a = base_sec[idx_a]
        for idx_b in target_indices_by_text.get(norm_a, []):
            same_section = (
                1 if (sec_a is not None and sec_a == target_sec[idx_b]) else 0
            )
            rank = (
                same_section,
                -abs(idx_a - idx_b),
                -idx_a,
                -idx_b,
            )
            exact_candidates.append((rank, idx_a, idx_b))

    exact_candidates.sort(key=lambda item: item[0], reverse=True)
    exact_pairs: list[tuple[int, int]] = []
    for _rank, idx_a, idx_b in exact_candidates:
        if idx_a in matched_base or idx_b in matched_target:
            continue
        matched_base.add(idx_a)
        matched_target.add(idx_b)
        exact_pairs.append((idx_a, idx_b))
    exact_pairs.sort(key=lambda pair: pair[0])

    # Pass 2: Deterministic high-confidence similarity alignment for modifications.
    rem_base = [i for i in range(len(base_chunks)) if i not in matched_base]
    rem_target = [j for j in range(len(target_chunks)) if j not in matched_target]

    base_tokens = {i: _content_tokens(base_norm[i]) for i in rem_base}
    target_tokens = {j: _content_tokens(target_norm[j]) for j in rem_target}

    scored_candidates: list[tuple[tuple[int, float, int, int, int], int, int, float]] = []
    for idx_a in rem_base:
        for idx_b in rem_target:
            same_section = (
                base_sec[idx_a] is not None and base_sec[idx_a] == target_sec[idx_b]
            )
            tok_jaccard = _compute_token_jaccard(
                base_tokens[idx_a], target_tokens[idx_b]
            )
            if same_section:
                if tok_jaccard < SAME_SECTION_TOKEN_JACCARD:
                    continue
                seq_ratio = SequenceMatcher(
                    None, base_norm[idx_a], target_norm[idx_b], autojunk=False
                ).ratio()
                if seq_ratio < SAME_SECTION_SEQUENCE_RATIO:
                    continue
            else:
                if tok_jaccard < MIN_MODIFICATION_TOKEN_JACCARD:
                    continue
                seq_ratio = SequenceMatcher(
                    None, base_norm[idx_a], target_norm[idx_b], autojunk=False
                ).ratio()
                if seq_ratio < MIN_MODIFICATION_SEQUENCE_RATIO:
                    continue

            combined = (0.55 * seq_ratio) + (0.45 * tok_jaccard)
            rank = (
                1 if same_section else 0,
                round(combined, 6),
                -abs(idx_a - idx_b),
                -idx_a,
                -idx_b,
            )
            scored_candidates.append((rank, idx_a, idx_b, round(seq_ratio, 4)))

    scored_candidates.sort(key=lambda item: item[0], reverse=True)
    modified_pairs: list[tuple[int, int, float]] = []
    for _rank, idx_a, idx_b, seq_ratio in scored_candidates:
        if idx_a in matched_base or idx_b in matched_target:
            continue
        matched_base.add(idx_a)
        matched_target.add(idx_b)
        modified_pairs.append((idx_a, idx_b, seq_ratio))

    reordered_pairs = _reordered_pair_keys(
        [*exact_pairs, *((idx_a, idx_b) for idx_a, idx_b, _ratio in modified_pairs)],
        base_chunks,
        target_chunks,
    )

    if include_unchanged:
        for idx_a, idx_b in exact_pairs:
            entries.append(
                (
                    (idx_a, idx_b, 0),
                    PassageDiffRecord(
                        changeType="unchanged",
                        similarity=1.0,
                        reordered=(idx_a, idx_b) in reordered_pairs,
                        basePassage=_to_passage_ref(base_chunks[idx_a]),
                        targetPassage=_to_passage_ref(target_chunks[idx_b]),
                        diffSegments=[],
                    ),
                )
            )

    modified_count = len(modified_pairs)
    for idx_a, idx_b, seq_ratio in modified_pairs:
        entries.append(
            (
                (idx_a, idx_b, 1),
                PassageDiffRecord(
                    changeType="modified",
                    similarity=seq_ratio,
                    reordered=(idx_a, idx_b) in reordered_pairs,
                    basePassage=_to_passage_ref(base_chunks[idx_a]),
                    targetPassage=_to_passage_ref(target_chunks[idx_b]),
                    diffSegments=_build_word_diff_segments(
                        base_chunks[idx_a].content,
                        target_chunks[idx_b].content,
                    ),
                ),
            )
        )

    # Pass 3: Unpaired passages become explicit removals and additions (no forced pairing).
    removed_count = 0
    for idx_a in range(len(base_chunks)):
        if idx_a in matched_base:
            continue
        removed_count += 1
        entries.append(
            (
                (idx_a, len(target_chunks) + idx_a, 2),
                PassageDiffRecord(
                    changeType="removed",
                    similarity=None,
                    reordered=False,
                    basePassage=_to_passage_ref(base_chunks[idx_a]),
                    targetPassage=None,
                    diffSegments=[],
                ),
            )
        )

    added_count = 0
    for idx_b in range(len(target_chunks)):
        if idx_b in matched_target:
            continue
        added_count += 1
        entries.append(
            (
                (idx_b, idx_b, 3),
                PassageDiffRecord(
                    changeType="added",
                    similarity=None,
                    reordered=False,
                    basePassage=None,
                    targetPassage=_to_passage_ref(target_chunks[idx_b]),
                    diffSegments=[],
                ),
            )
        )

    entries.sort(key=lambda item: item[0])

    return DocumentVersionComparisonResponse(
        baseDocument=base_record,
        targetDocument=target_record,
        relationship="same_family" if same_family else "cross_document",
        documentFamily=base_meta.document_family if same_family and base_meta else None,
        similarityThresholds=SimilarityThresholdsRecord(
            sequenceRatio=MIN_MODIFICATION_SEQUENCE_RATIO,
            tokenJaccard=MIN_MODIFICATION_TOKEN_JACCARD,
            sameSectionSequenceRatio=SAME_SECTION_SEQUENCE_RATIO,
            sameSectionTokenJaccard=SAME_SECTION_TOKEN_JACCARD,
        ),
        summary=DocumentComparisonSummary(
            totalBaseChunks=len(base_chunks),
            totalTargetChunks=len(target_chunks),
            unchangedCount=len(exact_pairs),
            modifiedCount=modified_count,
            addedCount=added_count,
            removedCount=removed_count,
        ),
        changes=[record for _sort, record in entries],
    )
