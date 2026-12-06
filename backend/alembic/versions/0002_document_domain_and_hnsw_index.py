"""Add persistent document domain column and switch vector index to HNSW.

Revision ID: 0002_domain_hnsw
Revises: 0001_documents
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_domain_hnsw"
down_revision = "0001_documents"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "documents",
        sa.Column(
            "domain",
            sa.String(length=32),
            nullable=False,
            server_default="legal",
        ),
    )
    op.create_check_constraint(
        "ck_documents_domain",
        "documents",
        "domain IN ('legal', 'academic')",
    )
    op.create_index("ix_documents_domain", "documents", ["domain"])

    op.drop_index("ix_document_chunks_embedding_cosine", table_name="document_chunks")
    op.create_index(
        "ix_document_chunks_embedding_cosine",
        "document_chunks",
        ["embedding"],
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
        postgresql_with={"m": 16, "ef_construction": 64},
    )


def downgrade() -> None:
    op.drop_index("ix_document_chunks_embedding_cosine", table_name="document_chunks")
    op.create_index(
        "ix_document_chunks_embedding_cosine",
        "document_chunks",
        ["embedding"],
        postgresql_using="ivfflat",
        postgresql_ops={"embedding": "vector_cosine_ops"},
        postgresql_with={"lists": 100},
    )

    op.drop_index("ix_documents_domain", table_name="documents")
    op.drop_constraint("ck_documents_domain", "documents", type_="check")
    op.drop_column("documents", "domain")
