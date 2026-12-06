from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, field_validator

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
