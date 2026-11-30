"""Pydantic validation schemas for the STASIS.ai Grounded Legal Research Copilot."""

from datetime import date
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class CopilotHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def strip_and_validate_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Conversation history message content cannot be blank.")
        return cleaned


class CopilotAskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)
    history: List[CopilotHistoryMessage] = Field(default_factory=list)
    as_of_date: Optional[str] = Field(default=None)

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("question is required and cannot be empty.")
        return cleaned

    @field_validator("history")
    @classmethod
    def retain_last_six_messages(
        cls, value: List[CopilotHistoryMessage]
    ) -> List[CopilotHistoryMessage]:
        # Retain at most the last six conversation messages
        if len(value) > 6:
            return value[-6:]
        return value

    @field_validator("as_of_date")
    @classmethod
    def validate_as_of_date(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        cleaned = value.strip()
        try:
            date.fromisoformat(cleaned)
        except ValueError as exc:
            raise ValueError("as_of_date must be a valid ISO date (YYYY-MM-DD).") from exc
        return cleaned


class RetrievedProvisionSchema(BaseModel):
    id: str
    document_title: str
    document_version: str
    section: str
    page: int
    exact_text: str
    publication_date: Optional[str] = None
    commencement_date: Optional[str] = None
    effective_from: Optional[str] = None
    effective_until: Optional[str] = None
    jurisdiction: str
    document_type: Optional[str] = None
    issuing_authority: Optional[str] = None
    enabling_authority: Optional[str] = None
    amends_provision_id: Optional[str] = None


class RawLLMCitation(BaseModel):
    id: str = Field(..., min_length=1)
    quote: str = Field(..., min_length=1)


class RawLLMSentence(BaseModel):
    label: Literal["source", "inference"]
    text: str = Field(..., min_length=1)
    citations: List[RawLLMCitation] = Field(default_factory=list)


class RawLLMOutputSchema(BaseModel):
    supported: bool
    assumed_date: str
    missing_evidence_explanation: Optional[str] = None
    sentences: List[RawLLMSentence] = Field(default_factory=list)


class VerifiedCitationSchema(BaseModel):
    id: str
    quote: str
    document_title: str
    document_version: str
    section: str
    page: int
    publication_date: Optional[str] = None
    commencement_date: Optional[str] = None
    effective_from: Optional[str] = None
    effective_until: Optional[str] = None
    jurisdiction: Optional[str] = None


class VerifiedSentenceSchema(BaseModel):
    label: Literal["source", "inference"]
    text: str
    citations: List[VerifiedCitationSchema] = Field(default_factory=list)


class CopilotAskResponse(BaseModel):
    supported: bool
    assumed_date: str
    sentences: List[VerifiedSentenceSchema] = Field(default_factory=list)
    removed_citations: int = 0
    missing_evidence_explanation: Optional[str] = None
    synthetic_fallback_used: bool = False
