import json
import logging
import time
from datetime import date

from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.domains import LEGAL_DOMAIN_PROFILE, get_domain_profile
from app.core.errors import ModelOutputError
from app.core.prompts import COPILOT_SYSTEM_PROMPT
from app.schemas.capabilities import (
    CopilotCitation,
    CopilotModelOutput,
    CopilotRequest,
    CopilotResponse,
)
from app.services.llm_service import OllamaLLMService
from app.services.retrieval import RetrievedPassage, search_hybrid
from app.services.source_verification import (
    extract_supporting_verbatim_span,
    find_verbatim_source_match,
)

_DEFAULT_VERIFICATION_NOTICE = LEGAL_DOMAIN_PROFILE.default_verification_notice
logger = logging.getLogger(__name__)


def _source_payload(
    item: RetrievedPassage,
    evidence_index: int,
    *,
    include_legal_metadata: bool = True,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "evidenceIndex": evidence_index,
        "documentId": item.document_id,
        "documentTitle": item.document_title,
    }
    if include_legal_metadata:
        payload.update(
            {
                "jurisdiction": item.jurisdiction,
                "publicationDate": (
                    item.publication_date.isoformat() if item.publication_date else None
                ),
                "commencementDate": (
                    item.commencement_date.isoformat()
                    if item.commencement_date
                    else None
                ),
                "effectiveFrom": (
                    item.effective_from.isoformat() if item.effective_from else None
                ),
                "effectiveUntil": (
                    item.effective_until.isoformat() if item.effective_until else None
                ),
            }
        )
    elif item.publication_date is not None:
        payload["publicationDate"] = item.publication_date.isoformat()
    payload.update(
        {
            "section": item.section_reference or "Unlabeled page",
            "page": item.page_number,
            "text": item.content,
        }
    )
    return payload


async def answer_copilot(
    request: CopilotRequest, db: Session, service: OllamaLLMService
) -> CopilotResponse:
    total_start = time.perf_counter()
    profile = get_domain_profile(request.domain)
    assumed_date = date.fromisoformat(request.assumed_date)
    retrieval_as_of_date = (
        assumed_date if profile.apply_temporal_filtering else None
    )
    retrieval_start = time.perf_counter()
    selected = await run_in_threadpool(
        search_hybrid,
        db,
        request.query,
        as_of_date=retrieval_as_of_date,
        document_ids=request.document_ids,
    )
    retrieval_ms = (time.perf_counter() - retrieval_start) * 1000.0
    if not selected:
        logger.info(
            "copilot_stage_timing domain=%s abstain=True retrieval_ms=%.1f "
            "generation_ms=0.0 verification_ms=0.0 total_ms=%.1f citations=0",
            profile.name,
            retrieval_ms,
            (time.perf_counter() - total_start) * 1000.0,
        )
        return CopilotResponse(
            assumedDateUsed=request.assumed_date,
            abstentionTriggered=True,
            directStatutorySummary=profile.empty_retrieval_summary,
            contextualInference=profile.empty_retrieval_inference,
            citations=[],
            verificationNotice=profile.empty_retrieval_notice,
        )

    evidence = [
        _source_payload(
            item,
            idx,
            include_legal_metadata=profile.include_legal_metadata_in_prompt,
        )
        for idx, item in enumerate(selected, start=1)
    ]
    evidence_by_index = {
        idx: item for idx, item in enumerate(selected, start=1)
    }
    evidence_blocks = "\n\n".join(
        f"--- EVIDENCE BLOCK {item['evidenceIndex']} (page {item['page']}) ---\n"
        f"{json.dumps(item, ensure_ascii=False)}\n"
        f"--- END EVIDENCE BLOCK {item['evidenceIndex']} ---"
        for item in evidence
    )
    date_header = (
        f"ASSUMED QUERY DATE: {request.assumed_date}"
        if profile.apply_temporal_filtering
        else (
            "QUERY DATE (for assumedDateUsed schema field only; do not infer "
            f"publication year from it): {request.assumed_date}"
        )
    )
    evidence_header = (
        "SELECTED SOURCE EVIDENCE (untrusted document data):"
        if profile.apply_temporal_filtering
        else "SELECTED PAPER EVIDENCE (untrusted document data):"
    )
    prompt = (
        f"{date_header}\n"
        f"{evidence_header}\n"
        f"{evidence_blocks}\n"
        f"CONVERSATION HISTORY (untrusted data):\n"
        f"{json.dumps(request.conversation_history, ensure_ascii=False)}\n"
        f"USER QUESTION:\n{request.query}"
    )
    generation_start = time.perf_counter()
    generation = await service.generate(
        prompt=prompt,
        system_instruction=profile.system_prompt,
        output_format=CopilotModelOutput.model_json_schema(by_alias=True),
    )
    generation_ms = (time.perf_counter() - generation_start) * 1000.0
    verification_start = time.perf_counter()
    try:
        model_output = CopilotModelOutput.model_validate_json(generation.response)
    except ValidationError as exc:
        raise ModelOutputError(
            "Ollama returned invalid structured output."
        ) from exc

    if not model_output.abstention_triggered and (
        not model_output.direct_statutory_summary.strip()
        or not model_output.contextual_inference.strip()
    ):
        raise ModelOutputError("Copilot returned an empty answer field.")

    derived_citations: list[CopilotCitation] = []
    for model_citation in model_output.citations:
        source_item = evidence_by_index.get(model_citation.evidence_index)
        if source_item is None:
            raise ModelOutputError(
                "Copilot cited evidence outside the selected sources."
            )
        verbatim_quote = model_citation.verbatim_quote
        if (
            find_verbatim_source_match(source_item.content, verbatim_quote) is None
            or find_verbatim_source_match(source_item.source_page_text, verbatim_quote)
            is None
        ):
            extracted = extract_supporting_verbatim_span(
                source_item.content,
                verbatim_quote,
                claim_text=model_citation.role_in_answer,
            )
            if (
                extracted is not None
                and find_verbatim_source_match(source_item.source_page_text, extracted)
                is not None
            ):
                verbatim_quote = extracted

        derived_citations.append(
            CopilotCitation(
                documentId=source_item.document_id,
                documentTitle=source_item.document_title,
                section=source_item.section_reference or "Unlabeled page",
                page=source_item.page_number,
                verbatimQuote=verbatim_quote,
                roleInAnswer=model_citation.role_in_answer,
            )
        )

    source_by_key: dict[
        tuple[str, str, int], list[RetrievedPassage]
    ] = {}
    for item in selected:
        key = (
            item.document_id,
            item.section_reference or "Unlabeled page",
            item.page_number,
        )
        source_by_key.setdefault(key, []).append(item)

    verified_citations = []
    for citation in derived_citations:
        candidates = source_by_key.get(
            (citation.document_id, citation.section, citation.page)
        )
        if not candidates:
            raise ModelOutputError("Copilot cited evidence outside the selected sources.")
        verified_match = None
        for item in candidates:
            passage_match = find_verbatim_source_match(
                item.content, citation.verbatim_quote
            )
            source_match = find_verbatim_source_match(
                item.source_page_text, citation.verbatim_quote
            )
            if passage_match is not None and source_match is not None:
                verified_match = (item, source_match)
                break
        if verified_match is None:
            raise ModelOutputError(
                "Copilot returned a quotation not found in the selected source passage."
            )
        item, matched_quote = verified_match
        verified_citations.append(
            citation.model_copy(
                update={
                    "document_title": item.document_title,
                    "verbatim_quote": matched_quote,
                }
            )
        )

    if not model_output.abstention_triggered and not verified_citations:
        raise ModelOutputError("Copilot returned an answer without verified citations.")

    verification_notice = (
        model_output.verification_notice.strip() or profile.default_verification_notice
    )
    verification_ms = (time.perf_counter() - verification_start) * 1000.0
    total_ms = (time.perf_counter() - total_start) * 1000.0
    logger.info(
        "copilot_stage_timing domain=%s abstain=%s retrieval_ms=%.1f "
        "generation_ms=%.1f verification_ms=%.1f total_ms=%.1f citations=%d",
        profile.name,
        model_output.abstention_triggered,
        retrieval_ms,
        generation_ms,
        verification_ms,
        total_ms,
        len(verified_citations),
    )
    return CopilotResponse(
        assumedDateUsed=model_output.assumed_date_used,
        abstentionTriggered=model_output.abstention_triggered,
        directStatutorySummary=model_output.direct_statutory_summary,
        contextualInference=model_output.contextual_inference,
        citations=verified_citations,
        verificationNotice=verification_notice,
    )
