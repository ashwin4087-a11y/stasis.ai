import json
import logging
import re
import time
from datetime import date

from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.database import release_read_session
from app.core.domains import LEGAL_DOMAIN_PROFILE, get_domain_profile
from app.core.errors import ModelOutputError
from app.core.prompts import COPILOT_SYSTEM_PROMPT
from app.schemas.capabilities import (
    CopilotCitation,
    CopilotModelOutput,
    CopilotRequest,
    CopilotResponse,
)
from app.services.llm_service import OllamaLLMService, _strip_json_fences
from app.services.retrieval import RetrievedPassage, search_hybrid
from app.services.source_verification import (
    extract_supporting_verbatim_span,
    extract_verified_segments,
    find_verbatim_source_match,
    has_integrity_conflict,
)

_DEFAULT_VERIFICATION_NOTICE = LEGAL_DOMAIN_PROFILE.default_verification_notice
_MAX_HISTORY_TURNS = 2
_MAX_HISTORY_FIELD_CHARS = 240
_MAX_HISTORY_TOTAL_CHARS = 700
_MAX_RETRIEVAL_QUERY_CHARS = 320
_FOLLOWUP_REFERENCE_PATTERN = re.compile(
    r"\b(?:it|its|they|them|their|theirs|this|that|these|those|such|same|"
    r"thereof|thereto|therein|above|earlier|previous|former|latter)\b",
    re.IGNORECASE,
)
_FOLLOWUP_STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "did", "do",
        "does", "for", "from", "had", "has", "have", "how", "in", "into", "is", "it",
        "its", "may", "of", "on", "or", "shall", "should", "that", "the", "their",
        "them", "these", "they", "this", "those", "to", "was", "were", "what", "when",
        "where", "which", "who", "why", "will", "with", "would", "about", "also",
    }
)
logger = logging.getLogger(__name__)


def _truncate_text(value: str, max_chars: int) -> str:
    normalized = " ".join(value.split())
    if len(normalized) <= max_chars:
        return normalized
    clipped = normalized[: max(0, max_chars - 3)].rstrip()
    return f"{clipped}..."


def _format_conversation_history(history: list[dict[str, str]]) -> str:
    """Build a bounded, plain-text summary of recent turns to avoid prompt bloat."""
    if not history:
        return ""

    rendered_turns: list[str] = []
    remaining_chars = _MAX_HISTORY_TOTAL_CHARS
    recent_turns = history[-_MAX_HISTORY_TURNS:]
    for turn in recent_turns:
        question = _truncate_text(str(turn.get("question", "")), _MAX_HISTORY_FIELD_CHARS)
        summary = _truncate_text(
            str(turn.get("directStatutorySummary") or turn.get("answer") or ""),
            _MAX_HISTORY_FIELD_CHARS,
        )
        parts: list[str] = []
        if question:
            parts.append(f"Q: {question}")
        if summary:
            parts.append(f"Prior summary: {summary}")
        if not parts:
            continue
        line = " | ".join(parts)
        if len(line) > remaining_chars:
            if not rendered_turns and remaining_chars > 20:
                rendered_turns.append(_truncate_text(line, remaining_chars))
            break
        rendered_turns.append(line)
        remaining_chars -= len(line) + 1

    return "\n".join(rendered_turns)


def build_contextual_retrieval_query(
    query: str, conversation_history: list[dict[str, str]]
) -> str:
    """Enrich short or referential follow-ups with bounded topic context from prior turns."""
    cleaned_query = " ".join(query.split())
    if not cleaned_query or not conversation_history:
        return cleaned_query

    content_tokens = [
        tok
        for tok in re.findall(r"[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*", cleaned_query.lower())
        if tok not in _FOLLOWUP_STOPWORDS and (len(tok) > 1 or tok.isdigit())
    ]
    is_follow_up = bool(_FOLLOWUP_REFERENCE_PATTERN.search(cleaned_query)) or (
        len(content_tokens) < 5
    )
    if not is_follow_up:
        return cleaned_query

    context_parts: list[str] = []
    for turn in reversed(conversation_history[-_MAX_HISTORY_TURNS:]):
        prior_q = _truncate_text(str(turn.get("question", "")), 140)
        if prior_q and prior_q.lower() != cleaned_query.lower():
            context_parts.append(prior_q)
            break
    if not context_parts:
        last_turn = conversation_history[-1]
        prior_summary = _truncate_text(
            str(last_turn.get("directStatutorySummary") or last_turn.get("answer") or ""),
            140,
        )
        if prior_summary:
            context_parts.append(prior_summary)

    if not context_parts:
        return cleaned_query

    combined = f"{cleaned_query} (context: {context_parts[0]})"
    return _truncate_text(combined, _MAX_RETRIEVAL_QUERY_CHARS)


def _evidence_metadata_payload(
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
        }
    )
    return payload


def _build_combined_selected_page_text(
    item: RetrievedPassage, selected: list[RetrievedPassage]
) -> str | None:
    """Combine selected chunks on the same document/page ordered by page position."""
    same_page = [
        candidate
        for candidate in selected
        if candidate.document_id == item.document_id
        and candidate.page_number == item.page_number
    ]
    if len(same_page) <= 1:
        return None

    def _page_offset(passage: RetrievedPassage) -> int:
        snippet = passage.content[:40].strip()
        pos = item.source_page_text.find(snippet) if snippet else -1
        return pos if pos >= 0 else 10**9

    ordered = sorted(same_page, key=_page_offset)
    return " ".join(chunk.content.strip() for chunk in ordered if chunk.content.strip())


def _diagnose_verification_failure(
    raw_response: str,
    *,
    evidence_by_index: dict[int, RetrievedPassage],
    selected: list[RetrievedPassage],
    default_error: str,
) -> str:
    """Build deterministic per-citation retry feedback when block attribution or quoting fails."""
    try:
        parsed = CopilotModelOutput.model_validate_json(_strip_json_fences(raw_response))
    except ValidationError:
        return (
            f"{default_error} Return strict JSON matching the schema with valid "
            f"evidenceIndex values 1..{len(selected)}."
        )

    if not parsed.citations and not parsed.abstention_triggered:
        return (
            "You returned citations=[] with abstentionTriggered=false. "
            f"Either provide at least one verbatim citation (evidenceIndex 1..{len(selected)}) "
            "or set abstentionTriggered=true with citations=[] if the evidence does not answer the question."
        )

    issues: list[str] = []
    for pos, citation in enumerate(parsed.citations, start=1):
        idx = citation.evidence_index
        quote = citation.verbatim_quote
        target = evidence_by_index.get(idx)
        if target is None:
            issues.append(
                f"Citation #{pos} used out-of-range evidenceIndex={idx}; choose 1..{len(selected)}."
            )
            continue

        in_target = find_verbatim_source_match(target.content, quote)
        if in_target is None:
            combined = _build_combined_selected_page_text(target, selected)
            if combined is not None:
                in_target = find_verbatim_source_match(combined, quote)
        if in_target is not None:
            continue

        actual_block_idx: int | None = None
        for other_idx, other_item in evidence_by_index.items():
            if other_idx == idx:
                continue
            if find_verbatim_source_match(other_item.content, quote) is not None:
                actual_block_idx = other_idx
                break
        if actual_block_idx is None:
            for other_idx, other_item in evidence_by_index.items():
                if other_idx == idx:
                    continue
                if (
                    extract_supporting_verbatim_span(
                        other_item.content, quote, claim_text=citation.role_in_answer
                    )
                    is not None
                ):
                    actual_block_idx = other_idx
                    break

        if actual_block_idx is not None:
            issues.append(
                f"Citation #{pos} used evidenceIndex={idx}, which does NOT contain that quote "
                f"(the passage is in Evidence Block {actual_block_idx}). Use evidenceIndex="
                f"{actual_block_idx} if citing that text, OR quote strictly from inside Evidence Block {idx}."
            )
        else:
            issues.append(
                f"Citation #{pos} (evidenceIndex={idx}) was not found verbatim in Evidence Block {idx}; "
                f"copy ONE short complete sentence (<= 220 chars) word-for-word from Evidence Block {idx}."
            )

    if issues:
        return " ".join(issues)
    return default_error


class _RecoverableVerificationError(ModelOutputError):
    """Verification miss without schema/integrity conflict; eligible for fallback abstention."""


def _find_cross_block_match(
    quote: str,
    *,
    cited_index: int,
    evidence_by_index: dict[int, RetrievedPassage],
) -> int | None:
    for other_idx, other_item in evidence_by_index.items():
        if other_idx == cited_index:
            continue
        if find_verbatim_source_match(other_item.content, quote) is not None:
            return other_idx
        if find_verbatim_source_match(other_item.source_page_text, quote) is not None:
            return other_idx
    return None


def _verify_copilot_model_output(
    raw_response: str,
    *,
    selected: list[RetrievedPassage],
    evidence_by_index: dict[int, RetrievedPassage],
    source_by_key: dict[tuple[str, str, int], list[RetrievedPassage]],
    allow_partial_on_benign_miss: bool = False,
) -> tuple[CopilotModelOutput, list[CopilotCitation]]:
    try:
        model_output = CopilotModelOutput.model_validate_json(
            _strip_json_fences(raw_response)
        )
    except ValidationError as exc:
        raise ModelOutputError(
            "Ollama returned invalid structured output."
        ) from exc

    if not model_output.abstention_triggered and (
        not model_output.direct_statutory_summary.strip()
        or not model_output.contextual_inference.strip()
    ):
        raise ModelOutputError("Copilot returned an empty answer field.")

    combined_page_cache: dict[tuple[str, int], str | None] = {}

    def _combined_text_for(item: RetrievedPassage) -> str | None:
        key = (item.document_id, item.page_number)
        if key not in combined_page_cache:
            combined_page_cache[key] = _build_combined_selected_page_text(
                item, selected
            )
        return combined_page_cache[key]

    derived_citations: list[CopilotCitation] = []
    benign_miss_count = 0
    has_hard_integrity_error = False

    for model_citation in model_output.citations:
        source_item = evidence_by_index.get(model_citation.evidence_index)
        if source_item is None:
            if model_output.abstention_triggered:
                continue
            raise ModelOutputError(
                "Copilot cited evidence outside the selected sources."
            )

        verbatim_quote = model_citation.verbatim_quote
        combined_text = _combined_text_for(source_item)
        extraction_base = combined_text or source_item.content

        in_selected = find_verbatim_source_match(source_item.content, verbatim_quote)
        if in_selected is None and combined_text is not None:
            in_selected = find_verbatim_source_match(combined_text, verbatim_quote)

        quote_candidates: list[str] | None = None
        if (
            in_selected is not None
            and find_verbatim_source_match(source_item.source_page_text, verbatim_quote)
            is not None
        ):
            quote_candidates = [verbatim_quote]
        else:
            extracted = extract_supporting_verbatim_span(
                extraction_base,
                verbatim_quote,
                claim_text=model_citation.role_in_answer,
            )
            if (
                extracted is not None
                and find_verbatim_source_match(source_item.source_page_text, extracted)
                is not None
            ):
                quote_candidates = [extracted]
            else:
                segments = extract_verified_segments(
                    extraction_base,
                    source_item.source_page_text,
                    verbatim_quote,
                )
                if segments:
                    quote_candidates = segments

        if quote_candidates is None:
            if model_output.abstention_triggered:
                continue
            cross_idx = _find_cross_block_match(
                verbatim_quote,
                cited_index=model_citation.evidence_index,
                evidence_by_index=evidence_by_index,
            )
            if cross_idx is not None or has_integrity_conflict(
                extraction_base, verbatim_quote
            ):
                has_hard_integrity_error = True
                raise ModelOutputError(
                    "Copilot returned a quotation not found in the selected source passage."
                )
            benign_miss_count += 1
            if not allow_partial_on_benign_miss:
                raise _RecoverableVerificationError(
                    "Copilot returned a quotation not found in the selected source passage."
                )
            continue

        for matched_quote in quote_candidates:
            derived_citations.append(
                CopilotCitation(
                    documentId=source_item.document_id,
                    documentTitle=source_item.document_title,
                    section=source_item.section_reference or "Unlabeled page",
                    page=source_item.page_number,
                    verbatimQuote=matched_quote,
                    roleInAnswer=model_citation.role_in_answer,
                )
            )

    verified_citations: list[CopilotCitation] = []
    for citation in derived_citations:
        candidates = source_by_key.get(
            (citation.document_id, citation.section, citation.page)
        )
        if not candidates:
            if model_output.abstention_triggered:
                continue
            raise ModelOutputError("Copilot cited evidence outside the selected sources.")
        verified_match = None
        for item in candidates:
            passage_match = find_verbatim_source_match(
                item.content, citation.verbatim_quote
            )
            if passage_match is None:
                combined_text = _combined_text_for(item)
                if combined_text is not None:
                    passage_match = find_verbatim_source_match(
                        combined_text, citation.verbatim_quote
                    )
            source_match = find_verbatim_source_match(
                item.source_page_text, citation.verbatim_quote
            )
            if passage_match is not None and source_match is not None:
                verified_match = (item, source_match)
                break
        if verified_match is None:
            if model_output.abstention_triggered:
                continue
            has_hard_integrity_error = True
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
        if not has_hard_integrity_error and (
            benign_miss_count > 0 or not model_output.citations
        ):
            raise _RecoverableVerificationError(
                "Copilot returned an answer without verified citations."
            )
        raise ModelOutputError("Copilot returned an answer without verified citations.")

    if benign_miss_count > 0 and verified_citations and allow_partial_on_benign_miss:
        note = model_output.verification_notice.strip()
        partial_note = (
            "Partial citation verification: unverified secondary citation was omitted."
        )
        updated_notice = f"{note} {partial_note}".strip() if note else partial_note
        model_output = model_output.model_copy(
            update={"verification_notice": updated_notice}
        )

    return model_output, verified_citations


async def answer_copilot(
    request: CopilotRequest, db: Session, service: OllamaLLMService
) -> CopilotResponse:
    total_start = time.perf_counter()
    profile = get_domain_profile(request.domain)
    assumed_date = date.fromisoformat(request.assumed_date)
    retrieval_as_of_date = (
        assumed_date if profile.apply_temporal_filtering else None
    )
    retrieval_query = build_contextual_retrieval_query(
        request.query, request.conversation_history
    )
    retrieval_start = time.perf_counter()
    selected = await run_in_threadpool(
        search_hybrid,
        db,
        retrieval_query,
        as_of_date=retrieval_as_of_date,
        document_ids=request.document_ids,
        domain=profile.name,
    )
    await run_in_threadpool(release_read_session, db)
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

    evidence_metadata = [
        _evidence_metadata_payload(
            item,
            idx,
            include_legal_metadata=profile.include_legal_metadata_in_prompt,
        )
        for idx, item in enumerate(selected, start=1)
    ]
    evidence_by_index = {
        idx: item for idx, item in enumerate(selected, start=1)
    }
    source_by_key: dict[tuple[str, str, int], list[RetrievedPassage]] = {}
    for item in selected:
        key = (
            item.document_id,
            item.section_reference or "Unlabeled page",
            item.page_number,
        )
        source_by_key.setdefault(key, []).append(item)

    evidence_blocks = "\n\n".join(
        f"--- EVIDENCE BLOCK {meta['evidenceIndex']} (page {meta['page']}, section {meta['section']}) ---\n"
        f"METADATA: {json.dumps(meta, ensure_ascii=False)}\n"
        f"TEXT:\n{item.content}\n"
        f"--- END EVIDENCE BLOCK {meta['evidenceIndex']} ---"
        for meta, item in zip(evidence_metadata, selected, strict=True)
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
    history_block = _format_conversation_history(request.conversation_history)
    prompt_sections = [date_header]
    if history_block:
        prompt_sections.append(
            "PRIOR CONVERSATION CONTEXT (background topic only; NEVER copy quotes or "
            "numbers from here — cite ONLY text inside the SELECTED EVIDENCE blocks below):\n"
            f"{history_block}"
        )
    prompt_sections.extend(
        [
            f"USER QUESTION:\n{request.query}",
            f"{evidence_header}\n{evidence_blocks}",
            (
                f"TASK: Answer USER QUESTION using ONLY evidence blocks 1 to {len(selected)}. "
                "Never mix quotes across blocks: for each citation, verify evidenceIndex equals "
                "the exact EVIDENCE BLOCK number containing that quote, and keep verbatimQuote "
                "short (<= 220 chars, ONE complete sentence copied character-for-character, no '...')."
            ),
        ]
    )
    prompt = "\n\n".join(prompt_sections)
    output_schema = CopilotModelOutput.model_json_schema(by_alias=True)

    generation_start = time.perf_counter()
    generation = await service.generate(
        prompt=prompt,
        system_instruction=profile.system_prompt,
        output_format=output_schema,
    )
    generation_ms = (time.perf_counter() - generation_start) * 1000.0
    verification_start = time.perf_counter()
    try:
        model_output, verified_citations = await run_in_threadpool(
            _verify_copilot_model_output,
            generation.response,
            selected=selected,
            evidence_by_index=evidence_by_index,
            source_by_key=source_by_key,
        )
    except ModelOutputError as first_error:
        logger.warning(
            "copilot_attempt_failed domain=%s reason=%s; retrying once with validation feedback",
            profile.name,
            first_error,
        )
        specific_feedback = await run_in_threadpool(
            _diagnose_verification_failure,
            generation.response,
            evidence_by_index=evidence_by_index,
            selected=selected,
            default_error=str(first_error),
        )
        retry_prompt = (
            f"{prompt}\n\n"
            f"VALIDATION CORRECTION REQUIRED:\n"
            f"{specific_feedback}\n"
            f"Retry using ONLY evidenceIndex values 1..{len(selected)}. Copy ONE short complete "
            "sentence (<= 220 chars, no ellipses) verbatim from that exact EVIDENCE BLOCK's TEXT, "
            "preserving all numbers and negations, or set abstentionTriggered=true with citations=[] if unsupported."
        )
        retry_generation_start = time.perf_counter()
        generation = await service.generate(
            prompt=retry_prompt,
            system_instruction=profile.system_prompt,
            output_format=output_schema,
        )
        generation_ms += (time.perf_counter() - retry_generation_start) * 1000.0
        verification_start = time.perf_counter()
        try:
            model_output, verified_citations = await run_in_threadpool(
                _verify_copilot_model_output,
                generation.response,
                selected=selected,
                evidence_by_index=evidence_by_index,
                source_by_key=source_by_key,
                allow_partial_on_benign_miss=True,
            )
        except _RecoverableVerificationError as retry_exc:
            logger.warning(
                "copilot_verification_fallback domain=%s reason=%s; returning grounded abstention",
                profile.name,
                retry_exc,
            )
            verification_ms = (time.perf_counter() - verification_start) * 1000.0
            total_ms = (time.perf_counter() - total_start) * 1000.0
            logger.info(
                "copilot_stage_timing domain=%s abstain=True retrieval_ms=%.1f "
                "generation_ms=%.1f verification_ms=%.1f total_ms=%.1f citations=0",
                profile.name,
                retrieval_ms,
                generation_ms,
                verification_ms,
                total_ms,
            )
            return CopilotResponse(
                assumedDateUsed=request.assumed_date,
                abstentionTriggered=True,
                directStatutorySummary=(
                    "Retrieved passages did not yield a verbatim-verified citation for this query."
                ),
                contextualInference=(
                    "The assistant abstained rather than returning unverified text because "
                    "no quoted passage passed strict source verification."
                ),
                citations=[],
                verificationNotice=(
                    "Verification fallback triggered: passages were retrieved, but the "
                    "response could not be matched verbatim against the source pages."
                ),
            )

    if model_output.abstention_triggered:
        direct_summary = (
            model_output.direct_statutory_summary.strip()
            or profile.empty_retrieval_summary
        )
        contextual_inference = (
            model_output.contextual_inference.strip()
            or profile.empty_retrieval_inference
        )
        model_output = model_output.model_copy(
            update={
                "direct_statutory_summary": direct_summary,
                "contextual_inference": contextual_inference,
            }
        )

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
