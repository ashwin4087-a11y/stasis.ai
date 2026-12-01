from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class DocumentRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    original_filename: str
    sha256_checksum: str
    page_count: int
    jurisdiction: str | None
    publication_date: date | None
    commencement_date: date | None
    effective_from: date | None
    effective_until: date | None
    created_at: datetime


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
