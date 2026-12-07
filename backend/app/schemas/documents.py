from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.domains import DomainName


class DocumentRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    original_filename: str
    sha256_checksum: str
    page_count: int
    domain: DomainName = "legal"
    jurisdiction: str | None
    publication_date: date | None
    commencement_date: date | None
    effective_from: date | None
    effective_until: date | None
    created_at: datetime
    document_family: str | None = None
    version_label: str | None = None
    version_number: int | None = None
    total_versions: int | None = None
    previous_version_id: str | None = None

    @field_validator("domain", mode="before")
    @classmethod
    def _default_domain(cls, value: object) -> object:
        return value or "legal"


class DocumentListResponse(BaseModel):
    items: list[DocumentRecord]


class DocumentChunkRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    page_number: int
    section_reference: str | None
    content: str


class DocumentChunksResponse(BaseModel):
    items: list[DocumentChunkRecord]


class DocumentUploadResponse(DocumentRecord):
    chunks: list[DocumentChunkRecord]


class DocumentDeleteResponse(BaseModel):
    document_id: str
    deleted: bool
    file_deleted: bool


class StorageReconciliationResponse(BaseModel):
    storage_dir: str
    tracked_files: int
    orphan_files: list[str]
    missing_files: list[str]
    dry_run: bool = True


class DocumentComparisonAPIModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class DocumentComparisonRequest(DocumentComparisonAPIModel):
    base_document_id: str = Field(alias="baseDocumentId", min_length=1, max_length=128)
    target_document_id: str = Field(alias="targetDocumentId", min_length=1, max_length=128)
    include_unchanged: bool = Field(default=False, alias="includeUnchanged")

    @field_validator("base_document_id", "target_document_id")
    @classmethod
    def strip_document_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned or "\x00" in cleaned or any(ord(ch) < 32 for ch in cleaned):
            raise ValueError("Document ID must be a non-empty valid identifier.")
        return cleaned


class DocumentPassageRef(DocumentComparisonAPIModel):
    chunk_id: str = Field(alias="chunkId")
    page_number: int = Field(alias="pageNumber")
    section_reference: str = Field(alias="sectionReference")
    content: str


class PassageDiffSegment(DocumentComparisonAPIModel):
    kind: Literal["equal", "remove", "add"]
    text: str


class PassageDiffRecord(DocumentComparisonAPIModel):
    change_type: Literal["modified", "added", "removed", "unchanged"] = Field(
        alias="changeType"
    )
    similarity: float | None = None
    reordered: bool = False
    base_passage: DocumentPassageRef | None = Field(default=None, alias="basePassage")
    target_passage: DocumentPassageRef | None = Field(default=None, alias="targetPassage")
    diff_segments: list[PassageDiffSegment] = Field(
        default_factory=list, alias="diffSegments"
    )


class DocumentComparisonSummary(DocumentComparisonAPIModel):
    total_base_chunks: int = Field(alias="totalBaseChunks")
    total_target_chunks: int = Field(alias="totalTargetChunks")
    unchanged_count: int = Field(alias="unchangedCount")
    modified_count: int = Field(alias="modifiedCount")
    added_count: int = Field(alias="addedCount")
    removed_count: int = Field(alias="removedCount")


class SimilarityThresholdsRecord(DocumentComparisonAPIModel):
    sequence_ratio: float = Field(alias="sequenceRatio")
    token_jaccard: float = Field(alias="tokenJaccard")
    same_section_sequence_ratio: float = Field(alias="sameSectionSequenceRatio")
    same_section_token_jaccard: float = Field(alias="sameSectionTokenJaccard")


class DocumentVersionComparisonResponse(DocumentComparisonAPIModel):
    base_document: DocumentRecord = Field(alias="baseDocument")
    target_document: DocumentRecord = Field(alias="targetDocument")
    relationship: Literal["same_family", "cross_document"]
    document_family: str | None = Field(default=None, alias="documentFamily")
    similarity_thresholds: SimilarityThresholdsRecord = Field(
        alias="similarityThresholds"
    )
    summary: DocumentComparisonSummary
    changes: list[PassageDiffRecord]
