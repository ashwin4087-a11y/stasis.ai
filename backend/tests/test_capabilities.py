from datetime import date
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

from app.api.v1.routes.copilot import get_ollama_service
from app.core.config import settings
from app.core.database import get_db
from app.main import app
from app.schemas.capabilities import (
    AgentComparisonSummary,
    AgentReportingSummary,
    AgentStageSummary,
    AgentWorkflowModelOutput,
    ClaimModelOutput,
    CopilotModelCitation,
    CopilotModelOutput,
    PolicyAuditResponse,
    PolicyAuditResult,
    TimeConstraint,
)
from app.core.errors import ModelOutputError
from app.services.llm_service import (
    LLMGeneration,
    OllamaProviderError,
    OllamaTimeoutError,
    OllamaUnavailableError,
)
from app.services.retrieval import RetrievedPassage

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def _claim_output(quote: str) -> ClaimModelOutput:
    return ClaimModelOutput(
        subject="employer",
        action="constitute",
        object="a Safety Committee",
        modality="mandatory",
        timeConstraint=TimeConstraint(value=60, unit="days", trigger="notification"),
        conditions=[],
        exceptions=["mines regulated under the Mines Act"],
        numericalValues=[],
        applicableEntities=["employer"],
        verbatimQuote=quote,
    )


def test_claim_extraction_verifies_quote_against_source(monkeypatch) -> None:
    from app.services import claim_extraction

    source = (
        "Every employer shall constitute a Safety Committee within 60 days "
        "of notification."
    )
    monkeypatch.setattr(
        claim_extraction, "generate_json", lambda **_: _claim_output("within 60 days")
    )

    response = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Sample Act",
            "section": "Section 1",
            "page": 1,
            "rawText": source,
            "jurisdiction": "Central",
        },
    )

    assert response.status_code == 200
    assert response.json()["verbatimVerified"] is True
    assert response.json()["verbatimQuote"] == "within 60 days"


def test_claim_extraction_rejects_unverified_quote(monkeypatch) -> None:
    from app.services import claim_extraction

    monkeypatch.setattr(
        claim_extraction,
        "generate_json",
        lambda **_: _claim_output("a long quotation that is absent from the source"),
    )

    response = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Sample Act",
            "section": "Section 1",
            "page": 1,
            "rawText": "The original source text.",
            "jurisdiction": "Central",
        },
    )

    assert response.status_code == 502


def test_claim_extraction_rejects_malformed_input() -> None:
    response = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Sample Act",
            "section": "Section 1",
            "page": 0,
            "rawText": "Source text.",
            "jurisdiction": "Central",
        },
    )

    assert response.status_code == 422


def test_missing_ollama_configuration_is_reported(monkeypatch) -> None:
    monkeypatch.setattr(settings, "OLLAMA_BASE_URL", "")
    monkeypatch.setattr(settings, "OLLAMA_MODEL", "")

    response = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Sample Act",
            "section": "Section 1",
            "page": 1,
            "rawText": "Source text.",
            "jurisdiction": "Central",
        },
    )

    assert response.status_code == 503
    assert "OLLAMA_BASE_URL" not in response.json()["detail"]
    assert "configuration is missing" in response.json()["detail"].lower()


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (OllamaUnavailableError("down"), 503),
        (OllamaTimeoutError("timed out"), 504),
        (OllamaProviderError("500"), 502),
        (ModelOutputError("bad json"), 502),
    ],
)
def test_migrated_capabilities_map_ollama_errors(
    monkeypatch, error: Exception, expected_status: int
) -> None:
    from app.services import (
        agent_workflow,
        claim_extraction,
        legal_reasoning,
        policy_audit,
    )

    def _raise(**_kwargs):
        raise error

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        agent_workflow,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    for mod in (claim_extraction, policy_audit, legal_reasoning, agent_workflow):
        monkeypatch.setattr(mod, "generate_json", _raise)

    claims_resp = client.post(
        "/api/v1/claims/extract",
        json={
            "documentTitle": "Sample Act",
            "section": "Section 1",
            "page": 1,
            "rawText": "Source text.",
            "jurisdiction": "Central",
        },
    )
    audit_resp = client.post(
        "/api/v1/policy-audit/",
        json={
            "policyText": "Company policy text.",
            "obligations": [{"obligationId": "OB-1", "title": "Safety Committee"}],
        },
    )
    compare_resp = client.post(
        "/api/v1/findings/compare",
        json={
            "asOfDate": "2025-01-01",
            "provisionA": {
                "documentId": "A",
                "documentTitle": "Act A",
                "section": "Sec 1",
                "page": 1,
                "text": "Text A",
            },
            "provisionB": {
                "documentId": "B",
                "documentTitle": "Act B",
                "section": "Sec 2",
                "page": 1,
                "text": "Text B",
            },
        },
    )
    workflow_resp = client.post(
        "/api/v1/agent-workflow/",
        json={"researchObjective": "Safety Committee obligations"},
    )

    assert claims_resp.status_code == expected_status
    assert audit_resp.status_code == expected_status
    assert compare_resp.status_code == expected_status
    assert workflow_resp.status_code == expected_status


def test_copilot_sends_only_selected_evidence_and_verifies_citations(monkeypatch) -> None:
    from app.services import copilot

    observed_prompt = ""
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content=(
                    "Every employer shall constitute a Safety Committee within "
                    "60 days of notification."
                ),
                source_page_text=(
                    "Every employer shall constitute a Safety Committee within "
                    "60 days of notification."
                ),
                relevance_score=0.9,
                publication_date=date(2020, 1, 1),
                commencement_date=date(2020, 2, 1),
                effective_from=date(2020, 2, 1),
                effective_until=None,
            ),
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="This is another chunk on the same page.",
                source_page_text=(
                    "Every employer shall constitute a Safety Committee within "
                    "60 days of notification. This is another chunk on the same page."
                ),
                relevance_score=0.8,
                publication_date=date(2020, 1, 1),
                commencement_date=date(2020, 2, 1),
                effective_from=date(2020, 2, 1),
                effective_until=None,
            ),
        ],
    )

    generated_response = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary="A Safety Committee is required [DOC-A, Section 1, p. 1].",
        contextualInference="The stated period begins at notification.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote="within 60 days of notification",
                roleInAnswer="States the time limit.",
            )
        ],
        verificationNotice="Review the source; not legal advice.",
    )

    def fake_generate(prompt, *, system_instruction, output_format):
        nonlocal observed_prompt
        observed_prompt = prompt
        assert system_instruction == copilot.COPILOT_SYSTEM_PROMPT
        assert output_format == CopilotModelOutput.model_json_schema(by_alias=True)
        return LLMGeneration(
            model="qwen2.5:3b",
            response=generated_response.model_dump_json(by_alias=True),
        )

    service = Mock()
    service.generate = AsyncMock(side_effect=fake_generate)
    app.dependency_overrides[get_ollama_service] = lambda: service
    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "Safety Committee within days",
            "assumedDate": "2025-09-15",
        },
    )

    assert response.status_code == 200
    assert "Unrelated document" not in observed_prompt
    assert '"evidenceIndex": 1' in observed_prompt
    citation = response.json()["citations"][0]
    assert citation["documentId"] == "DOC-A"
    assert citation["documentTitle"] == "Sample Act"
    assert citation["section"] == "Section 1"
    assert citation["page"] == 1
    assert citation["verbatimQuote"] == "within 60 days of notification"
    assert "evidenceIndex" not in citation
    service.generate.assert_awaited_once()


def test_copilot_abstains_without_retrieved_evidence(monkeypatch) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_args, **_kwargs: [])
    service = Mock()
    service.generate = AsyncMock(
        side_effect=AssertionError("Ollama must not run when retrieval returns no evidence.")
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What does this document require?"},
    )

    assert response.status_code == 200
    assert response.json()["abstentionTriggered"] is True
    assert response.json()["citations"] == []
    service.generate.assert_not_awaited()


@pytest.mark.parametrize("model_output", ["not JSON", '{"unexpected":"response"}'])
def test_copilot_rejects_malformed_ollama_output(
    monkeypatch, model_output: str
) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(model="qwen2.5:3b", response=model_output)
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What does this document require?"},
    )

    assert response.status_code == 502
    assert response.json() == {
        "detail": "The model returned output that failed validation."
    }


@pytest.mark.parametrize(
    ("direct_summary", "contextual_inference"),
    [("", "Valid inference."), ("   ", "Valid inference."), ("Valid summary.", " ")],
)
def test_copilot_rejects_empty_answer_fields_when_not_abstaining(
    monkeypatch, direct_summary: str, contextual_inference: str
) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    bad_output = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary=direct_summary,
        contextualInference=contextual_inference,
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote="constitute a Safety Committee",
                roleInAnswer="Core duty.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=bad_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What does this document require?"},
    )

    assert response.status_code == 502


def test_copilot_supplies_fallback_for_empty_verification_notice(monkeypatch) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    output = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary="Every employer must constitute a Safety Committee.",
        contextualInference="No commencement limits are specified in this excerpt.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote="constitute a Safety Committee",
                roleInAnswer="Core duty.",
            )
        ],
        verificationNotice="   ",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What does this document require?"},
    )

    assert response.status_code == 200
    assert response.json()["verificationNotice"].strip() != ""


@pytest.mark.parametrize(
    ("evidence_index", "quote"),
    [
        (99, "constitute a Safety Committee"),
        (1, "text only present on page two"),
    ],
)
def test_copilot_rejects_invalid_evidence_index_or_cross_passage_quote(
    monkeypatch, evidence_index: int, quote: str
) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            ),
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=2,
                section_reference="Section 2",
                content="This is text only present on page two.",
                source_page_text="This is text only present on page two.",
                relevance_score=0.8,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            ),
        ],
    )
    bad_output = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary="Summary.",
        contextualInference="Inference.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=evidence_index,
                verbatimQuote=quote,
                roleInAnswer="Supports claim.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=bad_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What does this document require?"},
    )

    assert response.status_code == 502


def test_copilot_allows_model_triggered_abstention_with_empty_citations(
    monkeypatch,
) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    abstention_output = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=True,
        directStatutorySummary="Insufficient evidence in the selected passages.",
        contextualInference="The passages do not specify penalties.",
        citations=[],
        verificationNotice="Abstained due to insufficient evidence.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=abstention_output.model_dump_json(by_alias=True),
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What is the penalty?"},
    )

    assert response.status_code == 200
    assert response.json()["abstentionTriggered"] is True
    assert response.json()["citations"] == []


def test_policy_audit_rejects_unknown_obligation_ids(monkeypatch) -> None:
    from app.services import policy_audit

    monkeypatch.setattr(
        policy_audit,
        "generate_json",
        lambda **_: PolicyAuditResponse(
            results=[
                PolicyAuditResult(
                    obligationId="not-requested",
                    status="Not Found in Provided Policy",
                    policyExcerpt="",
                    gapExplanation="Not found.",
                )
            ]
        ),
    )
    response = client.post(
        "/api/v1/policy-audit/",
        json={
            "policyText": "No relevant clause.",
            "obligations": [
                {
                    "obligationId": "OB-1",
                    "title": "Submit annual return",
                    "sourceSection": "Rule 1",
                    "verbatimText": "shall submit",
                }
            ],
        },
    )

    assert response.status_code == 502


def test_policy_audit_rejects_missing_obligation_result(monkeypatch) -> None:
    from app.services import policy_audit

    monkeypatch.setattr(
        policy_audit,
        "generate_json",
        lambda **_: PolicyAuditResponse(results=[]),
    )
    response = client.post(
        "/api/v1/policy-audit/",
        json={
            "policyText": "No relevant clause.",
            "obligations": [
                {
                    "obligationId": "OB-1",
                    "title": "Submit annual return",
                    "sourceSection": "Rule 1",
                    "verbatimText": "shall submit",
                }
            ],
        },
    )

    assert response.status_code == 502


def test_agent_workflow_is_reported_as_single_model_call(monkeypatch) -> None:
    from app.services import agent_workflow

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        agent_workflow,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content="Every employer shall constitute a Safety Committee.",
                source_page_text="Every employer shall constitute a Safety Committee.",
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    monkeypatch.setattr(
        agent_workflow,
        "generate_json",
        lambda **_: AgentWorkflowModelOutput(
            extractionAgent=AgentStageSummary(
                toolCalled="invented tool",
                structuredClaimsCount=1,
                keyParametersExtracted=["deadline"],
            ),
            comparisonAgent=AgentComparisonSummary(
                toolCalled="invented tool",
                semanticClassification="Neutral",
                legalRelationship="None established",
                applicabilityCheck="Needs review.",
                proposedFindingLabel="Insufficient evidence",
            ),
            reportingAgent=AgentReportingSummary(
                toolCalled="invented tool",
                executiveSummary="Draft summary.",
                recommendedHumanAction="Review sources.",
            ),
        ),
    )
    response = client.post(
        "/api/v1/agent-workflow/",
        json={
            "researchObjective": "Safety Committee requirements",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["executionMode"] == "single_model_call"
    assert payload["verificationAgent"]["verbatimCheckPassed"] is False
    assert "Not executed" in payload["comparisonAgent"]["toolCalled"]


def test_copilot_deterministically_grounds_minor_quote_formatting_from_source(
    monkeypatch,
) -> None:
    from app.services import copilot

    passage_text = (
        "6.1 Machine Translation On the WMT 2014 English-to-German translation task, "
        "the big transformer model (Transformer (big) in Table 2) outperforms the best "
        "previously reported models (including ensembles) by more than 2.0 BLEU, "
        "establishing a new state-of-the-art BLEU score of 28.4. The configuration of "
        "this model is listed below."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-PAPER",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=8,
                section_reference="Unlabeled page",
                content=passage_text,
                source_page_text=passage_text,
                relevance_score=0.8,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    model_output = CopilotModelOutput(
        assumedDateUsed="2026-12-03",
        abstentionTriggered=False,
        directStatutorySummary="The big model achieved a BLEU score of 28.4.",
        contextualInference="It outperformed prior models on WMT 2014 EN-DE.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=(
                    "The big transformer model (Transformer (big) in Table 2) "
                    "outperforms the best previously reported models (including ensembles) "
                    "by more than 2.0 BLEU, establishing a new state-of-the-art BLEU score "
                    "of 28.4. The configuration of"
                ),
                roleInAnswer="States the 28.4 BLEU result.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=model_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What were the EN-DE results?"},
    )

    assert response.status_code == 200
    quote = response.json()["citations"][0]["verbatimQuote"]
    assert quote.startswith("the big transformer model")
    assert quote.endswith("BLEU score of 28.4.")
    assert quote in passage_text


@pytest.mark.parametrize(
    "bad_quote",
    [
        "Every employer shall constitute a Safety Committee within 45 days of notification.",
        "Every employer shall not constitute a Safety Committee within 60 days of notification.",
        "Employers must pay a fine of 50000 rupees for non-compliance.",
    ],
)
def test_copilot_rejects_altered_numbers_negations_or_fabricated_claims(
    monkeypatch, bad_quote: str
) -> None:
    from app.services import copilot

    source_text = (
        "Every employer shall constitute a Safety Committee within 60 days "
        "of notification."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    bad_output = CopilotModelOutput(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary="Summary.",
        contextualInference="Inference.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=bad_quote,
                roleInAnswer="Supports claim.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=bad_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "What is required?"},
    )

    assert response.status_code == 502


def test_domain_profile_registry_supports_legal_default_and_academic() -> None:
    from app.core.domains import DOMAIN_PROFILES, get_domain_profile
    from app.core.prompts import (
        ACADEMIC_COPILOT_SYSTEM_PROMPT,
        COPILOT_SYSTEM_PROMPT,
    )

    assert set(DOMAIN_PROFILES) == {"legal", "academic"}

    default_profile = get_domain_profile()
    legal_profile = get_domain_profile("legal")
    academic_profile = get_domain_profile("academic")

    assert default_profile is legal_profile
    assert legal_profile.system_prompt == COPILOT_SYSTEM_PROMPT
    assert legal_profile.apply_temporal_filtering is True
    assert legal_profile.include_legal_metadata_in_prompt is True

    assert academic_profile.system_prompt == ACADEMIC_COPILOT_SYSTEM_PROMPT
    assert academic_profile.apply_temporal_filtering is False
    assert academic_profile.include_legal_metadata_in_prompt is False

    with pytest.raises(ValueError, match="Unsupported domain"):
        get_domain_profile("medical")


def test_copilot_request_defaults_and_document_ids_validation() -> None:
    from app.schemas.capabilities import CopilotRequest

    default_req = CopilotRequest(query="What is an offer?")
    assert default_req.domain == "legal"
    assert default_req.document_ids is None

    academic_req = CopilotRequest(
        query="What is scaled dot-product attention?",
        domain="academic",
        documentIds=["DOC-1", " DOC-2 ", "DOC-1"],
    )
    assert academic_req.domain == "academic"
    assert academic_req.document_ids == ["DOC-1", "DOC-2"]

    snake_req = CopilotRequest(
        query="What is scaled dot-product attention?",
        domain="academic",
        document_ids=["DOC-3"],
    )
    assert snake_req.document_ids == ["DOC-3"]

    response_blank = client.post(
        "/api/v1/copilot/",
        json={"query": "Valid query?", "documentIds": ["DOC-1", "   "]},
    )
    assert response_blank.status_code == 422

    response_invalid_domain = client.post(
        "/api/v1/copilot/",
        json={"query": "Valid query?", "domain": "medical"},
    )
    assert response_invalid_domain.status_code == 422


def test_copilot_academic_workflow_skips_temporal_filtering_and_forwards_document_ids(
    monkeypatch,
) -> None:
    from app.core.prompts import ACADEMIC_COPILOT_SYSTEM_PROMPT
    from app.services import copilot

    retrieval_calls: list[dict[str, object]] = []
    observed_prompt = ""
    observed_system = ""
    source_text = (
        "Scaled Dot-Product Attention computes the dot products of the query with "
        "all keys and divides each by sqrt(dk)."
    )

    def fake_search_hybrid(db, query, **kwargs):
        retrieval_calls.append({"query": query, **kwargs})
        return [
            RetrievedPassage(
                document_id="PAPER-1",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=4,
                section_reference="3.2.1 Scaled Dot-Product Attention",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.95,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ]

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", fake_search_hybrid)

    generated = CopilotModelOutput(
        assumedDateUsed="2026-12-03",
        abstentionTriggered=False,
        directStatutorySummary=(
            "Scaled Dot-Product Attention divides query-key dot products by sqrt(dk)."
        ),
        contextualInference=(
            "Scaling moderates dot-product magnitude before softmax normalization."
        ),
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote="computes the dot products of the query with all keys",
                roleInAnswer="States the dot-product calculation directly from the paper.",
            )
        ],
        verificationNotice="Citations verified directly from the selected paper excerpt.",
    )

    def fake_generate(prompt, *, system_instruction, output_format):
        nonlocal observed_prompt, observed_system
        observed_prompt = prompt
        observed_system = system_instruction
        assert output_format == CopilotModelOutput.model_json_schema(by_alias=True)
        return LLMGeneration(
            model="qwen2.5:3b",
            response=generated.model_dump_json(by_alias=True),
        )

    service = Mock()
    service.generate = AsyncMock(side_effect=fake_generate)
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "How does scaled dot-product attention work?",
            "assumedDate": "2026-12-03",
            "domain": "academic",
            "documentIds": ["PAPER-1"],
        },
    )

    assert response.status_code == 200
    assert retrieval_calls == [
        {
            "query": "How does scaled dot-product attention work?",
            "as_of_date": None,
            "document_ids": ["PAPER-1"],
            "domain": "academic",
        }
    ]
    assert observed_system == ACADEMIC_COPILOT_SYSTEM_PROMPT
    assert '"jurisdiction"' not in observed_prompt
    assert '"commencementDate"' not in observed_prompt
    assert '"effectiveFrom"' not in observed_prompt

    payload = response.json()
    assert set(payload.keys()) == {
        "assumedDateUsed",
        "abstentionTriggered",
        "directStatutorySummary",
        "contextualInference",
        "citations",
        "verificationNotice",
    }
    assert payload["abstentionTriggered"] is False
    assert payload["citations"][0] == {
        "documentId": "PAPER-1",
        "documentTitle": "attention-is-all-you-need",
        "section": "3.2.1 Scaled Dot-Product Attention",
        "page": 4,
        "verbatimQuote": "computes the dot products of the query with all keys",
        "roleInAnswer": "States the dot-product calculation directly from the paper.",
    }


def test_copilot_legal_default_preserves_temporal_filtering_and_forwards_document_ids(
    monkeypatch,
) -> None:
    from app.services import copilot

    retrieval_calls: list[dict[str, object]] = []

    def fake_search_hybrid(db, query, **kwargs):
        retrieval_calls.append({"query": query, **kwargs})
        return []

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", fake_search_hybrid)
    service = Mock()
    service.generate = AsyncMock()
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What notice period applies?",
            "assumedDate": "2025-09-15",
            "documentIds": ["LEGAL-DOC-1"],
        },
    )

    assert response.status_code == 200
    assert retrieval_calls == [
        {
            "query": "What notice period applies?",
            "as_of_date": date(2025, 9, 15),
            "document_ids": ["LEGAL-DOC-1"],
            "domain": "legal",
        }
    ]
    assert response.json()["abstentionTriggered"] is True
    assert "legal documents" in response.json()["directStatutorySummary"]
    service.generate.assert_not_awaited()


def test_copilot_academic_empty_retrieval_uses_academic_abstention_notice(
    monkeypatch,
) -> None:
    from app.services import copilot

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_args, **_kwargs: [])
    service = Mock()
    service.generate = AsyncMock()
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What does the paper say about unrelated forms?",
            "domain": "academic",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["abstentionTriggered"] is True
    assert payload["citations"] == []
    assert "academic documents" in payload["directStatutorySummary"]
    assert "legal advice" not in payload["verificationNotice"].lower()
    service.generate.assert_not_awaited()


def test_copilot_rejects_spliced_table_metrics_with_altered_numbers(monkeypatch) -> None:
    from app.services import copilot

    source_text = (
        "Transformer (big) 28.4 41.8 2.3 · 1019\n"
        "On the WMT 2014 English-to-German translation task, the big transformer model "
        "(Transformer (big) in Table 2) outperforms the best previously reported models "
        "(including ensembles) by more than 2.0 BLEU, establishing a new state-of-the-art "
        "BLEU score of 28.4."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="PAPER-1",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=8,
                section_reference="6.1 Machine Translation",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.95,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    bad_output = CopilotModelOutput(
        assumedDateUsed="2026-12-03",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer big model scored 28.4 BLEU.",
        contextualInference="It outperformed prior ensembles on EN-DE.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=(
                    "Transformer (big) 28.4 41.8 2.3 · 1019 1.2 · 1021 "
                    "outperforms the best previously reported models by more than 2.0 BLEU."
                ),
                roleInAnswer="Reports EN-DE BLEU performance.",
            )
        ],
        verificationNotice="Citations verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=bad_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What were the results of the English-to-German translation experiments?",
            "domain": "academic",
        },
    )

    assert response.status_code == 502


def test_copilot_rejects_repeated_table_loop_quotations(monkeypatch) -> None:
    from app.services import copilot

    source_text = (
        "ConvS2S Ensemble [9] 26.36 41.29 7.7 · 1019 1.2 · 1021\n"
        "Transformer (big) 28.4 41.8 2.3 · 1019\n"
        "On the WMT 2014 English-to-German translation task, the big transformer model "
        "establishes a new state-of-the-art BLEU score of 28.4."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="PAPER-1",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=8,
                section_reference="6.1 Machine Translation",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.95,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    repeated = (
        "Transformer (big) 28.4 41.8 2.3 · 1019 1.2 · 1021 " * 5
    ).strip()[:300]
    bad_output = CopilotModelOutput(
        assumedDateUsed="2026-12-04",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer big model achieved 28.4 BLEU.",
        contextualInference="It outperformed prior ensembles.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=repeated,
                roleInAnswer="Reports Table 2 BLEU score.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=bad_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What were the results of the English-to-German translation experiments?",
            "domain": "academic",
        },
    )

    assert response.status_code == 502


def test_extract_supporting_verbatim_span_bounds_oversized_table_blocks() -> None:
    from app.services.source_verification import extract_supporting_verbatim_span

    oversized_table_block = (
        "Model BLEU Training Cost EN-DE EN-FR ByteNet 23.75 Deep-Att 39.2 GNMT 24.6 "
        "ConvS2S 25.16 MoE 26.03 Deep-Att Ensemble 40.4 GNMT Ensemble 26.30 ConvS2S "
        "Ensemble 26.36 41.29 1.2 1021 Transformer base 27.3 38.1 Transformer big "
        "28.4 41.8 2.3 1019 Residual Dropout We apply dropout to each sub-layer "
        "output before normalization and add dropout to the embedding sums across "
        "encoder and decoder stacks with base rate parameters and extra table notes "
        "extending well beyond four hundred fifty characters total."
    )
    assert len(oversized_table_block) > 450

    candidate = (
        "Transformer big 28.4 41.8 2.3 1019 1.2 1021 Residual Dropout applies "
        "dropout to each sub-layer output."
    )
    assert extract_supporting_verbatim_span(oversized_table_block, candidate) is None

    # A concise prose sentence within 450 chars still grounds cleanly.
    prose_source = (
        f"{oversized_table_block} On the WMT 2014 English-to-German translation task, "
        "the big transformer model outperforms prior ensembles with 28.4 BLEU."
    )
    prose_candidate = (
        "on the WMT 2014 English-to-German translation task, the big transformer model "
        "outperforms prior ensembles with 28.4 BLEU."
    )
    extracted = extract_supporting_verbatim_span(prose_source, prose_candidate)
    assert extracted is not None
    assert len(extracted) <= 450
    assert "28.4 BLEU" in extracted


def test_copilot_bounds_conversation_history_and_orders_question_before_evidence(
    monkeypatch,
) -> None:
    from app.services import copilot

    observed_prompts: list[str] = []
    source_text = (
        "The big transformer model outperforms prior ensembles with a BLEU score of 28.4."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-PAPER",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=8,
                section_reference="6.1 Machine Translation",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )

    valid_output = CopilotModelOutput(
        assumedDateUsed="2026-12-04",
        abstentionTriggered=False,
        directStatutorySummary="The big transformer achieved 28.4 BLEU.",
        contextualInference="It outperformed prior reported ensembles.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=source_text,
                roleInAnswer="Reports the 28.4 BLEU score.",
            )
        ],
        verificationNotice="Verified.",
    )

    def fake_generate(prompt, *, system_instruction, output_format):
        observed_prompts.append(prompt)
        return LLMGeneration(
            model="qwen2.5:3b", response=valid_output.model_dump_json(by_alias=True)
        )

    service = Mock()
    service.generate = AsyncMock(side_effect=fake_generate)
    app.dependency_overrides[get_ollama_service] = lambda: service

    history = [
        {
            "question": f"OLD_TURN_MARKER_{idx}",
            "directStatutorySummary": "Older answer " + ("filler " * 60),
        }
        for idx in range(1, 5)
    ] + [
        {
            "question": "LATEST_TURN_5",
            "directStatutorySummary": "Recent answer five " + ("detail " * 60),
        },
        {
            "question": "LATEST_TURN_6",
            "directStatutorySummary": "Recent answer six.",
        },
    ]

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What BLEU score did the big model achieve?",
            "domain": "academic",
            "conversationHistory": history,
        },
    )
    assert response.status_code == 200
    assert len(observed_prompts) == 1
    prompt_with_history = observed_prompts[0]
    assert "OLD_TURN_MARKER_1" not in prompt_with_history
    assert "OLD_TURN_MARKER_4" not in prompt_with_history
    assert "LATEST_TURN_5" in prompt_with_history
    assert "LATEST_TURN_6" in prompt_with_history
    assert prompt_with_history.index("PRIOR CONVERSATION CONTEXT") < prompt_with_history.index(
        "USER QUESTION:"
    )
    assert prompt_with_history.index("USER QUESTION:") < prompt_with_history.index(
        "SELECTED PAPER EVIDENCE"
    )

    # Empty history must omit the conversation context block entirely.
    observed_prompts.clear()
    empty_response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What BLEU score did the big model achieve?",
            "domain": "academic",
            "conversationHistory": [],
        },
    )
    assert empty_response.status_code == 200
    assert "PRIOR CONVERSATION CONTEXT" not in observed_prompts[0]


def test_copilot_retries_once_after_validation_error_and_recovers(
    monkeypatch,
) -> None:
    from app.services import copilot

    observed_prompts: list[str] = []
    passage_one = "Table 2 reports BLEU score 28.4 on WMT 2014 English-to-German."
    passage_two = "References and appendix citations appear on page ten."
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-PAPER",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=8,
                section_reference="6.1",
                content=passage_one,
                source_page_text=passage_one,
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            ),
            RetrievedPassage(
                document_id="DOC-PAPER",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=10,
                section_reference="References",
                content=passage_two,
                source_page_text=passage_two,
                relevance_score=0.7,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            ),
        ],
    )

    bad_first_attempt = CopilotModelOutput(
        assumedDateUsed="2026-12-04",
        abstentionTriggered=False,
        directStatutorySummary="The BLEU score is 28.4.",
        contextualInference="Reported in Table 2.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=2,
                verbatimQuote=passage_one,
                roleInAnswer="Wrong evidenceIndex on first attempt.",
            )
        ],
        verificationNotice="Verified.",
    )
    fixed_second_attempt = CopilotModelOutput(
        assumedDateUsed="2026-12-04",
        abstentionTriggered=False,
        directStatutorySummary="The BLEU score is 28.4.",
        contextualInference="Reported in Table 2.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=passage_one,
                roleInAnswer="Correct evidenceIndex on retry.",
            )
        ],
        verificationNotice="Verified.",
    )
    outputs = [
        bad_first_attempt.model_dump_json(by_alias=True),
        fixed_second_attempt.model_dump_json(by_alias=True),
    ]

    def fake_generate(prompt, *, system_instruction, output_format):
        observed_prompts.append(prompt)
        return LLMGeneration(model="qwen2.5:3b", response=outputs.pop(0))

    service = Mock()
    service.generate = AsyncMock(side_effect=fake_generate)
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What BLEU score is reported?",
            "domain": "academic",
            "conversationHistory": [
                {"question": "Earlier turn", "directStatutorySummary": "Earlier summary."}
            ],
        },
    )

    assert response.status_code == 200
    assert service.generate.await_count == 2
    assert "VALIDATION CORRECTION REQUIRED" not in observed_prompts[0]
    assert "VALIDATION CORRECTION REQUIRED" in observed_prompts[1]
    assert response.json()["citations"][0]["page"] == 8
    assert response.json()["citations"][0]["verbatimQuote"] == passage_one


def test_copilot_still_rejects_502_when_retry_fails_numeric_and_negation_checks(
    monkeypatch,
) -> None:
    from app.services import copilot

    source_text = (
        "Every employer shall constitute a Safety Committee within 60 days "
        "of notification."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_args, **_kwargs: [
            RetrievedPassage(
                document_id="DOC-A",
                document_title="Sample Act",
                jurisdiction="Central",
                page_number=1,
                section_reference="Section 1",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
            )
        ],
    )
    altered_number_output = CopilotModelOutput(
        assumedDateUsed="2026-12-04",
        abstentionTriggered=False,
        directStatutorySummary="Safety Committee is required within 45 days.",
        contextualInference="Based on Section 1.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote="Every employer shall constitute a Safety Committee within 45 days of notification.",
                roleInAnswer="Altered number.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=altered_number_output.model_dump_json(by_alias=True),
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    response = client.post(
        "/api/v1/copilot/",
        json={"query": "Within how many days must a Safety Committee be formed?"},
    )

    assert response.status_code == 502
    assert response.json() == {
        "detail": "The model returned output that failed validation."
    }
    assert service.generate.await_count == 2




