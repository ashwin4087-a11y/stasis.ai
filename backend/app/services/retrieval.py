from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.services.embeddings import embed_texts, rerank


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
) -> list[RetrievedPassage]:
    if not query.strip():
        return []

    candidate_limit = settings.RETRIEVAL_CANDIDATES
    query_vector = embed_texts([query])[0]
    distance_expression = DocumentChunkModel.embedding.cosine_distance(query_vector)
    date_filters = []
    if as_of_date:
        date_filters.extend(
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

    semantic_rows = (
        db.query(
            DocumentChunkModel,
            DocumentPageModel,
            DocumentModel,
            distance_expression,
        )
        .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
        .join(DocumentModel, DocumentModel.id == DocumentPageModel.document_id)
        .filter(*date_filters)
        .filter(distance_expression <= settings.SEMANTIC_DISTANCE_THRESHOLD)
        .order_by(distance_expression.asc())
        .limit(candidate_limit)
        .all()
    )

    text_query = func.plainto_tsquery("simple", query)
    text_rank = func.ts_rank_cd(DocumentChunkModel.search_vector, text_query)
    keyword_rows = (
        db.query(DocumentChunkModel, DocumentPageModel, DocumentModel)
        .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
        .join(DocumentModel, DocumentModel.id == DocumentPageModel.document_id)
        .filter(*date_filters)
        .filter(DocumentChunkModel.search_vector.op("@@")(text_query))
        .order_by(text_rank.desc())
        .limit(candidate_limit)
        .all()
    )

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
    rerank_scores = rerank(query, passages)
    ordered = sorted(
        zip(fused_rows, rerank_scores, strict=True),
        key=lambda item: item[1],
        reverse=True,
    )
    result_limit = limit if limit is not None else settings.TOP_K_PROVISIONS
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
        )
        for (chunk, page, document), score in ordered[:result_limit]
    ]
