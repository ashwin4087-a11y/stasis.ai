import logging
import re
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.domains import DomainName, get_domain_profile
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.services.embeddings import embed_texts, rerank

logger = logging.getLogger(__name__)

_KEYWORD_TOKEN_PATTERN = re.compile(r"[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*")
# Keep negations (not, no, nor, neither, never, without, unless, except)
# and legal modals/identifiers (shall, must, may, section, rule, act) intact.
_STOPWORDS = frozenset(
    {
        "a",
        "about",
        "am",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "been",
        "being",
        "by",
        "did",
        "do",
        "does",
        "for",
        "from",
        "had",
        "has",
        "have",
        "how",
        "in",
        "into",
        "is",
        "it",
        "its",
        "of",
        "on",
        "or",
        "that",
        "the",
        "their",
        "them",
        "there",
        "these",
        "they",
        "this",
        "those",
        "to",
        "was",
        "were",
        "what",
        "when",
        "where",
        "which",
        "who",
        "whom",
        "whose",
        "why",
        "will",
        "with",
        "would",
    }
)


def build_keyword_query(query: str) -> str:
    """Build an OR-joined websearch query while preserving negations and section numbers."""
    raw_tokens = _KEYWORD_TOKEN_PATTERN.findall(query.lower())
    if not raw_tokens:
        return ""
    filtered = [
        token
        for token in raw_tokens
        if token not in _STOPWORDS and (len(token) > 1 or token.isdigit())
    ]
    selected = list(dict.fromkeys(filtered or raw_tokens))
    return " OR ".join(selected)


@dataclass(frozen=True)
class RetrievedPassage:
    document_id: str
    document_title: str
    jurisdiction: str | None
    page_number: int
    section_reference: str | None
    content: str
    source_page_text: str
    relevance_score: float
    publication_date: date | None
    commencement_date: date | None
    effective_from: date | None
    effective_until: date | None
    domain: DomainName = "legal"


def reciprocal_rank_fusion(
    rankings: list[list[str]], rank_constant: int
) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, item_id in enumerate(ranking, start=1):
            scores[item_id] = scores.get(item_id, 0.0) + 1.0 / (
                rank_constant + rank
            )
    return sorted(scores.items(), key=lambda item: (-item[1], item[0]))


def search_hybrid(
    db: Session,
    query: str,
    *,
    limit: int | None = None,
    as_of_date: date | None = None,
    document_ids: Sequence[str] | None = None,
    domain: DomainName | None = None,
) -> list[RetrievedPassage]:
    if not query.strip():
        return []

    total_start = time.perf_counter()
    filters = []
    if domain is not None:
        profile = get_domain_profile(domain)
        filters.append(DocumentModel.domain == profile.name)
    if as_of_date:
        filters.extend(
            [
                or_(
                    DocumentModel.publication_date.is_(None),
                    DocumentModel.publication_date <= as_of_date,
                ),
                or_(
                    DocumentModel.commencement_date.is_(None),
                    DocumentModel.commencement_date <= as_of_date,
                ),
                or_(
                    DocumentModel.effective_from.is_(None),
                    DocumentModel.effective_from <= as_of_date,
                ),
                or_(
                    DocumentModel.effective_until.is_(None),
                    DocumentModel.effective_until > as_of_date,
                ),
            ]
        )

    if document_ids is not None:
        normalized_doc_ids = list(
            dict.fromkeys(doc_id.strip() for doc_id in document_ids if doc_id.strip())
        )
        if not normalized_doc_ids:
            return []
        filters.append(DocumentModel.id.in_(normalized_doc_ids))

    candidate_limit = settings.RETRIEVAL_CANDIDATES
    embed_start = time.perf_counter()
    query_vector = embed_texts([query])[0]
    embed_ms = (time.perf_counter() - embed_start) * 1000.0
    distance_expression = DocumentChunkModel.embedding.cosine_distance(query_vector)

    semantic_start = time.perf_counter()
    semantic_rows = (
        db.query(
            DocumentChunkModel,
            DocumentPageModel,
            DocumentModel,
            distance_expression,
        )
        .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
        .join(DocumentModel, DocumentModel.id == DocumentPageModel.document_id)
        .filter(*filters)
        .filter(distance_expression <= settings.SEMANTIC_DISTANCE_THRESHOLD)
        .order_by(distance_expression.asc())
        .limit(candidate_limit)
        .all()
    )
    semantic_ms = (time.perf_counter() - semantic_start) * 1000.0

    keyword_start = time.perf_counter()
    keyword_query = build_keyword_query(query)
    if keyword_query:
        text_query = func.websearch_to_tsquery("simple", keyword_query)
        text_rank = func.ts_rank_cd(DocumentChunkModel.search_vector, text_query)
        keyword_rows = (
            db.query(DocumentChunkModel, DocumentPageModel, DocumentModel)
            .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
            .join(DocumentModel, DocumentModel.id == DocumentPageModel.document_id)
            .filter(*filters)
            .filter(DocumentChunkModel.search_vector.op("@@")(text_query))
            .order_by(text_rank.desc())
            .limit(candidate_limit)
            .all()
        )
    else:
        keyword_rows = []
    keyword_ms = (time.perf_counter() - keyword_start) * 1000.0

    chunks_by_id: dict[
        str, tuple[DocumentChunkModel, DocumentPageModel, DocumentModel]
    ] = {}
    semantic_ids: list[str] = []
    keyword_ids: list[str] = []
    for chunk, page, document, _distance in semantic_rows:
        chunks_by_id[chunk.id] = (chunk, page, document)
        semantic_ids.append(chunk.id)
    for chunk, page, document in keyword_rows:
        chunks_by_id[chunk.id] = (chunk, page, document)
        keyword_ids.append(chunk.id)

    fused = reciprocal_rank_fusion(
        [semantic_ids, keyword_ids], settings.RRF_K
    )
    if not fused:
        return []

    fused_rows = [chunks_by_id[chunk_id] for chunk_id, _ in fused]
    passages = [chunk.content for chunk, _page, _document in fused_rows]
    rerank_start = time.perf_counter()
    rerank_scores = rerank(query, passages)
    rerank_ms = (time.perf_counter() - rerank_start) * 1000.0
    ordered = sorted(
        zip(fused_rows, rerank_scores, strict=True),
        key=lambda item: item[1],
        reverse=True,
    )
    filtered_ordered = [
        item for item in ordered if item[1] >= settings.RERANK_MIN_SCORE
    ]
    result_limit = limit if limit is not None else settings.TOP_K_PROVISIONS
    selected_rows = filtered_ordered[:result_limit]
    total_ms = (time.perf_counter() - total_start) * 1000.0
    logger.info(
        "hybrid_retrieval_timing embed_ms=%.1f semantic_ms=%.1f keyword_ms=%.1f "
        "rerank_ms=%.1f total_ms=%.1f candidates=%d results=%d",
        embed_ms,
        semantic_ms,
        keyword_ms,
        rerank_ms,
        total_ms,
        len(fused_rows),
        len(selected_rows),
    )
    return [
        RetrievedPassage(
            document_id=document.id,
            document_title=document.title,
            jurisdiction=document.jurisdiction,
            page_number=chunk.page_number,
            section_reference=chunk.section_reference,
            content=chunk.content,
            source_page_text=page.source_text,
            relevance_score=score,
            publication_date=document.publication_date,
            commencement_date=document.commencement_date,
            effective_from=document.effective_from,
            effective_until=document.effective_until,
            domain=getattr(document, "domain", None) or "legal",
        )
        for (chunk, page, document), score in selected_rows
    ]
