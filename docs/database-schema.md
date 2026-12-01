# PostgreSQL schema and persistence

The backend uses SQLAlchemy 2.x and Alembic. The current initial migration is
`backend/alembic/versions/0001_document_chunks.py`. It enables PostgreSQL's
`vector` extension and creates the tables below. Run
`python -m alembic upgrade head` from `backend/`; startup does not apply
migrations automatically.

## Tables

### `documents`

One row per ingested PDF. Stores a UUID-like ID, title, safe original filename,
SHA-256 checksum (unique), page count, local storage path, optional
jurisdiction/publication/commencement/effective dates, and creation time.
The PDF bytes remain on the configured local filesystem rather than in this
table.

### `document_pages`

Stores one row for each extracted one-based PDF page: document foreign key,
page number, and the original PyMuPDF-extracted page text. The
`(document_id, page_number)` pair is unique. This is the source text used by
the citation-verification gate.

### `document_chunks`

Stores each section-aware passage: page foreign key, one-based page number,
optional section reference, stable per-document chunk order, passage text,
embedding, and generated PostgreSQL `tsvector`.

- `embedding` is `vector(384)` and uses an IVFFlat cosine index.
- `search_vector` is a stored generated column using
  `to_tsvector('simple', content)` and has a GIN index.
- Cascading foreign keys remove a document's pages/chunks if deletion is
  implemented in a future API.

The migration and example settings both currently fix the embedding width at
384. Changing `EMBEDDING_DIMENSIONS` or the embedding model output width
requires a database migration and re-embedding stored chunks.

## Retrieval and temporal metadata

Semantic candidates use pgvector cosine distance. Keyword candidates use
PostgreSQL `plainto_tsquery('simple', ...)` and `ts_rank_cd`. Reciprocal-rank
fusion combines chunk IDs before a cross-encoder reranks the candidates.
These queries require the migrated PostgreSQL schema; they are not SQLite
compatible.

Date filters include rows with unknown metadata so the application can surface
uncertainty; the copilot prompt receives publication, commencement and
effective dates separately. Effective windows are interpreted as half-open:
`[effective_from, effective_until)`. The exclusive end boundary is enforced in
retrieval and legal comparison.

## Persistence not yet implemented

There are no stored claims, findings, policy audits, user accounts, or
analysis-job tables. Their listing/job API routes return HTTP 501. Uploaded
PDF bytes use local filesystem storage by default; production object storage,
retention/deletion workflows, backups, access control, and document encryption
at rest are outside the current implementation.

## Verification status

Alembic head and offline PostgreSQL DDL generation have been checked. The
migration has **not** been applied to a live PostgreSQL server, and live
pgvector or full-text queries have not been executed in this environment.
