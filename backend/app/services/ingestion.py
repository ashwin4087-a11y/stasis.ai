import hashlib
import logging
import re
import uuid
from datetime import date
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.domains import DomainName, get_domain_profile
from app.core.errors import DuplicateDocumentError, FileStorageError, InvalidPDFError
from app.db.models import DocumentChunkModel, DocumentModel, DocumentPageModel
from app.services.embeddings import embed_texts

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ExtractedChunk:
    page_number: int
    section_reference: str | None
    content: str
    chunk_index: int


@dataclass(frozen=True)
class ExtractedPage:
    page_number: int
    source_text: str


def _split_long_text(text: str, max_chars: int) -> list[str]:
    words = text.split()
    fragments: list[str] = []
    current: list[str] = []
    current_length = 0
    for word in words:
        if len(word) > max_chars:
            if current:
                fragments.append(" ".join(current))
                current = []
                current_length = 0
            fragments.extend(
                word[index : index + max_chars]
                for index in range(0, len(word), max_chars)
            )
            continue
        added_length = len(word) + (1 if current else 0)
        if current and current_length + added_length > max_chars:
            fragments.append(" ".join(current))
            current = []
            current_length = 0
        current.append(word)
        current_length += len(word) + (1 if len(current) > 1 else 0)
    if current:
        fragments.append(" ".join(current))
    return fragments


def extract_pdf_chunks(
    pdf_bytes: bytes,
    *,
    domain: DomainName = "legal",
) -> tuple[int, list[ExtractedPage], list[ExtractedChunk]]:
    profile = get_domain_profile(domain)
    try:
        import fitz

        document = fitz.open(stream=pdf_bytes, filetype="pdf")
        if document.needs_pass:
            raise InvalidPDFError("Password-protected PDFs are not supported.")
        chunks: list[ExtractedChunk] = []
        pages: list[ExtractedPage] = []
        section_reference: str | None = None
        page_count = document.page_count
        for page_index in range(page_count):
            page_number = page_index + 1
            page = document.load_page(page_index)
            page_text = page.get_text("text")
            pages.append(ExtractedPage(page_number, page_text))
            page_chunks: list[tuple[str | None, str]] = []
            current: list[str] = []
            current_length = 0

            def _flush_current() -> None:
                nonlocal current, current_length
                if current:
                    page_chunks.append((section_reference, " ".join(current)))
                    current = []
                    current_length = 0

            raw_lines = [raw.strip() for raw in page_text.splitlines()]
            skip_next_heading = False
            for line_index, line in enumerate(raw_lines):
                if not line:
                    _flush_current()
                    skip_next_heading = False
                    continue
                next_line = (
                    raw_lines[line_index + 1]
                    if line_index + 1 < len(raw_lines)
                    else None
                )
                if skip_next_heading:
                    heading = None
                    skip_next_heading = False
                else:
                    heading = profile.detect_heading(line, next_line or None)
                    if (
                        heading
                        and next_line
                        and profile.detect_heading(line, None) is None
                    ):
                        # Split two-line heading consumed next_line; do not flush/re-match it.
                        skip_next_heading = True
                if heading:
                    _flush_current()
                    section_reference = heading
                for fragment in _split_long_text(line, settings.MAX_CHUNK_CHARS):
                    if current and current_length + len(fragment) + 1 > settings.MAX_CHUNK_CHARS:
                        _flush_current()
                    current.append(fragment)
                    current_length += len(fragment) + (1 if current_length else 0)
            _flush_current()

            for chunk_section, content in page_chunks:
                if content.strip():
                    chunks.append(
                        ExtractedChunk(
                            page_number=page_number,
                            section_reference=chunk_section,
                            content=content.strip(),
                            chunk_index=len(chunks),
                        )
                    )
        document.close()
    except InvalidPDFError:
        raise
    except Exception as exc:
        logger.info("PDF extraction failed.", exc_info=exc)
        raise InvalidPDFError("The uploaded file could not be parsed as a PDF.") from exc

    if not chunks:
        raise InvalidPDFError(
            "No extractable text was found. Scanned PDFs requiring OCR are not supported."
        )
    return page_count, pages, chunks


def ingest_pdf(
    db: Session,
    *,
    original_filename: str,
    pdf_bytes: bytes,
    domain: DomainName = "legal",
    jurisdiction: str | None = None,
    publication_date: date | None = None,
    commencement_date: date | None = None,
    effective_from: date | None = None,
    effective_until: date | None = None,
) -> DocumentModel:
    page_count, pages, chunks = extract_pdf_chunks(pdf_bytes, domain=domain)
    checksum = hashlib.sha256(pdf_bytes).hexdigest()
    if db.query(DocumentModel).filter_by(sha256_checksum=checksum).first():
        raise DuplicateDocumentError("This PDF has already been ingested.")

    vectors = embed_texts([chunk.content for chunk in chunks])
    document_id = str(uuid.uuid4())
    safe_filename = Path(original_filename).name
    document = DocumentModel(
        id=document_id,
        original_filename=safe_filename,
        title=Path(safe_filename).stem,
        sha256_checksum=checksum,
        page_count=page_count,
        storage_path=f"{document_id}.pdf",
        jurisdiction=jurisdiction,
        publication_date=publication_date,
        commencement_date=commencement_date,
        effective_from=effective_from,
        effective_until=effective_until,
    )
    storage_dir = Path(settings.STORAGE_DIR).resolve()
    stored_file = storage_dir / document.storage_path

    try:
        storage_dir.mkdir(parents=True, exist_ok=True)
        stored_file.write_bytes(pdf_bytes)
        page_models = {
            page.page_number: DocumentPageModel(
                id=str(uuid.uuid4()),
                document_id=document_id,
                page_number=page.page_number,
                source_text=page.source_text,
            )
            for page in pages
        }
        for chunk, vector in zip(chunks, vectors, strict=True):
            page_models[chunk.page_number].chunks.append(
                DocumentChunkModel(
                    id=str(uuid.uuid4()),
                    page_id=page_models[chunk.page_number].id,
                    page_number=chunk.page_number,
                    section_reference=chunk.section_reference,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    embedding=vector,
                )
            )
        document.pages = list(page_models.values())
        db.add(document)
        db.commit()
        return document
    except IntegrityError as exc:
        db.rollback()
        stored_file.unlink(missing_ok=True)
        raise DuplicateDocumentError("This PDF has already been ingested.") from exc
    except SQLAlchemyError:
        db.rollback()
        stored_file.unlink(missing_ok=True)
        logger.exception("Database write failed while ingesting a PDF.")
        raise
    except OSError as exc:
        db.rollback()
        try:
            stored_file.unlink(missing_ok=True)
        except OSError:
            logger.exception("Could not remove a partial PDF after storage failure.")
        logger.exception("Uploaded PDF could not be stored.")
        raise FileStorageError("The PDF could not be stored on the configured filesystem.") from exc
