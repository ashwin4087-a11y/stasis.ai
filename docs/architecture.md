# STASIS.ai current architecture

## Runtime shape

STASIS.ai is a modular monolith, not a set of microservices.

```text
Browser
  React + TypeScript + Vite
       │ VITE_STASIS_API_BASE_URL
       ▼
  FastAPI /api/v1
       ├── Pydantic request/response validation
       ├── services: Gemini, ingestion, retrieval, claim extraction,
       │             policy audit, workflow, legal comparison
       ├── SQLAlchemy session and PostgreSQL
       │       ├── pgvector embeddings
       │       ├── generated PostgreSQL tsvector
       │       └── page text/chunk provenance
       └── local PDF storage during development
```

The root `npm run dev` command still launches Express (`server.ts`) on port
3000. Express mounts Vite's development middleware and retains the former four
Gemini API routes for rollback compatibility. The migrated UI uses the
FastAPI base URL and does not call those Express routes. The Express handlers
must remain until a real FastAPI-backed frontend workflow is verified; they
are transitional duplicate API code, not the intended backend.

## Backend modules

- `backend/app/api/v1/routes/`: versioned transport endpoints.
- `backend/app/core/`: configuration, database session/engine creation,
  logging, prompts, and API error boundaries.
- `backend/app/db/models/`: SQLAlchemy document/page/chunk persistence models.
- `backend/app/schemas/`: Pydantic request and response contracts.
- `backend/app/services/`: Gemini calls, source verification, PDF ingestion,
  embedding, retrieval, capability operations, and legal reasoning.
- `backend/alembic/`: explicit PostgreSQL/pgvector schema migration.
- `backend/tests/`: mocked API/service tests and PDF/retrieval/date tests.

There is no worker implementation. `POST /api/v1/analysis/jobs` and its
polling route return HTTP 501 rather than pretending to queue or complete work.
Claim and finding persistence/list routes also return HTTP 501.

## Implemented request paths

1. **PDF ingestion:** the upload route checks extension, PDF signature and
   configured size, extracts text with PyMuPDF, assigns one-based page
   references, recognizes section-like headings, chunks text, creates
   embeddings, writes the PDF under the configured local storage directory,
   and persists document metadata, extracted page text and chunks.
2. **Retrieval:** query embeddings are searched by cosine distance in pgvector.
   PostgreSQL full-text search supplies a second ranking. Reciprocal-rank
   fusion combines candidate ranks; a configured cross-encoder reranks the
   merged passages. The copilot sends only the selected passages to Gemini.
3. **Citation verification:** returned copilot quotations must match the
   selected chunk and stored extracted page text after whitespace
   normalization. Claim extraction quotations are checked against the
   submitted text. Policy excerpts are checked against the submitted policy.
4. **Legal comparison:** Gemini returns distinct semantic and legal
   relationship classifications. Python resolves supplied publication,
   commencement, effective-period, jurisdiction and as-of-date metadata.
   Effective periods use a half-open interval: `effective_from` is included
   and `effective_until` is excluded. Missing context yields uncertainty
   instead of a definite finding.
5. **Agent workflow:** one Gemini call receives retrieved evidence and returns
   a five-stage-shaped summary. It is explicitly reported as
   `single_model_call`; no autonomous agents, tool execution, independent
   verification stage, or human approval gate is implemented.

## Configuration and dependencies

`backend/.env.example` documents PostgreSQL, Gemini, model names, vector
dimension, retrieval limits, upload limits, storage path and CORS origins.
`backend/app/core/config.py` has no hardcoded database URL, API key, or model
name. The root `.env.example` configures the Vite API URL and transitional
Express fallback.

The current migration fixes vector width at 384, matching the example
Sentence Transformer. A different embedding dimension requires a coordinated
configuration change and database migration. Uploaded PDFs are stored on the
local filesystem; extracted pages, metadata, chunk text and embeddings are
stored in PostgreSQL.

## Operational boundaries

- `GET /health` checks process/configuration presence, not database readiness.
- `GET /api/v1/health` probes PostgreSQL and the pgvector extension.
- The application has not been exercised against a live PostgreSQL database,
  live Gemini key/model, or downloaded embedding/reranking model weights in
  this environment.
- The tests mock model and database behavior where external services are
  required. Passing tests do not establish production retrieval quality.
- Text-based PDFs only; OCR, user authentication/authorization, persisted
  analysis jobs, claims/findings, document deletion, and object storage are
  not implemented.
- `data/sample_corpus.json` and preloaded UI state remain illustrative
  frontend content and are not retrieved backend evidence.
