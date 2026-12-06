import hashlib
import logging
import uuid
from datetime import date
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.domains import DomainName, get_domain_profile
from app.core.errors import (
    DocumentNotFoundError,
    DuplicateDocumentError,
    FileStorageError,
    InvalidPDFError,
)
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


_MAX_FILENAME_LENGTH = 512


def _sanitize_upload_filename(original_filename: str) -> tuple[str, str]:
    if "\x00" in original_filename or any(ord(ch) < 32 for ch in original_filename):
        raise InvalidPDFError("Invalid PDF filename.")
    normalized = original_filename.replace("\\", "/").strip()
    candidate = PurePosixPath(normalized).name.strip() if normalized else ""
    if not candidate or candidate in {".", ".."}:
        raise InvalidPDFError("Invalid PDF filename.")
    stem_part, sep, ext_part = candidate.rpartition(".")
    if sep:
        stem = stem_part.strip()
        suffix = f".{ext_part}"
    else:
        stem = candidate
        suffix = ""
    if not stem:
        raise InvalidPDFError("Invalid PDF filename.")
    if len(candidate) > _MAX_FILENAME_LENGTH:
        keep_stem = max(1, _MAX_FILENAME_LENGTH - len(suffix))
        stem = stem[:keep_stem].rstrip() or stem[:keep_stem]
        candidate = f"{stem}{suffix}"[:_MAX_FILENAME_LENGTH]
    return candidate, stem[:_MAX_FILENAME_LENGTH]


def extract_pdf_chunks(
    pdf_bytes: bytes,
    *,
    domain: DomainName = "legal",
) -> tuple[int, list[ExtractedPage], list[ExtractedChunk]]:
    profile = get_domain_profile(domain)
    document = None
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
    except InvalidPDFError:
        raise
    except Exception as exc:
        logger.info("PDF extraction failed.", exc_info=exc)
        raise InvalidPDFError("The uploaded file could not be parsed as a PDF.") from exc
    finally:
        if document is not None:
            document.close()

    if not chunks:
        raise InvalidPDFError(
            "No extractable text was found. Scanned PDFs requiring OCR are not supported."
        )
    return page_count, pages, chunks


def _resolve_stored_file(storage_path: str) -> tuple[Path, Path]:
    if "\x00" in storage_path or any(ord(ch) < 32 for ch in storage_path):
        raise FileStorageError("Invalid stored PDF path.")
    normalized = storage_path.replace("\\", "/").strip()
    if not normalized or "/" in normalized or normalized in {".", ".."}:
        raise FileStorageError("Invalid stored PDF path.")
    storage_dir = Path(settings.STORAGE_DIR).resolve()
    stored_file = (storage_dir / normalized).resolve()
    if not stored_file.is_relative_to(storage_dir) or stored_file == storage_dir:
        raise FileStorageError("Stored PDF path escapes the configured storage directory.")
    return storage_dir, stored_file


def _unlink_file_quietly(path: Path | None) -> bool:
    if path is None:
        return False
    try:
        path.unlink(missing_ok=True)
        return True
    except OSError:
        logger.exception("Could not remove PDF file from configured storage: %s", path.name)
        return False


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
    profile = get_domain_profile(domain)
    safe_filename, title = _sanitize_upload_filename(original_filename)
    checksum = hashlib.sha256(pdf_bytes).hexdigest()
    if db.query(DocumentModel).filter_by(sha256_checksum=checksum).first():
        raise DuplicateDocumentError("This PDF has already been ingested.")

    page_count, pages, chunks = extract_pdf_chunks(pdf_bytes, domain=profile.name)
    vectors = embed_texts([chunk.content for chunk in chunks])
    document_id = str(uuid.uuid4())
    document = DocumentModel(
        id=document_id,
        original_filename=safe_filename,
        title=title,
        sha256_checksum=checksum,
        page_count=page_count,
        storage_path=f"{document_id}.pdf",
        domain=profile.name,
        jurisdiction=jurisdiction,
        publication_date=publication_date,
        commencement_date=commencement_date,
        effective_from=effective_from,
        effective_until=effective_until,
    )
    storage_dir, stored_file = _resolve_stored_file(document.storage_path)
    wrote_file = False

    try:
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
        db.flush()
        storage_dir.mkdir(parents=True, exist_ok=True)
        stored_file.write_bytes(pdf_bytes)
        wrote_file = True
        db.commit()
        return document
    except IntegrityError as exc:
        db.rollback()
        if wrote_file:
            stored_file.unlink(missing_ok=True)
        raise DuplicateDocumentError("This PDF has already been ingested.") from exc
    except SQLAlchemyError:
        db.rollback()
        if wrote_file:
            stored_file.unlink(missing_ok=True)
        logger.exception("Database write failed while ingesting a PDF.")
        raise
    except OSError as exc:
        db.rollback()
        if wrote_file:
            try:
                stored_file.unlink(missing_ok=True)
            except OSError:
                logger.exception("Could not remove a partial PDF after storage failure.")
        logger.exception("Uploaded PDF could not be stored.")
        raise FileStorageError("The PDF could not be stored on the configured filesystem.") from exc
    except Exception:
        db.rollback()
        if wrote_file:
            _unlink_file_quietly(stored_file)
        raise


def delete_document(db: Session, document_id: str) -> tuple[bool, bool]:
    """Delete a document and its cascaded pages/chunks alongside its stored PDF."""
    document = db.get(DocumentModel, document_id)
    if document is None:
        raise DocumentNotFoundError("Document was not found.")

    _storage_dir, stored_file = _resolve_stored_file(document.storage_path)
    staged_file: Path | None = None
    file_existed = stored_file.exists()

    if file_existed:
        staged_file = stored_file.with_name(
            f".deleting-{uuid.uuid4().hex}-{stored_file.name}"
        )
        try:
            stored_file.rename(staged_file)
        except OSError as exc:
            logger.exception("Could not stage stored PDF for deletion.")
            raise FileStorageError(
                "The stored PDF could not be deleted from the configured filesystem."
            ) from exc

    try:
        db.delete(document)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        if staged_file is not None and staged_file.exists():
            try:
                staged_file.rename(stored_file)
            except OSError:
                logger.exception("Could not restore PDF file after database rollback.")
        logger.exception("Database delete failed while removing document %s.", document_id)
        raise
    except Exception:
        db.rollback()
        if staged_file is not None and staged_file.exists():
            try:
                staged_file.rename(stored_file)
            except OSError:
                logger.exception("Could not restore PDF file after unexpected delete error.")
        raise

    file_deleted = _unlink_file_quietly(staged_file) if file_existed else False
    return True, file_deleted


def inspect_storage_reconciliation(db: Session) -> dict[str, object]:
    """Read-only reconciliation comparing STORAGE_DIR files against persisted documents."""
    storage_dir = Path(settings.STORAGE_DIR).resolve()
    tracked_paths = {
        Path(row[0]).name
        for row in db.query(DocumentModel.storage_path).all()
        if row and row[0]
    }
    disk_files = (
        {
            entry.name
            for entry in storage_dir.iterdir()
            if entry.is_file()
        }
        if storage_dir.exists()
        else set()
    )
    orphan_files = sorted(disk_files - tracked_paths)
    missing_files = sorted(tracked_paths - disk_files)
    return {
        "storage_dir": storage_dir.name or "storage",
        "tracked_files": len(tracked_paths),
        "orphan_files": orphan_files,
        "missing_files": missing_files,
        "dry_run": True,
    }


def remove_verified_orphan_file(db: Session, filename: str) -> bool:
    """Explicitly delete one verified orphan file not referenced in the database."""
    _storage_dir, target_file = _resolve_stored_file(filename)
    in_db = db.query(DocumentModel.id).filter_by(storage_path=target_file.name).first()
    if in_db is not None:
        raise FileStorageError(
            "Refusing to remove storage file still referenced by an indexed document."
        )
    if not target_file.exists() or not target_file.is_file():
        return False
    try:
        target_file.unlink()
    except OSError as exc:
        raise FileStorageError(
            "Orphan file could not be removed from the configured filesystem."
        ) from exc
    return True


def reingest_existing_document(db: Session, document_id: str) -> DocumentModel:
    """Safely re-extract pages, sections, chunks, and embeddings for an existing document in place."""
    document = db.get(DocumentModel, document_id)
    if document is None:
        raise DocumentNotFoundError("Document was not found.")

    _storage_dir, stored_file = _resolve_stored_file(document.storage_path)
    if not stored_file.exists() or not stored_file.is_file():
        raise FileStorageError("Stored PDF file is missing for this document.")

    try:
        pdf_bytes = stored_file.read_bytes()
    except OSError as exc:
        logger.exception("Could not read stored PDF during re-ingestion: %s", document_id)
        raise FileStorageError("Stored PDF could not be read.") from exc

    checksum = hashlib.sha256(pdf_bytes).hexdigest()
    if checksum != document.sha256_checksum:
        raise FileStorageError(
            "Stored PDF checksum does not match the indexed document record."
        )

    profile = get_domain_profile(document.domain)
    page_count, pages, chunks = extract_pdf_chunks(pdf_bytes, domain=profile.name)
    vectors = embed_texts([chunk.content for chunk in chunks])

    new_page_models = {
        page.page_number: DocumentPageModel(
            id=str(uuid.uuid4()),
            document_id=document.id,
            page_number=page.page_number,
            source_text=page.source_text,
        )
        for page in pages
    }
    for chunk, vector in zip(chunks, vectors, strict=True):
        new_page_models[chunk.page_number].chunks.append(
            DocumentChunkModel(
                id=str(uuid.uuid4()),
                page_id=new_page_models[chunk.page_number].id,
                page_number=chunk.page_number,
                section_reference=chunk.section_reference,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                embedding=vector,
            )
        )

    try:
        document.pages.clear()
        db.flush()
        document.page_count = page_count
        document.pages.extend(new_page_models.values())
        db.commit()
        db.refresh(document)
        return document
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Database update failed while re-ingesting document %s.", document_id)
        raise
