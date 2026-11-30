# STASIS.ai — Frozen Architectural Baseline (Modular Monolith)

## 1. Architecture Style
STASIS.ai uses a **modular monolith with a layered backend**. This keeps deployment, testing, and debugging straightforward for Horizon 1 (the eight-week MVP) while maintaining strict separation between HTTP transport, domain services, and database persistence so Horizons 2 and 3 can expand cleanly.

## 2. Five Core Refinements
1. **API Versioning (`backend/app/api/v1/routes/`)**: Protects frontend contracts as new legal reasoning endpoints evolve across horizons.
2. **Database Models vs. Application Schemas (`db/models/` vs `schemas/`)**: SQLAlchemy persistence tables remain strictly decoupled from Pydantic API validation models.
3. **Domain-Driven Service Layer (`backend/app/services/`)**:
   - `ingestion/`: PyMuPDF extraction, page anchoring, and text normalization.
   - `extraction/`: Pydantic-validated structured legal claim extraction.
   - `retrieval/`: Hybrid BM25 + `pgvector` search with Reciprocal Rank Fusion (RRF).
   - `reasoning/`: Deterministic rules, NLI classification, and three-layer relationship logic.
   - `verification/`: Verbatim source substring checking and provenance gates.
   - `temporal/`: Publication date vs. commencement date (`daterange`) resolution.
4. **PostgreSQL-Backed Analysis Jobs (`workers/analysis_worker.py` + `db/models/analysis_job.py`)**: Asynchronous job creation and client polling without premature Redis/Celery infrastructure.
5. **Local File Storage (`storage/`)**: Uploaded PDFs live on local disk (gitignored) during development while SHA-256 checksums, metadata, and page chunks live in PostgreSQL.
