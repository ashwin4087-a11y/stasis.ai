"""Database models for legal provisions and searchable chunks."""

from typing import Optional
from sqlalchemy import String, Integer, Text, Date, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class ProvisionModel(Base):
    """SQLAlchemy model for legal provisions with separate publication, commencement, and effective dates."""

    __tablename__ = "provisions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    document_id: Mapped[str] = mapped_column(String(64), index=True)
    document_title: Mapped[str] = mapped_column(String(512))
    document_type: Mapped[str] = mapped_column(String(64), default="Act")
    document_version: Mapped[str] = mapped_column(String(64), default="1.0")
    issuing_authority: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    enabling_authority: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    amends_provision_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    section: Mapped[str] = mapped_column(String(128))
    page: Mapped[int] = mapped_column(Integer)
    exact_text: Mapped[str] = mapped_column(Text)
    publication_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    commencement_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    effective_from: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    effective_until: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    jurisdiction: Mapped[str] = mapped_column(String(128))


class DocumentChunkModel(Base):
    """Searchable section-aware chunks indexed for PostgreSQL full-text keyword search and pgvector similarity."""

    __tablename__ = "document_chunks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    provision_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("provisions.id", ondelete="CASCADE"), index=True
    )
    chunk_text: Mapped[str] = mapped_column(Text)
