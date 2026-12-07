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
       ├── services: Ollama LLM, ingestion, retrieval, document comparison,
       │             claim extraction, policy audit, workflow, legal comparison
       ├── SQLAlchemy session and PostgreSQL
       │       ├── pgvector embeddings
       │       ├── generated PostgreSQL tsvector
       │       └── page text/chunk provenance
       └── local PDF storage during development
```

The root `npm run dev` command launches Vite directly (`vite`), serving the
React/TypeScript frontend against the FastAPI `/api/v1` backend. The former
transitional Express host (`server.ts`) has been retired.

## Backend modules

- `backend/app/api/v1/routes/`: versioned transport endpoints.
- `backend/app/core/`: configuration, domain profile registry (`domains.py`),
  security dependencies (`security.py`), database session/engine creation,
  logging, prompts, and API error boundaries.
- `backend/app/db/models/`: SQLAlchemy document/page/chunk persistence models.
- `backend/app/schemas/`: Pydantic request and response contracts.
- `backend/app/services/`: Ollama structured generation, source verification, PDF ingestion,
  embedding, retrieval, conservative document version resolution & passage diffing
  (`document_comparison.py`), capability operations, and legal reasoning.
- `backend/alembic/`: explicit PostgreSQL/pgvector schema migration.
- `backend/tests/`: mocked API/service tests and PDF/retrieval/date tests.

There is no worker implementation. `POST /api/v1/analysis/jobs` and its
polling route return HTTP 501 rather than pretending to queue or complete work.
Claim and finding persistence/list routes also return HTTP 501.

## Implemented request paths

1. **PDF ingestion:** the upload route checks extension, PDF signature and
   configured size, accepts an optional `domain` (`legal` default or `academic`),
   extracts text with PyMuPDF, assigns one-based page references, detects
   domain-appropriate section headings per chunk (`Section`/`Rule` for legal;
   `Abstract`, `Introduction`, `Conclusion`, `References`, `Appendix`, and
   numbered headings for academic), chunks text, creates embeddings, writes
   the PDF under the configured local storage directory, and persists document
   metadata, extracted page text and chunks.
2. **Retrieval:** query embeddings are searched by cosine distance in pgvector.
   PostgreSQL full-text search supplies a second ranking (`websearch_to_tsquery`
   with stop-word-aware `OR` expansion preserving legal negations and sections).
   Reciprocal-rank fusion combines candidate ranks; a configured cross-encoder
   reranks merged passages and filters below `RERANK_MIN_SCORE`. Retrieval
   supports optional `document_ids` filtering and domain-controlled temporal
   filtering (`as_of_date` enabled for `legal`, disabled for `academic`).
   Copilot sends only the selected passages to the configured local Ollama model.
3. **Citation verification:** returned copilot quotations are verified against
   both the selected chunk (`evidenceIndex` / same-page straddling chunks) and stored
   extracted page text using Unicode/whitespace-normalized matching
   (`find_verbatim_source_match`), deterministic span/segment recovery
   (`extract_supporting_verbatim_span` for clipped quotes and `extract_verified_segments`
   for multi-sentence or ellipsis-joined quotes), and `has_integrity_conflict` guards
   (numbers, negations, token loops, and cross-block mismatches). Hard integrity or
   schema failures fail closed with HTTP 502; benign misses trigger one diagnostic
   retry followed by `Partial citation verification` disclosure when other citations
   verify, or a grounded verification abstention fallback (`abstentionTriggered=true`).
   Claim extraction and policy-audit excerpts remain checked against their
   caller-supplied texts.
4. **Legal comparison:** Local Ollama returns distinct semantic and
   legal relationship classifications. Python resolves supplied publication,
   commencement, effective-period, jurisdiction and as-of-date metadata.
   Effective periods use a half-open interval: `effective_from` is included
   and `effective_until` is excluded. Missing context yields uncertainty
   instead of a definite finding.
5. **Agent workflow:** One local Ollama call receives retrieved
   evidence and returns a five-stage-shaped summary. It is explicitly reported as
   `single_model_call`; no autonomous agents, tool execution, independent
   verification stage, or human approval gate is implemented.
6. **Version resolution & indexed-passage comparison (`Comparison` → `Version Diff`):**
   `resolve_document_versions` conservatively groups uploaded PDFs sharing the same
   `domain` and normalized base family stem after stripping explicit trailing version
   or revision suffixes (`v1`, `rev2`, `(1)`), leaving standalone PDFs unlabeled
   (`Indexed PDF` in UI). `compare_document_versions` operates purely on persisted
   PostgreSQL chunks (`_load_ordered_chunks`), prioritizing exact text + exact
   section-reference 1-to-1 matching before proximity-ranked exact matches, using
   longest-increasing-subsequence (LIS) monotonicity to distinguish true chunk
   reordering from page/index shifts caused by insertions or deletions, classifying
   high-similarity modifications (`SequenceMatcher` + token Jaccard thresholds) with
   word-level `diffSegments`, and splitting uncertain matches into explicit removals
   and additions without LLM inference.

## Configuration and dependencies

`backend/.env.example` documents PostgreSQL, local Ollama, model names, vector
dimension, retrieval limits, upload limits, storage path, API token, and
CORS origins (including Vite dev `5173` and preview `4173` origins). `backend/app/core/config.py`
anchors `.env` loading to `backend/.env`, wraps `DATABASE_URL` and `STASIS_API_TOKEN` in
`SecretStr`, and has no hardcoded database URL or cloud API keys. The root `.env.example`
configures `VITE_STASIS_API_BASE_URL` and optional `VITE_STASIS_API_TOKEN`.

The current migrations fix vector width at 384, matching the example
Sentence Transformer. A different embedding dimension requires a coordinated
configuration change and database migration. Uploaded PDFs are stored on the
local filesystem; extracted pages, metadata, chunk text and embeddings are
stored in PostgreSQL.

## Operational boundaries, limitations, and architectural gaps

- `GET /health` returns a sanitized process liveness response without configuration flags.
- `GET /api/v1/health` probes PostgreSQL connectivity and pgvector readiness without
  disclosing PostgreSQL server version strings. Both health endpoints remain public.
- **API authentication:** when `STASIS_API_TOKEN` is configured, all
  `/api/v1/*` business routers require `X-Stasis-Api-Key` checked via constant-time
  `hmac.compare_digest` (`HTTP 401` on missing/invalid keys). Outside local development
  (`ENVIRONMENT` not in `development`/`dev`/`local`), `STASIS_API_TOKEN` is required
  and OpenAPI/Swagger routes are disabled. Role-based access control (RBAC) and per-user
  accounts are not implemented.
- **Domain persistence & isolation:** Alembic migration `0002_domain_hnsw` adds a
  persistent, indexed `domain` column (`legal` / `academic`, defaulting to `legal`) and
  replaces IVFFlat with an HNSW cosine index (`m=16`, `ef_construction=64`). Domain
  isolation is enforced across hybrid retrieval, Copilot, and scoped Agent Workflows.
- **Domain applicability across capability routes:** `POST /api/v1/claims/extract`,
  `POST /api/v1/policy-audit/`, and `POST /api/v1/findings/compare` remain legal-focused
  structured tools, while `POST /api/v1/copilot/` and `POST /api/v1/agent-workflow/`
  enforce `DomainProfile` and `documentIds` scoping.
- **Unimplemented persistence endpoints (`HTTP 501`):** `GET /api/v1/claims/`,
  `GET /api/v1/findings/`, `POST /api/v1/analysis/jobs`, and
  `GET /api/v1/analysis/jobs/{job_id}` remain explicit 501 stubs (no background
  worker, job queue, or claim/finding tables).
- **Local model performance & reliability:** live evaluation with `qwen2.5:3b`,
  `all-MiniLM-L6-v2`, and `ms-marco-MiniLM-L-6-v2` meets fail-closed grounding rules;
  larger local models improve multi-hop legal reasoning when hardware allows.
- **Storage & ingestion boundaries (no OCR):** text-based PDFs only — scanned or
  image-only PDFs lacking extractable text are rejected with `HTTP 422` during
  ingestion. Uploaded PDFs are written to local filesystem storage (with safe deletion
  via `DELETE /api/v1/documents/{document_id}` and read-only reconciliation via
  `GET /api/v1/documents/storage/reconciliation`).
- `src/data/indianLabourCorpus.ts` and preloaded sample UI state (`sampleCorpus`,
  `Sample pairs`, Legal Tools timelines, initial workflow trace preview) remain
  illustrative frontend fixtures explicitly separated from live PostgreSQL documents.
