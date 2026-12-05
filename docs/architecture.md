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
       ├── services: Ollama LLM, ingestion, retrieval, claim extraction,
       │             policy audit, workflow, legal comparison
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
  embedding, retrieval, capability operations, and legal reasoning.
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
   both the selected chunk (`evidenceIndex`) and stored extracted page text using
   whitespace-normalized matching (`find_verbatim_source_match`) and strict
   deterministic span extraction (`extract_supporting_verbatim_span` preserving
   numeric and negation guards). Responses failing verification fail closed with
   HTTP 502. Claim extraction and policy-audit excerpts remain checked against
   their caller-supplied texts.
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

## Configuration and dependencies

`backend/.env.example` documents PostgreSQL, local Ollama, model names, vector
dimension, retrieval limits, upload limits, storage path, optional API token, and
CORS origins. `backend/app/core/config.py` has no hardcoded database URL or
cloud API keys. The root `.env.example` configures `VITE_STASIS_API_BASE_URL`
and optional `VITE_STASIS_API_TOKEN`.

The current migration fixes vector width at 384, matching the example
Sentence Transformer. A different embedding dimension requires a coordinated
configuration change and database migration. Uploaded PDFs are stored on the
local filesystem; extracted pages, metadata, chunk text and embeddings are
stored in PostgreSQL.

## Operational boundaries, limitations, and architectural gaps

- `GET /health` checks process/configuration presence, not database readiness.
- `GET /api/v1/health` probes PostgreSQL and the pgvector extension. Both health
  endpoints remain public.
- **API authentication:** when `STASIS_API_TOKEN` is configured (non-empty), all
  `/api/v1/*` business routers require `X-Stasis-Api-Key` checked via constant-time
  `hmac.compare_digest` (`HTTP 401` on missing/invalid keys). Unconfigured local
  development (`STASIS_API_TOKEN=""`) stays backward-compatible without auth
  headers. Role-based access control (RBAC) and per-user accounts are not
  implemented.
- **Domain persistence gap:** `documents` (`DocumentModel`) does not store a
  `domain` column yet (schema preserved without migrations). Domain selection is
  request-scoped on `/documents/upload` and `/copilot/`, defaulting to `legal`.
  Pre-Phase-C documents retain their originally extracted `section_reference`
  values until re-ingested.
- **Domain applicability across capability routes:** `POST /api/v1/claims/extract`,
  `POST /api/v1/policy-audit/`, `POST /api/v1/findings/compare`, and
  `POST /api/v1/agent-workflow/` now run on local Ollama (`qwen2.5:3b`) via
  `generate_json` in `llm_service.py`, while their prompts/schemas remain
  legal-focused rather than driven by `DomainProfile`.
- **Unimplemented persistence endpoints (`HTTP 501`):** `GET /api/v1/claims/`,
  `GET /api/v1/findings/`, `POST /api/v1/analysis/jobs`, and
  `GET /api/v1/analysis/jobs/{job_id}` remain explicit 501 stubs (no background
  worker, job queue, or claim/finding tables).
- **Local model performance & reliability:** live Q1–Q5 verification on CPU with
  `qwen2.5:3b`, `all-MiniLM-L6-v2`, and `ms-marco-MiniLM-L-6-v2` established ~34s
  cold first-request latency (dominated by ~19s cold embedding load + ~11.8s
  generation) and ~9–14s warm latency (~8–11s Ollama generation, ~1–3.7s CPU
  reranking, <45ms pgvector+FTS SQL). `PRELOAD_LOCAL_MODELS=true` is opt-in to
  amortize startup load. Under strict fail-closed citation verification, the 3B
  local model can still intermittently trigger `HTTP 502` on dense tables or
  multi-passage index shifts rather than emitting unverified quotes.
- **3B model reasoning boundaries across secondary capabilities:** with `qwen2.5:3b`,
  claim extraction captures deadlines (`timeConstraint`) and verbatim quotes, though
  complex sentences can still fold conditions/exceptions or misplace passive subjects;
  multi-obligation policy auditing handles clear deadline conflicts well, yet can still
  miss subtle coverage-threshold directions (e.g., higher vs. lower applicability cutoffs),
  collide across unrelated clauses sharing identical durations, or trigger fail-closed
  `HTTP 502` when the model paraphrases a `policyExcerpt`.
- **Storage & ingestion boundaries:** text-based PDFs only (no OCR), local
  filesystem PDF storage (no object store), and no document deletion endpoint.
- `data/sample_corpus.json` and preloaded UI state remain illustrative
  frontend content and are not retrieved backend evidence.
