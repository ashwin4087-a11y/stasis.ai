import logging
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.database import get_db
from app.core.domains import DomainName
from app.core.errors import (
    DocumentNotFoundError,
    DuplicateDocumentError,
    FileStorageError,
    InvalidPDFError,
)
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.schemas.documents import (
    DocumentChunkRecord,
    DocumentChunksResponse,
    DocumentDeleteResponse,
    DocumentListResponse,
    DocumentRecord,
    DocumentUploadResponse,
    StorageReconciliationResponse,
)
from app.services.ingestion import (
    delete_document,
    ingest_pdf,
    inspect_storage_reconciliation,
)

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/", response_model=DocumentListResponse)
def list_documents(
    domain: DomainName | None = Query(default=None),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    query = db.query(DocumentModel)
    if domain is not None:
        query = query.filter(DocumentModel.domain == domain)
    items = query.order_by(DocumentModel.created_at.desc()).all()
    return DocumentListResponse(items=items)


def _validate_document_id(document_id: str) -> str:
    if (
        not document_id
        or len(document_id) > 128
        or "\x00" in document_id
        or any(ord(ch) < 32 for ch in document_id)
    ):
        raise HTTPException(status_code=404, detail="Document was not found.")
    return document_id


@router.get("/storage/reconciliation", response_model=StorageReconciliationResponse)
def get_storage_reconciliation(
    db: Session = Depends(get_db),
) -> StorageReconciliationResponse:
    return StorageReconciliationResponse(**inspect_storage_reconciliation(db))


@router.delete("/{document_id}", response_model=DocumentDeleteResponse)
async def remove_document(
    document_id: str,
    db: Session = Depends(get_db),
) -> DocumentDeleteResponse:
    _validate_document_id(document_id)
    try:
        deleted, file_deleted = await run_in_threadpool(
            delete_document, db, document_id
        )
    except DocumentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except FileStorageError as exc:
        logger.error("Document deletion storage failure: %s", exc)
        raise HTTPException(
            status_code=503, detail="Document file storage operation failed."
        ) from exc
    except SQLAlchemyError as exc:
        logger.exception("Document deletion could not be persisted.")
        raise HTTPException(
            status_code=503, detail="Document persistence is unavailable."
        ) from exc
    return DocumentDeleteResponse(
        document_id=document_id,
        deleted=deleted,
        file_deleted=file_deleted,
    )


@router.get("/{document_id}/chunks", response_model=DocumentChunksResponse)
def list_document_chunks(
    document_id: str, db: Session = Depends(get_db)
) -> DocumentChunksResponse:
    _validate_document_id(document_id)
    if db.get(DocumentModel, document_id) is None:
        raise HTTPException(status_code=404, detail="Document was not found.")
    chunks = (
        db.query(DocumentChunkModel)
        .join(DocumentPageModel, DocumentPageModel.id == DocumentChunkModel.page_id)
        .filter(DocumentPageModel.document_id == document_id)
        .order_by(DocumentChunkModel.page_number, DocumentChunkModel.chunk_index)
        .all()
    )
    return DocumentChunksResponse(
        items=[DocumentChunkRecord.model_validate(chunk) for chunk in chunks]
    )


def _ingest_and_build_upload_response(
    db: Session,
    *,
    original_filename: str,
    pdf_bytes: bytes,
    domain: DomainName,
    jurisdiction: str | None,
    publication_date: date | None,
    commencement_date: date | None,
    effective_from: date | None,
    effective_until: date | None,
) -> DocumentUploadResponse:
    document = ingest_pdf(
        db,
        original_filename=original_filename,
        pdf_bytes=pdf_bytes,
        domain=domain,
        jurisdiction=jurisdiction,
        publication_date=publication_date,
        commencement_date=commencement_date,
        effective_from=effective_from,
        effective_until=effective_until,
    )
    return DocumentUploadResponse(
        **DocumentRecord.model_validate(document).model_dump(),
        chunks=[
            DocumentChunkRecord.model_validate(chunk)
            for page in document.pages
            for chunk in page.chunks
        ],
    )


@router.post("/upload", response_model=DocumentUploadResponse, status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    domain: DomainName = Form(default="legal"),
    jurisdiction: str | None = Form(default=None, max_length=128),
    publication_date: date | None = Form(default=None),
    commencement_date: date | None = Form(default=None),
    effective_from: date | None = Form(default=None),
    effective_until: date | None = Form(default=None),
    db: Session = Depends(get_db),
) -> DocumentUploadResponse:
    filename = file.filename or ""
    if "\x00" in filename or any(ord(ch) < 32 for ch in filename):
        await file.close()
        raise HTTPException(status_code=422, detail="Invalid PDF filename.")
    if not filename.lower().endswith(".pdf"):
        await file.close()
        raise HTTPException(status_code=415, detail="Only PDF files are accepted.")

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    try:
        pdf_bytes = await file.read(max_bytes + 1)
    finally:
        await file.close()
    if len(pdf_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"PDF exceeds the {settings.MAX_UPLOAD_SIZE_MB} MB upload limit.",
        )
    if not pdf_bytes.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a PDF.")

    try:
        return await run_in_threadpool(
            _ingest_and_build_upload_response,
            db,
            original_filename=filename,
            pdf_bytes=pdf_bytes,
            domain=domain,
            jurisdiction=jurisdiction,
            publication_date=publication_date,
            commencement_date=commencement_date,
            effective_from=effective_from,
            effective_until=effective_until,
        )
    except DuplicateDocumentError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except InvalidPDFError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except FileStorageError as exc:
        logger.error("PDF storage error during upload: %s", exc)
        raise HTTPException(
            status_code=503, detail="Document file storage operation failed."
        ) from exc
    except SQLAlchemyError as exc:
        logger.exception("PDF could not be persisted.")
        raise HTTPException(
            status_code=503, detail="Document persistence is unavailable."
        ) from exc
