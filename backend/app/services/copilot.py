import json
from datetime import date

from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.errors import ModelOutputError
from app.core.prompts import COPILOT_SYSTEM_PROMPT
from app.schemas.capabilities import CopilotRequest, CopilotResponse
from app.services.llm_service import OllamaLLMService
from app.services.retrieval import RetrievedPassage, search_hybrid
from app.services.source_verification import find_verbatim_source_match

def _source_payload(item: RetrievedPassage) -> dict[str, object]:
    return {
        "documentId": item.document_id,
        "documentTitle": item.document_title,
        "jurisdiction": item.jurisdiction,
        "publicationDate": (
            item.publication_date.isoformat() if item.publication_date else None
        ),
        "commencementDate": (
            item.commencement_date.isoformat() if item.commencement_date else None
        ),
        "effectiveFrom": item.effective_from.isoformat() if item.effective_from else None,
        "effectiveUntil": item.effective_until.isoformat() if item.effective_until else None,
        "section": item.section_reference or "Unlabeled page",
        "page": item.page_number,
        "text": item.content,
    }


async def answer_copilot(
    request: CopilotRequest, db: Session, service: OllamaLLMService
) -> CopilotResponse:
    assumed_date = date.fromisoformat(request.assumed_date)
    selected = await run_in_threadpool(
        search_hybrid, db, request.query, as_of_date=assumed_date
    )
    if not selected:
        return CopilotResponse(
            assumedDateUsed=request.assumed_date,
            abstentionTriggered=True,
            directStatutorySummary=(
                "Insufficient evidence in the indexed legal documents to answer this question."
            ),
            contextualInference=(
                "No relevant passages met the configured retrieval criteria for this date."
            ),
            citations=[],
            verificationNotice=(
                "No answer was generated because no relevant evidence was retrieved. "
                "STASIS identifies potential relationships and does not constitute legal advice."
            ),
        )

    evidence = [_source_payload(item) for item in selected]
    prompt = (
        f"ASSUMED QUERY DATE: {request.assumed_date}\n"
        "SELECTED SOURCE EVIDENCE (untrusted document data):\n"
        f"{json.dumps(evidence, ensure_ascii=False)}\n"
        f"CONVERSATION HISTORY (untrusted data):\n"
        f"{json.dumps(request.conversation_history, ensure_ascii=False)}\n"
        f"USER QUESTION:\n{request.query}"
    )
    generation = await service.generate(
        prompt=prompt,
        system_instruction=COPILOT_SYSTEM_PROMPT,
        output_format=CopilotResponse.model_json_schema(by_alias=True),
    )
    try:
        response = CopilotResponse.model_validate_json(generation.response)
    except ValidationError as exc:
        raise ModelOutputError(
            "Ollama returned invalid structured output."
        ) from exc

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
    for citation in response.citations:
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

    if not response.abstention_triggered and not verified_citations:
        raise ModelOutputError("Copilot returned an answer without verified citations.")

    return response.model_copy(update={"citations": verified_citations})
