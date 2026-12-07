import asyncio
import json
from datetime import date
from unittest.mock import AsyncMock, Mock

import fitz
import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.api.v1.routes.copilot import get_ollama_service
from app.core.config import Settings, settings
from app.core.database import get_db
from app.core.domains import detect_academic_heading
from app.core.errors import ModelOutputError
from app.main import app
from app.schemas.capabilities import (
    AgentComparisonSummary,
    AgentReportingSummary,
    AgentStageSummary,
    AgentWorkflowModelOutput,
    CopilotModelCitation,
    CopilotModelOutput,
    PolicyAuditResponse,
    PolicyAuditResult,
)
from app.services.ingestion import extract_pdf_chunks
from app.services.llm_service import (
    LLMGeneration,
    OllamaLLMService,
    OllamaProviderError,
    generate_json,
)
from app.services.retrieval import RetrievedPassage, build_keyword_query
from app.services.source_verification import (
    extract_supporting_verbatim_span,
    find_verbatim_source_match,
)

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def test_multiturn_follow_up_contextualizes_retrieval_while_preserving_standalone_queries(
    monkeypatch,
) -> None:
    from app.services import copilot

    retrieval_queries: list[str] = []
    source_text = (
        "The big Transformer establishes a new state-of-the-art single-model BLEU "
        "score of 41.8 on the WMT 2014 English-to-French translation task."
    )
    app.dependency_overrides[get_db] = lambda: None

    def fake_search_hybrid(_db, query: str, **_kwargs):
        retrieval_queries.append(query)
        return [
            RetrievedPassage(
                document_id="doc-paper",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=1,
                section_reference="Abstract",
                content=source_text,
                source_page_text=source_text,
                relevance_score=0.9,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
                domain="academic",
            )
        ]

    monkeypatch.setattr(copilot, "search_hybrid", fake_search_hybrid)
    valid_output = CopilotModelOutput(
        assumedDateUsed="2026-12-05",
        abstentionTriggered=False,
        directStatutorySummary="It achieved 41.8 BLEU on English-to-French.",
        contextualInference="This reflects single-model performance.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=source_text,
                roleInAnswer="Reports the 41.8 BLEU score on English-to-French.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b", response=valid_output.model_dump_json(by_alias=True)
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    # Referential follow-up must enrich the retrieval query with prior question context.
    follow_up_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What about French on that task?",
            "domain": "academic",
            "conversationHistory": [
                {
                    "question": "What BLEU score did the Transformer achieve on WMT 2014 English-to-German?",
                    "directStatutorySummary": "It achieved 28.4 BLEU.",
                }
            ],
        },
    )
    assert follow_up_resp.status_code == 200
    assert "WMT 2014 English-to-German" in retrieval_queries[0]
    assert "What about French on that task?" in retrieval_queries[0]

    # Self-contained query must stay concise and unaltered.
    standalone_query = (
        "Why does the Code on Wages require settlement within two working days upon dismissal?"
    )
    standalone_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": standalone_query,
            "domain": "legal",
            "conversationHistory": [
                {
                    "question": "Earlier unrelated question about standing orders",
                    "directStatutorySummary": "Threshold is 300 workers.",
                }
            ],
        },
    )
    assert standalone_resp.status_code == 200
    assert retrieval_queries[1] == standalone_query

    # Whitespace-only query is rejected with 422.
    blank_resp = client.post("/api/v1/copilot/", json={"query": "    "})
    assert blank_resp.status_code == 422


def test_source_verification_handles_split_words_ligatures_numbers_and_negations() -> None:
    # Split word and hyphenated compound across PDF line breaks.
    academic_chunk = (
        "Dot-product attention is identical to our algorithm, except for the scaling "
        "factor, and uses a multi- plicative ef\ufb01cient kernel on English- to-German data."
    )
    matched = find_verbatim_source_match(
        academic_chunk,
        "uses a multiplicative efficient kernel on English-to-German data.",
    )
    assert matched == "uses a multi- plicative ef\ufb01cient kernel on English- to-German data."

    # Number formatting ("1,500" vs "1500") passes, while changed numbers ("28.4" vs "29.4") reject.
    legal_source = "Employers employing at least 1,500 workers shall submit Form IV."
    extracted_comma = extract_supporting_verbatim_span(
        legal_source, "employing at least 1500 workers shall submit Form IV"
    )
    assert extracted_comma is not None

    assert (
        extract_supporting_verbatim_span(
            "Our model achieves 28.4 BLEU on WMT 2014.",
            "Our model achieves 29.4 BLEU on WMT 2014.",
        )
        is None
    )

    # Negations including contractions ("cannot") cannot be inverted during span matching.
    assert (
        extract_supporting_verbatim_span(
            "An employer cannot deduct wages for training without written notice.",
            "An employer can deduct wages for training.",
        )
        is None
    )


def test_copilot_verifies_citation_straddling_combined_selected_chunks(
    monkeypatch,
) -> None:
    from app.services import copilot

    page_text = (
        "However, the Transformer is the first transduction model relying "
        "entirely on self-\nattention to compute representations of its input."
    )
    chunk_a = RetrievedPassage(
        document_id="doc-paper",
        document_title="attention-is-all-you-need",
        jurisdiction=None,
        page_number=2,
        section_reference="2 Background",
        content="However, the Transformer is the first transduction model relying",
        source_page_text=page_text,
        relevance_score=0.92,
        publication_date=None,
        commencement_date=None,
        effective_from=None,
        effective_until=None,
        domain="academic",
    )
    chunk_b = RetrievedPassage(
        document_id="doc-paper",
        document_title="attention-is-all-you-need",
        jurisdiction=None,
        page_number=2,
        section_reference="2 Background",
        content="entirely on self-attention to compute representations of its input.",
        source_page_text=page_text,
        relevance_score=0.88,
        publication_date=None,
        commencement_date=None,
        effective_from=None,
        effective_until=None,
        domain="academic",
    )

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_a, **_kw: [chunk_a, chunk_b])

    straddling_quote = (
        "However, the Transformer is the first transduction model relying "
        "entirely on self-attention to compute representations of its input."
    )
    output = CopilotModelOutput(
        assumedDateUsed="2026-12-05",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer relies solely on self-attention.",
        contextualInference="Recurrent convolutions are omitted across its input representations.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=straddling_quote,
                roleInAnswer="States the Transformer relies on self-attention.",
            )
        ],
        verificationNotice="Verified.",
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
        json={
            "query": "Why does the Transformer avoid recurrence?",
            "domain": "academic",
        },
    )
    assert response.status_code == 200
    assert len(response.json()["citations"]) == 1
    assert "self-\nattention" in response.json()["citations"][0]["verbatimQuote"]


def test_academic_heading_extraction_covers_named_roman_and_blocks_caption_traps() -> None:
    assert detect_academic_heading("Attention Visualizations") == "Attention Visualizations"
    assert detect_academic_heading("Related Work") == "Related Work"
    assert detect_academic_heading("Limitations") == "Limitations"
    assert detect_academic_heading("III. Experimental Setup") == "III. Experimental Setup"

    # Page numbers and table indices preceding captions must not become section headings.
    assert detect_academic_heading("6", "Table 3: Variations on Transformer architecture") is None
    assert detect_academic_heading("1", "Figure 1: Model architecture") is None

    pdf = fitz.open()
    page = pdf.new_page()
    page.insert_text((50, 50), "Attention Visualizations")
    page.insert_text((50, 80), "Anaphora resolution heads attend cleanly.")
    _page_count, _pages, chunks = extract_pdf_chunks(pdf.tobytes(), domain="academic")
    assert chunks[0].section_reference == "Attention Visualizations"


def test_keyword_query_preserves_decimals_and_legal_reasoning_future_dates(
    monkeypatch,
) -> None:
    from app.services import legal_reasoning
    from app.schemas.legal_reasoning import ComparisonModelOutput

    query = build_keyword_query(
        "Section 3.2.1 reports 28.4 BLEU and Section 4.2 shall not apply."
    )
    tokens = query.split(" OR ")
    assert "3.2.1" in tokens
    assert "28.4" in tokens
    assert "4.2" in tokens
    assert "not" in tokens

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="contradiction",
            legalRelationship="none",
            explanation="The two clauses specify different dates.",
            uncertaintyNote="Pending commencement date check.",
        ),
    )
    # Provision A has commencementDate in the future while effectiveFrom is None -> definitively inactive.
    resp = client.post(
        "/api/v1/findings/compare",
        json={
            "provisionA": {
                "documentId": "DOC-A",
                "documentTitle": "Future Rules",
                "section": "Rule 5",
                "page": 1,
                "text": "Wages shall be settled in 7 days.",
                "jurisdiction": "Central",
                "publicationDate": "2025-06-01",
                "commencementDate": "2026-06-01",
                "effectiveFrom": None,
            },
            "provisionB": {
                "documentId": "DOC-B",
                "documentTitle": "Current Rules",
                "section": "Rule 5",
                "page": 1,
                "text": "Wages shall be settled in 2 days.",
                "jurisdiction": "Central",
                "publicationDate": "2020-01-01",
                "commencementDate": "2020-02-01",
                "effectiveFrom": "2020-02-01",
            },
            "asOfDate": "2025-07-01",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["temporalApplicability"]["provisionAActive"] is False
    assert resp.json()["outputLabel"] == "No contradiction established"


def test_policy_audit_batches_obligations_and_splits_oversized_policy(
    monkeypatch,
) -> None:
    from app.services import policy_audit

    calls: list[str] = []
    monkeypatch.setattr(settings, "OLLAMA_NUM_CTX", 2500)

    def fake_generate_json(*, prompt: str, **_kwargs) -> PolicyAuditResponse:
        calls.append(prompt)
        obligations_part = prompt.split("OBLIGATIONS:\n", 1)[1].split("\nCOMPANY POLICY START", 1)[0]
        batch_obligations = json.loads(obligations_part)
        policy_window = prompt.split("COMPANY POLICY START\n", 1)[1].split("\nCOMPANY POLICY END", 1)[0]

        results = []
        for item in batch_obligations:
            ob_id = item["obligationId"]
            if ob_id == "OB-5" and "10th calendar day" in policy_window:
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Potential Gap Identified",
                        policyExcerpt="Salaries shall be disbursed on or before the 10th calendar day.",
                        gapExplanation="Policy allows 10th day instead of the 7th day.",
                    )
                )
            elif ob_id == "OB-1" and "Form IV on or before April 25" in policy_window:
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Aligned in Provided Policy",
                        policyExcerpt="Annual return in Form IV on or before April 25.",
                        gapExplanation="Deadline aligns with April 25.",
                    )
                )
            else:
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Not Found in Provided Policy",
                        policyExcerpt="",
                        gapExplanation="Not addressed in this policy segment.",
                    )
                )
        return PolicyAuditResponse(results=results)

    monkeypatch.setattr(policy_audit, "generate_json", fake_generate_json)

    long_filler = "\n".join(
        f"Clause 1.{idx}: General workplace conduct guidelines remain standard."
        for idx in range(1, 70)
    )
    policy_text = (
        "Annual return in Form IV on or before April 25.\n"
        f"{long_filler}\n"
        "Salaries shall be disbursed on or before the 10th calendar day.\n"
    )
    obligations = [{"obligationId": f"OB-{i}", "title": f"Obligation {i}"} for i in range(1, 6)]

    resp = client.post(
        "/api/v1/policy-audit/",
        json={"policyText": policy_text, "obligations": obligations},
    )
    assert resp.status_code == 200
    payload = resp.json()["results"]
    assert [r["obligationId"] for r in payload] == ["OB-1", "OB-2", "OB-3", "OB-4", "OB-5"]
    # 5 obligations -> 2 obligation batches x 2 policy windows = 4 bounded model calls
    assert len(calls) == 4
    assert payload[0]["status"] == "Aligned in Provided Policy"
    assert payload[4]["status"] == "Potential Gap Identified"


def test_agent_workflow_enforces_domain_isolation_and_document_scoping(
    monkeypatch,
) -> None:
    from app.services import agent_workflow

    search_calls: list[dict] = []
    prompts: list[str] = []

    def fake_search_hybrid(_db, query: str, **kwargs):
        search_calls.append({"query": query, **kwargs})
        return [
            RetrievedPassage(
                document_id="paper-1",
                document_title="attention-is-all-you-need",
                jurisdiction="Legal Leak Guard",
                page_number=4,
                section_reference="3.2.1 Scaled Dot-Product Attention",
                content="We scale the dot products by 1/sqrt(d_k).",
                source_page_text="We scale the dot products by 1/sqrt(d_k).",
                relevance_score=0.91,
                publication_date=date(2017, 6, 12),
                commencement_date=date(2017, 6, 12),
                effective_from=date(2017, 6, 12),
                effective_until=None,
                domain="academic",
            )
        ]

    monkeypatch.setattr(agent_workflow, "search_hybrid", fake_search_hybrid)

    def fake_generate_json(*, prompt: str, **_kwargs) -> AgentWorkflowModelOutput:
        prompts.append(prompt)
        return AgentWorkflowModelOutput(
            extractionAgent=AgentStageSummary(
                toolCalled="Ignored",
                structuredClaimsCount=1,
                keyParametersExtracted=["scaling factor 1/sqrt(d_k)"],
            ),
            comparisonAgent=AgentComparisonSummary(
                toolCalled="Ignored",
                semanticClassification="neutral",
                legalRelationship="none",
                applicabilityCheck="Academic excerpt only.",
                proposedFindingLabel="No contradiction established",
            ),
            reportingAgent=AgentReportingSummary(
                toolCalled="Ignored",
                executiveSummary="Dot products are scaled by 1/sqrt(d_k).",
                recommendedHumanAction="Inspect Section 3.2.1 directly.",
            ),
        )

    monkeypatch.setattr(agent_workflow, "generate_json", fake_generate_json)
    app.dependency_overrides[get_db] = lambda: None

    academic_resp = client.post(
        "/api/v1/agent-workflow/",
        json={
            "researchObjective": "Compare scaled dot-product attention equations",
            "assumedDate": "2016-01-01",
            "domain": "academic",
            "documentIds": ["paper-1", "paper-1"],
        },
    )
    assert academic_resp.status_code == 200
    assert search_calls[0]["domain"] == "academic"
    assert search_calls[0]["document_ids"] == ["paper-1"]
    # Academic workflows must not apply legal temporal filtering or leak legal metadata into prompts.
    assert search_calls[0]["as_of_date"] is None
    assert "commencementDate" not in prompts[0]
    assert "Legal Leak Guard" not in prompts[0]

    # Empty retrieval abstains cleanly without invoking the model.
    monkeypatch.setattr(agent_workflow, "search_hybrid", lambda *_a, **_kw: [])
    empty_resp = client.post(
        "/api/v1/agent-workflow/",
        json={"researchObjective": "Missing corpus query", "domain": "legal"},
    )
    assert empty_resp.status_code == 200
    assert empty_resp.json()["comparisonAgent"]["proposedFindingLabel"] == "Insufficient evidence"


class _JsonRetryModel(BaseModel):
    answer: str


def test_generate_json_strips_fences_retries_once_and_flags_ollama_error_payload() -> None:
    attempts = {"count": 0}

    def retry_handler(_request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            return httpx.Response(200, json={"response": "not json"})
        return httpx.Response(200, json={"response": '```json\n{"answer":"recovered"}\n```'})

    service = OllamaLLMService(
        Settings(_env_file=None), transport=httpx.MockTransport(retry_handler)
    )
    parsed = generate_json(
        prompt="Test prompt",
        system_instruction="Strict JSON.",
        response_model=_JsonRetryModel,
        service=service,
    )
    assert parsed.answer == "recovered"
    assert attempts["count"] == 2

    err_service = OllamaLLMService(
        Settings(_env_file=None),
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(200, json={"error": "model not found"})
        ),
    )
    with pytest.raises(OllamaProviderError):
        asyncio.run(err_service.generate("hello"))


def test_multiturn_cross_block_retry_diagnosis_and_clipped_quote_recovery(
    monkeypatch,
) -> None:
    from app.services import copilot

    block1_text = (
        "On the WMT 2014 English-to-French translation task, our big model achieves a "
        "BLEU score of 41.0, outperforming all of the previously published single models, "
        "at less than 1/4 the training cost of the previous state-of-the-art model. "
        "The Transformer (big) model trained for English-to-French used dropout rate Pdrop = 0.1."
    )
    block2_text = (
        "Table 2: The Transformer achieves better BLEU scores than previous "
        "state-of-the-art models on the English-to-German and English-to-French tests."
    )
    block3_text = (
        "On the WMT 2014 English-to-French translation task, our model establishes a new "
        "single-model state-of-the-art BLEU score of 41.8 after training for 3.5 days on eight GPUs."
    )

    # Leading complete sentence recovers cleanly when second sentence is clipped at ~300 chars.
    clipped_quote = (
        "On the WMT 2014 English-to-French translation task, our big model achieves a "
        "BLEU score of 41.0, outperforming all of the previously published single models, "
        "at less than 1/4 the training cost of the previous state-of-the-art model. "
        "The Transformer (big) model trained for English-to-French used a Pd"
    )
    recovered = extract_supporting_verbatim_span(block1_text, clipped_quote)
    assert recovered is not None
    assert recovered.endswith("previous state-of-the-art model.")
    assert "41.0" in recovered

    passages = [
        RetrievedPassage(
            document_id="doc-paper",
            document_title="attention-is-all-you-need",
            jurisdiction=None,
            page_number=8,
            section_reference="6.1 Machine Translation",
            content=block1_text,
            source_page_text=block1_text,
            relevance_score=0.95,
            publication_date=None,
            commencement_date=None,
            effective_from=None,
            effective_until=None,
            domain="academic",
        ),
        RetrievedPassage(
            document_id="doc-paper",
            document_title="attention-is-all-you-need",
            jurisdiction=None,
            page_number=8,
            section_reference="6.1 Machine Translation",
            content=block2_text,
            source_page_text=block2_text,
            relevance_score=0.90,
            publication_date=None,
            commencement_date=None,
            effective_from=None,
            effective_until=None,
            domain="academic",
        ),
        RetrievedPassage(
            document_id="doc-paper",
            document_title="attention-is-all-you-need",
            jurisdiction=None,
            page_number=1,
            section_reference="Abstract",
            content=block3_text,
            source_page_text=block3_text,
            relevance_score=0.85,
            publication_date=None,
            commencement_date=None,
            effective_from=None,
            effective_until=None,
            domain="academic",
        ),
    ]

    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(copilot, "search_hybrid", lambda *_a, **_kw: passages)

    observed_prompts: list[str] = []
    # Attempt 1 reproduces the live failure: block 3 sentence misattributed to evidenceIndex=2.
    bad_first = CopilotModelOutput(
        assumedDateUsed="2026-12-05",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer achieved 41.0 and 41.8 BLEU on English-to-French.",
        contextualInference="It outperformed prior single models.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=clipped_quote,
                roleInAnswer="Reports 41.0 BLEU.",
            ),
            CopilotModelCitation(
                evidenceIndex=2,
                verbatimQuote=block3_text,
                roleInAnswer="Reports 41.8 BLEU.",
            ),
        ],
        verificationNotice="Verified.",
    )
    fixed_second = CopilotModelOutput(
        assumedDateUsed="2026-12-05",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer achieved 41.0 and 41.8 BLEU on English-to-French.",
        contextualInference="It outperformed prior single models.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=recovered,
                roleInAnswer="Reports 41.0 BLEU.",
            ),
            CopilotModelCitation(
                evidenceIndex=3,
                verbatimQuote=block3_text,
                roleInAnswer="Reports 41.8 BLEU.",
            ),
        ],
        verificationNotice="Verified.",
    )

    responses = [bad_first, fixed_second]

    def fake_generate(prompt, *, system_instruction, output_format):
        observed_prompts.append(prompt)
        return LLMGeneration(
            model="qwen2.5:3b", response=responses.pop(0).model_dump_json(by_alias=True)
        )

    service = Mock()
    service.generate = AsyncMock(side_effect=fake_generate)
    app.dependency_overrides[get_ollama_service] = lambda: service

    resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What about French on that task?",
            "domain": "academic",
            "conversationHistory": [
                {
                    "question": "What BLEU score did it get on German?",
                    "directStatutorySummary": "It achieved 28.4 BLEU.",
                }
            ],
        },
    )
    assert resp.status_code == 200
    assert len(observed_prompts) == 2
    # Retry feedback deterministically pinpoints wrong evidenceIndex=2 and identifies Block 3.
    assert "evidenceIndex=2" in observed_prompts[1]
    assert "Evidence Block 3" in observed_prompts[1]
    citations = resp.json()["citations"]
    assert len(citations) == 2
    assert citations[0]["page"] == 8
    assert citations[1]["page"] == 1


def test_policy_audit_deterministic_clause_check_rescues_missed_obligation(
    monkeypatch,
) -> None:
    from app.services import policy_audit

    policy_text = (
        "1. Monthly Salaries (Clause 4.2): Salaries shall be paid on or before the 10th calendar day of the following month.\n"
        "2. Safety Officer (Clause 7.1): Every plant with 500 or more workers shall appoint a Safety Officer.\n"
        "3. Working Hours Notice (Clause 8.3): Standard working hours notice is displayed at the factory gate."
    )
    calls: list[str] = []

    def fake_generate_json(*, prompt: str, **_kwargs) -> PolicyAuditResponse:
        calls.append(prompt)
        obligations_json = prompt.split("OBLIGATIONS:\n", 1)[1].split(
            "\nCOMPANY POLICY START", 1
        )[0]
        batch = json.loads(obligations_json)
        policy_window = prompt.split("COMPANY POLICY START\n", 1)[1].split(
            "\nCOMPANY POLICY END", 1
        )[0]
        results = []
        for item in batch:
            ob_id = item["obligationId"]
            if ob_id == "OB-1":
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Potential Gap Identified",
                        policyExcerpt="Salaries shall be paid on or before the 10th calendar day of the following month.",
                        gapExplanation="Policy pays on 10th instead of 7th.",
                    )
                )
            elif ob_id == "OB-2" and "COMPANY POLICY START\n2. Safety Officer" in prompt:
                # Focused single-obligation verification finds Clause 7.1 cleanly.
                assert "Safety Officer" in policy_window
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Aligned in Provided Policy",
                        policyExcerpt="Every plant with 500 or more workers shall appoint a Safety Officer.",
                        gapExplanation="Threshold of 500 workers matches.",
                    )
                )
            elif ob_id == "OB-4":
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Aligned in Provided Policy",
                        policyExcerpt="Standard working hours notice is displayed at the factory gate.",
                        gapExplanation="Display requirement matches.",
                    )
                )
            else:
                # Initial batch reproduces live false negative on OB-2 while OB-3 and OB-5 are genuinely absent.
                results.append(
                    PolicyAuditResult(
                        obligationId=ob_id,
                        status="Not Found in Provided Policy",
                        policyExcerpt="",
                        gapExplanation="Not addressed in policy.",
                    )
                )
        return PolicyAuditResponse(results=results)

    monkeypatch.setattr(policy_audit, "generate_json", fake_generate_json)

    resp = client.post(
        "/api/v1/policy-audit/",
        json={
            "policyText": policy_text,
            "obligations": [
                {"obligationId": "OB-1", "title": "Monthly wage payout deadline", "deadline": "7th day"},
                {"obligationId": "OB-2", "title": "Safety Officer appointment threshold", "applicabilityThreshold": "500 workers"},
                {"obligationId": "OB-3", "title": "Creche facility threshold", "applicabilityThreshold": "50 workers"},
                {"obligationId": "OB-4", "title": "Working hours notice display", "sourceSection": "Section 8"},
                {"obligationId": "OB-5", "title": "Annual Form IV filing deadline", "deadline": "April 30"},
            ],
        },
    )
    assert resp.status_code == 200
    by_id = {item["obligationId"]: item for item in resp.json()["results"]}
    # 2 initial batches + ONLY 1 focused call for OB-2 (OB-3 and OB-5 must not trigger false retries).
    assert len(calls) == 3
    assert by_id["OB-2"]["status"] == "Aligned in Provided Policy"
    assert "500 or more workers" in by_id["OB-2"]["policyExcerpt"]
    assert by_id["OB-3"]["status"] == "Not Found in Provided Policy"
    assert by_id["OB-5"]["status"] == "Not Found in Provided Policy"


def test_reingest_existing_document_preserves_identity_and_domain_safely(
    monkeypatch, tmp_path
) -> None:
    import hashlib
    from datetime import datetime, timezone
    from app.core.errors import FileStorageError
    from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
    from app.services import ingestion

    pdf = fitz.open()
    page = pdf.new_page()
    page.insert_text((50, 50), "Abstract")
    page.insert_text((50, 80), "Self-attention replaces recurrence.")
    pdf_bytes = pdf.tobytes()
    checksum = hashlib.sha256(pdf_bytes).hexdigest()

    monkeypatch.setattr(settings, "STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[0.1] * 384 for _ in texts])

    stored_path = tmp_path / "doc-acad-1.pdf"
    stored_path.write_bytes(pdf_bytes)

    old_page = DocumentPageModel(
        id="old-page", document_id="doc-acad-1", page_number=1, source_text="old"
    )
    old_page.chunks = [
        DocumentChunkModel(
            id="old-chunk",
            page_id="old-page",
            page_number=1,
            section_reference=None,
            chunk_index=0,
            content="old",
            embedding=[0.0] * 384,
        )
    ]
    doc = DocumentModel(
        id="doc-acad-1",
        original_filename="paper.pdf",
        title="attention-is-all-you-need",
        sha256_checksum=checksum,
        page_count=1,
        storage_path="doc-acad-1.pdf",
        domain="academic",
        created_at=datetime.now(timezone.utc),
    )
    doc.pages = [old_page]

    class FakeDB:
        def __init__(self, target):
            self.target = target
            self.flushed = False
            self.committed = False
            self.rolled_back = False

        def get(self, _model, doc_id):
            return self.target if doc_id == self.target.id else None

        def flush(self):
            self.flushed = True

        def commit(self):
            self.committed = True

        def rollback(self):
            self.rolled_back = True

        def refresh(self, _obj):
            pass

    db = FakeDB(doc)
    refreshed = ingestion.reingest_existing_document(db, "doc-acad-1")
    assert refreshed.id == "doc-acad-1"
    assert refreshed.domain == "academic"
    assert db.flushed is True
    assert db.committed is True
    assert len(refreshed.pages) == 1
    assert refreshed.pages[0].chunks[0].section_reference == "Abstract"
    assert stored_path.exists()

    # Checksum mismatch must fail safely without mutating database state.
    doc.sha256_checksum = "0" * 64
    with pytest.raises(FileStorageError, match="checksum"):
        ingestion.reingest_existing_document(FakeDB(doc), "doc-acad-1")


def test_policy_audit_retries_when_model_copies_statutory_text_into_excerpt(
    monkeypatch,
) -> None:
    from app.services import policy_audit

    policy_text = (
        "3. Annual Labour Returns (Clause 11.1): The Central Compliance team shall file "
        "the unified annual return in Form IV on the Shram Suvidha Portal on or before April 25th every year."
    )
    statutory_text = (
        "Every registered establishment to which the Code applies shall submit an annual "
        "unified return electronically in Form-IV within 45 days."
    )
    observed_prompts: list[str] = []

    def fake_generate_json(*, prompt: str, **_kwargs) -> PolicyAuditResponse:
        observed_prompts.append(prompt)
        if len(observed_prompts) == 1:
            return PolicyAuditResponse(
                results=[
                    PolicyAuditResult(
                        obligationId="OBL-03",
                        status="Potential Gap Identified",
                        policyExcerpt=statutory_text,
                        gapExplanation="Copied statutory text by mistake.",
                    )
                ]
            )
        return PolicyAuditResponse(
            results=[
                PolicyAuditResult(
                    obligationId="OBL-03",
                    status="Aligned in Provided Policy",
                    policyExcerpt=(
                        "The Central Compliance team shall file the unified annual return "
                        "in Form IV on the Shram Suvidha Portal on or before April 25th every year."
                    ),
                    gapExplanation="April 25th is within the 45-day deadline.",
                )
            ]
        )

    monkeypatch.setattr(policy_audit, "generate_json", fake_generate_json)

    resp = client.post(
        "/api/v1/policy-audit/",
        json={
            "policyText": policy_text,
            "obligations": [
                {
                    "obligationId": "OBL-03",
                    "title": "Annual Unified Return Filing (Form-IV)",
                    "verbatimText": statutory_text,
                }
            ],
        },
    )
    assert resp.status_code == 200
    assert len(observed_prompts) == 2
    assert "statutoryRuleText" in observed_prompts[0]
    assert "VALIDATION CORRECTION REQUIRED" in observed_prompts[1]
    assert "OBL-03" in observed_prompts[1]
    assert resp.json()["results"][0]["status"] == "Aligned in Provided Policy"


def test_copilot_verifies_vaswani_unicode_epsilon_and_split_optimizer_sentences(
    monkeypatch,
) -> None:
    from app.services import copilot

    optimizer_chunk = (
        "5.3 Optimizer We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03f5 = 10\u22129. "
        "We varied the learning rate over the course of training, according to the formula: "
        "lrate = d\u22120.5 model \u00b7 min(step_num\u22120.5, step_num \u00b7 warmup_steps\u22121.5) (3) "
        "This corresponds to increasing the learning rate linearly for the first warmup_steps training steps, "
        "and decreasing it thereafter proportionally to the inverse square root of the step number. "
        "We used warmup_steps = 4000."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_a, **_kw: [
            RetrievedPassage(
                document_id="doc-vaswani",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=7,
                section_reference="5.3 Optimizer",
                content=optimizer_chunk,
                source_page_text=optimizer_chunk,
                relevance_score=0.96,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
                domain="academic",
            )
        ],
    )

    # Part A: Standard epsilon (\u03b5) + two non-adjacent sentences from 5.3 Optimizer verify verbatim.
    combined_quote_output = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="Training uses Adam (beta1=0.9, beta2=0.98, eps=10^-9) with 4000 warmup steps.",
        contextualInference="Learning rate warms up linearly for 4000 steps then decays inversely.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=(
                    "We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03b5 = 10\u22129. "
                    "We used warmup_steps = 4000."
                ),
                roleInAnswer="States Adam hyperparameters and warmup_steps = 4000.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=combined_quote_output.model_dump_json(by_alias=True),
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    ok_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What optimizer and learning rate warmup steps did Vaswani et al. use?",
            "domain": "academic",
        },
    )
    assert ok_resp.status_code == 200
    cits = ok_resp.json()["citations"]
    assert len(cits) == 2
    assert all(c["verbatimQuote"] in optimizer_chunk for c in cits)
    assert "\u03f5 = 10\u22129." in cits[0]["verbatimQuote"]
    assert "warmup_steps = 4000." in cits[1]["verbatimQuote"]

    # Part B: Altered number across split sentences (8000 vs 4000) still fails with 502.
    altered_output = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="Training used 8000 warmup steps.",
        contextualInference="From section 5.3.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=(
                    "We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03b5 = 10\u22129. "
                    "We used warmup_steps = 8000."
                ),
                roleInAnswer="Wrong warmup count.",
            )
        ],
        verificationNotice="Verified.",
    )
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=altered_output.model_dump_json(by_alias=True),
        )
    )
    bad_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What optimizer and learning rate warmup steps did Vaswani et al. use?",
            "domain": "academic",
        },
    )
    assert bad_resp.status_code == 502


def test_copilot_partial_citation_and_graceful_abstention_on_benign_retry_exhaustion(
    monkeypatch,
) -> None:
    from app.services import copilot

    block1 = (
        "On the WMT 2014 English-to-French translation task, our model establishes a new "
        "single-model state-of-the-art BLEU score of 41.8 after training for 3.5 days on eight GPUs."
    )
    block2 = (
        "The Transformer uses multi-head self-attention to jointly attend to information from "
        "different representation subspaces at different positions."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_a, **_kw: [
            RetrievedPassage(
                document_id="doc-vaswani",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=1,
                section_reference="Abstract",
                content=block1,
                source_page_text=block1,
                relevance_score=0.95,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
                domain="academic",
            ),
            RetrievedPassage(
                document_id="doc-vaswani",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=4,
                section_reference="3.2.2 Multi-Head Attention",
                content=block2,
                source_page_text=block2,
                relevance_score=0.85,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
                domain="academic",
            ),
        ],
    )

    # Case A: Citation 1 verifies verbatim; Citation 2 benignly paraphrases Block 2 on both attempts.
    partial_output = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="The Transformer achieved 41.8 BLEU on English-to-French.",
        contextualInference="Multi-head attention connects positions directly.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=block1,
                roleInAnswer="Reports 41.8 BLEU score.",
            ),
            CopilotModelCitation(
                evidenceIndex=2,
                verbatimQuote="Attention layers combine subspace projections smoothly across tokens.",
                roleInAnswer="Secondary conceptual note.",
            ),
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=partial_output.model_dump_json(by_alias=True),
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    partial_resp = client.post(
        "/api/v1/copilot/",
        json={"query": "What BLEU score did the model achieve?", "domain": "academic"},
    )
    assert partial_resp.status_code == 200
    assert service.generate.await_count == 2
    assert len(partial_resp.json()["citations"]) == 1
    assert partial_resp.json()["citations"][0]["page"] == 1
    assert "Partial citation verification" in partial_resp.json()["verificationNotice"]

    # Case B: Benign paraphrase with zero verbatim matches on retry -> graceful 200 abstention.
    paraphrase_output = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="Unverified draft summary should never leak.",
        contextualInference="Unverified inference should never leak.",
        citations=[
            CopilotModelCitation(
                evidenceIndex=2,
                verbatimQuote="Parallel subspaces summarize sequence positions rapidly.",
                roleInAnswer="Paraphrased explanation.",
            )
        ],
        verificationNotice="Verified.",
    )
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=paraphrase_output.model_dump_json(by_alias=True),
        )
    )
    fallback_resp = client.post(
        "/api/v1/copilot/",
        json={"query": "Explain multi-head attention.", "domain": "academic"},
    )
    assert fallback_resp.status_code == 200
    payload = fallback_resp.json()
    assert payload["abstentionTriggered"] is True
    assert payload["citations"] == []
    assert "Unverified draft summary" not in payload["directStatutorySummary"]
    assert "Verification fallback triggered" in payload["verificationNotice"]

    # Case C: Model-triggered abstention with imperfect leftover citation still returns clean 200 abstention.
    dirty_abstention = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=True,
        directStatutorySummary="   ",
        contextualInference="   ",
        citations=[
            CopilotModelCitation(
                evidenceIndex=99,
                verbatimQuote="Leftover stale citation",
                roleInAnswer="Unused.",
            )
        ],
        verificationNotice="Abstained.",
    )
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=dirty_abstention.model_dump_json(by_alias=True),
        )
    )
    abstain_resp = client.post(
        "/api/v1/copilot/",
        json={"query": "What batch size was used?", "domain": "academic"},
    )
    assert abstain_resp.status_code == 200
    assert abstain_resp.json()["abstentionTriggered"] is True
    assert abstain_resp.json()["citations"] == []
    assert abstain_resp.json()["directStatutorySummary"] != ""


def test_copilot_recovers_clipped_300_char_optimizer_quote_and_prosaic_abstention(
    monkeypatch,
) -> None:
    from app.services import copilot

    optimizer_chunk = (
        "5.3 Optimizer We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03f5 = 10\u22129. "
        "We varied the learning rate over the course of training, according to the formula: "
        "lrate = d\u22120.5 model \u00b7 min(step_num\u22120.5, step_num \u00b7 warmup_steps\u22121.5) (3) "
        "This corresponds to increasing the learning rate linearly for the first warmup_steps training steps, "
        "and decreasing it thereafter proportionally to the inverse square root of the step number. "
        "We used warmup_steps = 4000."
    )
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(
        copilot,
        "search_hybrid",
        lambda *_a, **_kw: [
            RetrievedPassage(
                document_id="doc-vaswani",
                document_title="attention-is-all-you-need",
                jurisdiction=None,
                page_number=7,
                section_reference="5.3 Optimizer",
                content=optimizer_chunk,
                source_page_text=optimizer_chunk,
                relevance_score=0.96,
                publication_date=None,
                commencement_date=None,
                effective_from=None,
                effective_until=None,
                domain="academic",
            )
        ],
    )

    # Live regression 1: quote clipped near 300 chars ending mid-number ("... for the first 4")
    # recovers the verbatim first complete sentence cleanly.
    clipped_300_output = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="Vaswani et al. used Adam and 4000 warmup steps.",
        contextualInference="Learning rate follows equation (3).",
        citations=[
            CopilotModelCitation(
                evidenceIndex=1,
                verbatimQuote=(
                    "We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03f5 = 10\u22129. "
                    "We varied the learning rate over the course of training, according to the formula: "
                    "lrate = d\u22120.5 model \u00b7 min(step_num\u22120.5, step_num \u00b7 warmup_steps\u22121.5) (3) "
                    "This corresponds to increasing the learning rate linearly for the first 4"
                ),
                roleInAnswer="States Adam optimizer.",
            )
        ],
        verificationNotice="Verified.",
    )
    service = Mock()
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=clipped_300_output.model_dump_json(by_alias=True),
        )
    )
    app.dependency_overrides[get_ollama_service] = lambda: service

    clipped_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What optimizer and learning rate warmup steps did Vaswani et al. use?",
            "domain": "academic",
        },
    )
    assert clipped_resp.status_code == 200
    assert clipped_resp.json()["citations"][0]["verbatimQuote"] == (
        "We used the Adam optimizer [20] with \u03b21 = 0.9, \u03b22 = 0.98 and \u03f5 = 10\u22129."
    )

    # Live regression 2: model returns citations=[] + abstentionTriggered=false after retry -> graceful 200 abstention.
    prosaic_abstention = CopilotModelOutput(
        assumedDateUsed="2026-12-06",
        abstentionTriggered=False,
        directStatutorySummary="No clinical trial mortality data is reported in the evidence.",
        contextualInference="The retrieved evidence does not contain clinical trial outcomes.",
        citations=[],
        verificationNotice="Unsupported.",
    )
    service.generate = AsyncMock(
        return_value=LLMGeneration(
            model="qwen2.5:3b",
            response=prosaic_abstention.model_dump_json(by_alias=True),
        )
    )
    prompts_seen: list[str] = []
    service.generate.side_effect = lambda prompt, **_kw: (
        prompts_seen.append(prompt),
        LLMGeneration(
            model="qwen2.5:3b",
            response=prosaic_abstention.model_dump_json(by_alias=True),
        ),
    )[1]

    absent_resp = client.post(
        "/api/v1/copilot/",
        json={
            "query": "What clinical trial patient mortality rates were reported?",
            "domain": "academic",
        },
    )
    assert absent_resp.status_code == 200
    assert absent_resp.json()["abstentionTriggered"] is True
    assert absent_resp.json()["citations"] == []
    assert len(prompts_seen) == 2
    assert "abstentionTriggered=false" in prompts_seen[1]
