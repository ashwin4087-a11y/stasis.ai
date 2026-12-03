import logging
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.database import get_db
from app.core.domains import DomainName
from app.core.errors import (
    DuplicateDocumentError,
    FileStorageError,
    InvalidPDFError,
)
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.schemas.documents import (
    DocumentChunkRecord,
    DocumentChunksResponse,
    DocumentListResponse,
    DocumentRecord,
    DocumentUploadResponse,
)
from app.services.ingestion import ingest_pdf

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/", response_model=DocumentListResponse)
def list_documents(db: Session = Depends(get_db)) -> DocumentListResponse:
    items = db.query(DocumentModel).order_by(DocumentModel.created_at.desc()).all()
    return DocumentListResponse(items=items)


@router.get("/{document_id}/chunks", response_model=DocumentChunksResponse)
def list_document_chunks(
    document_id: str, db: Session = Depends(get_db)
) -> DocumentChunksResponse:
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
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF files are accepted.")

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    pdf_bytes = await file.read(max_bytes + 1)
    if len(pdf_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"PDF exceeds the {settings.MAX_UPLOAD_SIZE_MB} MB upload limit.",
        )
    if not pdf_bytes.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a PDF.")

    try:
        document = await run_in_threadpool(
            ingest_pdf,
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
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        logger.exception("PDF could not be persisted.")
        raise HTTPException(
            status_code=503, detail="Document persistence is unavailable."
        ) from exc

    return DocumentUploadResponse(
        **DocumentRecord.model_validate(document).model_dump(),
        chunks=[
            DocumentChunkRecord.model_validate(chunk)
            for page in document.pages
            for chunk in page.chunks
        ],
    )
