from typing import Literal

from datetime import date, datetime
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.config import settings
from app.core.domains import DomainName


def _local_today() -> str:
    return datetime.now(ZoneInfo(settings.DEFAULT_TIMEZONE)).date().isoformat()


class APIModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


def _normalize_document_ids(value: list[str] | None) -> list[str] | None:
    if value is None:
        return None
    cleaned: list[str] = []
    for item in value:
        doc_id = item.strip()
        if not doc_id:
            raise ValueError("documentIds entries cannot be blank.")
        if doc_id not in cleaned:
            cleaned.append(doc_id)
    return cleaned


class CopilotRequest(APIModel):
    query: str = Field(min_length=2, max_length=1500)
    assumed_date: str = Field(default_factory=_local_today, alias="assumedDate")
    conversation_history: list[dict[str, str]] = Field(
        default_factory=list, alias="conversationHistory", max_length=6
    )
    domain: DomainName = "legal"
    document_ids: list[str] | None = Field(
        default=None, alias="documentIds", max_length=50
    )

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("query must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("assumed_date")
    @classmethod
    def validate_assumed_date(cls, value: str) -> str:
        try:
            return date.fromisoformat(value).isoformat()
        except ValueError as exc:
            raise ValueError("assumedDate must be a valid ISO date (YYYY-MM-DD).") from exc

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, value: list[str] | None) -> list[str] | None:
        return _normalize_document_ids(value)


class CopilotCitation(APIModel):
    document_id: str = Field(alias="documentId")
    document_title: str = Field(alias="documentTitle")
    section: str
    page: int = Field(ge=1)
    verbatim_quote: str = Field(alias="verbatimQuote", min_length=1)
    role_in_answer: str = Field(alias="roleInAnswer")


class CopilotModelCitation(APIModel):
    evidence_index: int = Field(
        alias="evidenceIndex",
        ge=1,
        description="1-based evidenceIndex of the single evidence block containing the quote.",
    )
    verbatim_quote: str = Field(
        alias="verbatimQuote",
        min_length=1,
        max_length=300,
        description=(
            "One complete prose sentence (with subject and verb) copied verbatim from a "
            "single contiguous location in that evidence block's text, maximum 300 characters."
        ),
    )
    role_in_answer: str = Field(
        alias="roleInAnswer",
        description="One concise sentence explaining the claim supported by this quotation.",
    )


class CopilotModelOutput(APIModel):
    assumed_date_used: str = Field(alias="assumedDateUsed")
    abstention_triggered: bool = Field(alias="abstentionTriggered")
    direct_statutory_summary: str = Field(alias="directStatutorySummary")
    contextual_inference: str = Field(alias="contextualInference")
    citations: list[CopilotModelCitation]
    verification_notice: str = Field(alias="verificationNotice")


class CopilotResponse(APIModel):
    assumed_date_used: str = Field(alias="assumedDateUsed")
    abstention_triggered: bool = Field(alias="abstentionTriggered")
    direct_statutory_summary: str = Field(alias="directStatutorySummary")
    contextual_inference: str = Field(alias="contextualInference")
    citations: list[CopilotCitation]
    verification_notice: str = Field(alias="verificationNotice")


class ClaimExtractionRequest(APIModel):
    document_title: str = Field(alias="documentTitle", min_length=1, max_length=512)
    section: str = Field(min_length=1, max_length=256)
    page: int = Field(ge=1)
    raw_text: str = Field(alias="rawText", min_length=1, max_length=50000)
    jurisdiction: str = Field(min_length=1, max_length=128)


class TimeConstraint(APIModel):
    value: float
    unit: str
    trigger: str


class NumericalValue(APIModel):
    label: str
    value: float
    unit: str


class ClaimExtractionResponse(APIModel):
    subject: str
    action: str
    object: str
    modality: Literal["mandatory", "prohibited", "permitted", "conditional"]
    time_constraint: TimeConstraint | None = Field(
        default=None, alias="timeConstraint"
    )
    conditions: list[str]
    exceptions: list[str]
    numerical_values: list[NumericalValue] = Field(alias="numericalValues")
    applicable_entities: list[str] = Field(alias="applicableEntities")
    verbatim_quote: str = Field(alias="verbatimQuote")
    verbatim_verified: bool = Field(alias="verbatimVerified")


class ClaimModelOutput(APIModel):
    subject: str
    action: str
    object: str
    modality: Literal["mandatory", "prohibited", "permitted", "conditional"]
    time_constraint: TimeConstraint | None = Field(
        default=None, alias="timeConstraint"
    )
    conditions: list[str]
    exceptions: list[str]
    numerical_values: list[NumericalValue] = Field(alias="numericalValues")
    applicable_entities: list[str] = Field(alias="applicableEntities")
    verbatim_quote: str = Field(alias="verbatimQuote")


class PolicyObligation(APIModel):
    obligation_id: str = Field(alias="obligationId", min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=512)
    applicability_threshold: str | None = Field(default=None, alias="applicabilityThreshold")
    deadline: str | None = None
    source_section: str | None = Field(default=None, alias="sourceSection")
    verbatim_text: str | None = Field(default=None, alias="verbatimText")


class PolicyAuditRequest(APIModel):
    policy_text: str = Field(alias="policyText", min_length=1, max_length=100000)
    obligations: list[PolicyObligation] = Field(min_length=1, max_length=200)


class PolicyAuditResult(APIModel):
    obligation_id: str = Field(alias="obligationId")
    status: Literal[
        "Potential Gap Identified",
        "Aligned in Provided Policy",
        "Not Found in Provided Policy",
    ]
    policy_excerpt: str = Field(alias="policyExcerpt")
    gap_explanation: str = Field(alias="gapExplanation")


class PolicyAuditResponse(APIModel):
    results: list[PolicyAuditResult]


class ResearchProvision(APIModel):
    doc_id: str = Field(alias="docId")
    section: str
    page: int = Field(ge=1)
    reason: str


class ResearchAgentSummary(APIModel):
    tool_called: str = Field(alias="toolCalled")
    retrieved_provisions: list[ResearchProvision] = Field(alias="retrievedProvisions")


class AgentStageSummary(APIModel):
    tool_called: str = Field(alias="toolCalled")
    structured_claims_count: int = Field(alias="structuredClaimsCount", ge=0)
    key_parameters_extracted: list[str] = Field(alias="keyParametersExtracted")


class AgentComparisonSummary(APIModel):
    tool_called: str = Field(alias="toolCalled")
    semantic_classification: str = Field(alias="semanticClassification")
    legal_relationship: str = Field(alias="legalRelationship")
    applicability_check: str = Field(alias="applicabilityCheck")
    proposed_finding_label: str = Field(alias="proposedFindingLabel")


class AgentVerificationSummary(APIModel):
    tool_called: str = Field(alias="toolCalled")
    verbatim_check_passed: bool = Field(alias="verbatimCheckPassed")
    temporal_commencement_checked: bool = Field(alias="temporalCommencementChecked")
    veto_exercised: bool = Field(alias="vetoExercised")
    audit_note: str = Field(alias="auditNote")


class AgentReportingSummary(APIModel):
    tool_called: str = Field(alias="toolCalled")
    executive_summary: str = Field(alias="executiveSummary")
    recommended_human_action: str = Field(alias="recommendedHumanAction")


class AgentWorkflowModelOutput(APIModel):
    extraction_agent: AgentStageSummary = Field(alias="extractionAgent")
    comparison_agent: AgentComparisonSummary = Field(alias="comparisonAgent")
    reporting_agent: AgentReportingSummary = Field(alias="reportingAgent")


class AgentWorkflowRequest(APIModel):
    research_objective: str = Field(alias="researchObjective", min_length=3, max_length=2000)
    as_of_date: date | None = Field(default=None, alias="assumedDate")
    domain: DomainName = "legal"
    document_ids: list[str] | None = Field(
        default=None, alias="documentIds", max_length=50
    )

    @field_validator("research_objective")
    @classmethod
    def validate_research_objective(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError(
                "researchObjective must contain at least 3 non-whitespace characters."
            )
        return cleaned

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, value: list[str] | None) -> list[str] | None:
        return _normalize_document_ids(value)


class AgentWorkflowResponse(APIModel):
    execution_mode: Literal["single_model_call"] = Field(alias="executionMode")
    research_agent: ResearchAgentSummary = Field(alias="researchAgent")
    extraction_agent: AgentStageSummary = Field(alias="extractionAgent")
    comparison_agent: AgentComparisonSummary = Field(alias="comparisonAgent")
    verification_agent: AgentVerificationSummary = Field(alias="verificationAgent")
    reporting_agent: AgentReportingSummary = Field(alias="reportingAgent")
