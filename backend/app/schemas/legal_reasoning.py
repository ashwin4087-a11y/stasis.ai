from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ReasoningModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class ProvisionForComparison(ReasoningModel):
    document_id: str = Field(alias="documentId", min_length=1, max_length=128)
    document_title: str = Field(alias="documentTitle", min_length=1, max_length=512)
    section: str = Field(min_length=1, max_length=256)
    page: int = Field(ge=1)
    text: str = Field(min_length=1, max_length=50000)
    jurisdiction: str | None = Field(default=None, max_length=128)
    publication_date: date | None = Field(default=None, alias="publicationDate")
    commencement_date: date | None = Field(default=None, alias="commencementDate")
    effective_from: date | None = Field(default=None, alias="effectiveFrom")
    effective_until: date | None = Field(default=None, alias="effectiveUntil")


class FindingComparisonRequest(ReasoningModel):
    provision_a: ProvisionForComparison = Field(alias="provisionA")
    provision_b: ProvisionForComparison = Field(alias="provisionB")
    as_of_date: date = Field(alias="asOfDate")


class ComparisonModelOutput(ReasoningModel):
    evidence_sufficient: bool = Field(alias="evidenceSufficient")
    semantic_relationship: Literal["contradiction", "entailment", "neutral"] = Field(
        alias="semanticRelationship"
    )
    legal_relationship: Literal[
        "amendment", "exception", "supersession", "repeal", "none"
    ] = Field(alias="legalRelationship")
    explanation: str = Field(min_length=1)
    uncertainty_note: str = Field(alias="uncertaintyNote", min_length=1)


class TemporalApplicability(ReasoningModel):
    same_jurisdiction: bool | None = Field(alias="sameJurisdiction")
    provision_a_active: bool | None = Field(alias="provisionAActive")
    provision_b_active: bool | None = Field(alias="provisionBActive")
    effective_periods_overlap: bool | None = Field(alias="effectivePeriodsOverlap")
    as_of_date: date = Field(alias="asOfDate")
    explanation: str


class FindingSource(ReasoningModel):
    document_id: str = Field(alias="documentId")
    document_title: str = Field(alias="documentTitle")
    section: str
    page: int


class FindingComparisonResponse(ReasoningModel):
    evidence_sufficient: bool = Field(alias="evidenceSufficient")
    semantic_relationship: Literal["contradiction", "entailment", "neutral"] = Field(
        alias="semanticRelationship"
    )
    legal_relationship: Literal[
        "amendment", "exception", "supersession", "repeal", "none"
    ] = Field(alias="legalRelationship")
    output_label: Literal[
        "Potential contradiction detected",
        "Possible contradiction; legal context required",
        "No contradiction established",
        "Insufficient evidence",
    ] = Field(alias="outputLabel")
    temporal_applicability: TemporalApplicability = Field(alias="temporalApplicability")
    sources: list[FindingSource]
    explanation: str
    uncertainty_note: str = Field(alias="uncertaintyNote")
