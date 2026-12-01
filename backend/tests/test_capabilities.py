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
    CopilotCitation,
    CopilotResponse,
    PolicyAuditResponse,
    PolicyAuditResult,
    TimeConstraint,
)
from app.services.llm_service import LLMGeneration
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


def test_missing_gemini_configuration_is_reported(monkeypatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_MODEL_NAME", "")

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
    assert "GEMINI_API_KEY" in response.json()["detail"]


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

    generated_response = CopilotResponse(
        assumedDateUsed="2025-09-15",
        abstentionTriggered=False,
        directStatutorySummary="A Safety Committee is required [DOC-A, Section 1, p. 1].",
        contextualInference="The stated period begins at notification.",
        citations=[
            CopilotCitation(
                documentId="DOC-A",
                documentTitle="Untrusted title",
                section="Section 1",
                page=1,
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
        assert output_format == CopilotResponse.model_json_schema(by_alias=True)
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
    assert response.json()["citations"][0]["documentTitle"] == "Sample Act"
    assert response.json()["citations"][0]["verbatimQuote"] == (
        "within 60 days of notification"
    )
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
