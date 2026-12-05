# STASIS.ai Backend Migration Audit

Audit date: 2026-11-30

This document records the repository state before backend migration changes.
It describes implementation found in source, not the intended architecture.

## Existing architecture

- The React/TypeScript application is built by Vite. `npm run dev` starts
  `tsx server.ts`, which embeds Vite middleware in an Express application on
  port 3000. `npm run build` runs `vite build`; `npm run preview` runs Vite's
  standalone preview server.
- Express serves the SPA and implements all four AI operations currently
  called by the frontend. It uses `@google/genai` and a `GEMINI_API_KEY`
  environment variable.
- FastAPI is a separate application started with Uvicorn on port 8000 per the
  README. It mounts `/api/v1` routes and has separate root and versioned health
  endpoints. The frontend does not call FastAPI.
- PostgreSQL/SQLAlchemy configuration, SQLAlchemy models, copilot schemas,
  and a copilot prompt exist, but no Alembic setup, migration files, schema
  creation, or functional persistence/retrieval pipeline was found.
- The only backend test module is `backend/tests/test_health.py`.

## Express endpoints and frontend dependencies

All four routes are `POST /api/stasis/...` endpoints in `server.ts`. Each
constructs the Gemini client from `GEMINI_API_KEY`, makes one Gemini
`generateContent` call, parses JSON, and returns it. Errors are logged and
returned with status 500.

| Express endpoint | Frontend caller | Request data supplied by frontend | Returned data consumed by UI |
| --- | --- | --- | --- |
| `/api/stasis/copilot` | `src/components/CopilotAndAgentsView.tsx` | Query, assumed date, full in-memory corpus context, recent conversation history | Assumed date, abstention flag, direct summary, contextual inference, citations, verification notice |
| `/api/stasis/extract-claim` | `src/components/DocumentIntelligenceView.tsx` | Document title, section, page, raw text, jurisdiction | Structured claim fields, quote, `verbatimVerified` |
| `/api/stasis/policy-audit` | `src/components/RegulatoryTemporalObligationsView.tsx` | Policy text and obligations | Per-obligation status, policy excerpt, gap explanation |
| `/api/stasis/agent-workflow` | `src/components/CopilotAndAgentsView.tsx` | Research objective and full in-memory corpus | Five named stage summaries and tool labels |

These are relative same-origin URLs. Their working development/production
origin is the Express server. `vite.config.ts` does not proxy to port 8000.

## FastAPI endpoints and implementation status

| Endpoint | Current behavior | Status |
| --- | --- | --- |
| `GET /health` | Returns fixed service/version/horizon values and whether the configured database URL is nonempty | Health response; does not check database connectivity |
| `GET /api/v1/health` | Runs `SELECT version()` and includes a connection result plus a static list of services | Database probe; response status remains `"ok"` even if the probe fails |
| `GET /api/v1/documents/` | Returns an empty list | Placeholder |
| `POST /api/v1/analysis/jobs` | Returns a fixed job ID and queued status | Placeholder; no job is stored or enqueued |
| `GET /api/v1/analysis/jobs/{job_id}` | Returns completed status and a fixed list of stages | Placeholder; does not look up the ID |
| `GET /api/v1/claims/` | Returns an empty list | Placeholder |
| `GET /api/v1/findings/` | Returns an empty list | Placeholder |

No FastAPI route currently handles copilot queries, claim extraction, policy
audits, agent workflows, document uploads, or retrieval. The declared API
services in the health response are not implemented service modules.

## Backend building blocks and gaps

- `backend/app/core/config.py`: Pydantic Settings for database, storage,
  Gemini, retrieval, and CORS values. The default database URL is a
  development placeholder; the model name currently has a hardcoded default.
- `backend/app/core/database.py`: SQLAlchemy engine/session helper and a
  PostgreSQL connection probe. No route uses the session dependency.
- `backend/app/models/provision.py`: provision and document-chunk SQLAlchemy
  models, defined under `backend/app/models/`, not the planned `db/models/`.
  The chunk model has no embedding or full-text search column.
- `backend/app/schemas/copilot.py`: request/output schemas for a proposed
  grounded copilot flow. They are not connected to a route or service.
- `backend/app/core/prompts.py`: a proposed grounded-research system prompt;
  no service uses it.
- `backend/app/core/logging.py`: basic console logging setup.
- `backend/requirements.txt`: includes FastAPI, SQLAlchemy, Alembic, psycopg,
  pgvector, PyMuPDF, Google GenAI, and test dependencies. It does not include
  Sentence Transformers or a cross-encoder package.
- No Alembic configuration, versioned migration, worker, ingestion,
  extraction, retrieval, reasoning, verification, or model service files were
  present at audit time.

## Duplication, obsolete paths, and retention

- The four active Gemini capabilities exist only in Express. FastAPI's empty
  claims list and unused copilot schema/prompt are scaffolding, not duplicate
  implementations.
- Express is both the current frontend server and the active application API;
  it is not merely a development proxy.
- FastAPI is a separate scaffold and is not on the frontend request path.
- Retain Express endpoints until the frontend has switched to equivalent,
  tested FastAPI endpoints. Retain the frontend components, visual assets,
  and the reusable backend configuration/schema/model groundwork while
  implementation details are verified.
- The architecture document describes planned services and storage that were
  not implemented. It must not be used as evidence that those capabilities
  currently work.

## Migration dependencies

1. Define validated FastAPI request/response contracts compatible with each
   frontend workflow.
2. Move Gemini access, output validation, error handling, and exact source
   verification into backend services and test them without live Gemini calls.
3. Implement storage, migrations, PDF extraction, chunking, embeddings,
   hybrid retrieval, reranking, and provenance verification before claiming
   persistent RAG is available.
4. Provide a document-ingestion path for frontend corpus documents before
   switching copilot and workflow requests away from their current in-memory
   corpus input.
5. Add a frontend API client/base URL and CORS configuration, then verify the
   frontend-to-FastAPI path before removing Express API handlers.
6. Preserve Express/static serving or replace it with Vite only after the
   frontend migration is verified.

## Known bugs and risks

- Claim extraction sets `verbatimVerified` true either when the normalized
  quote occurs in the normalized input **or when the quote is longer than 15
  characters**. Length is not evidence that the quote exists in the source.
- The agent workflow is one Gemini model call that returns a five-stage-shaped
  object. The code does not execute five autonomous agents, tools, or an
  actual human-approval gate.
- The Express copilot receives the entire corpus from the frontend and embeds
  it in the Gemini prompt; there is no retrieval step.
- Express's Gemini model identifier is hardcoded in `server.ts`. FastAPI has a
  separately configured, hardcoded default model identifier.
- `POST /api/v1/health`-equivalent `GET /api/v1/health` reports a database
  failure in the body but still reports overall status `"ok"`.
- API handlers accept unvalidated arbitrary JSON and parse model output
  directly. Frontend errors rely on response JSON containing an `error` field.
- The backend schemas describe a safer citation-verification workflow, but
  that workflow is not connected to the active Express copilot.
- `npm run clean` uses Unix `rm -rf`, which is not portable to the documented
  Windows environment.
- Existing tracked repository contents include no frontend API client,
  database migration, persistent document upload pipeline, or backend service
  implementation. The worktree also contained pre-existing untracked
  `frontend/` and `public/assets/stasis-logo-bg.png`; these were not modified.

## Baseline checks (before implementation)

- `npm run build`: passed. Vite emitted a config-loader warning about
  `__dirname` and a chunk-size warning for the 1.26 MB JavaScript bundle.
- `npm run lint`: passed (`tsc --noEmit`).
- `python -m pytest` from repository root: collection failed because
  `app.main` is not importable from that working directory.
- `python -m pytest` from `backend/`: passed, 2 tests. Warnings included
  Pydantic's deprecated class-based settings configuration and Starlette's
  `httpx` test-client deprecation.
- No frontend test script or frontend test suite is declared in
  `package.json`.

## Migration implementation status (2026-11-30)

The initial audit above is intentionally preserved as the pre-change baseline.
The following implementation has since been added:

- The frontend's four former Express API calls now use a shared client at
  `src/lib/api.ts` and target FastAPI using
  `VITE_STASIS_API_BASE_URL`. PDF upload and persisted-document reload are
  connected to FastAPI; stored chunk passages can be loaded on selection.
- FastAPI now implements `POST /copilot/`, `POST /claims/extract`,
  `POST /policy-audit/`, `POST /agent-workflow/`, and `POST /findings/compare`.
  Gemini operations are in services with Pydantic contracts and explicit
  provider/output errors. The workflow is explicitly one model call.
- Claim, copilot and policy quotations/excerpts are checked against source
  text. Copilot retrieval is server-side and only selected evidence is passed
  to Gemini.
- PDF upload validates type and size, extracts page text with PyMuPDF,
  recognizes section headings, chunks text, generates configured embeddings,
  writes PDF bytes to local storage, and persists page/source/chunk data.
- Retrieval code combines PostgreSQL pgvector cosine results and PostgreSQL
  full-text results using reciprocal-rank fusion, then applies a configured
  cross-encoder. This pipeline is implemented but has not been exercised on
  a live database or with downloaded embedding/reranking models.
- Added SQLAlchemy document/page/chunk models, Alembic configuration and the
  initial PostgreSQL/pgvector migration. Offline DDL generation passed; no
  migration has been applied to a live database.
- Legal comparison keeps semantic and legal relationships distinct, applies
  temporal/jurisdiction rules, uses half-open effective periods, and returns
  uncertainty when evidence/context is missing.
- Persistent claim/finding lists and analysis-job create/poll routes now
  return HTTP 501. They no longer present empty/fixed success-shaped
  placeholders.
- README, architecture, API and database documentation now describe the
  current implementation and its unverified boundaries.

### Current verified checks

- Backend: `python -m pytest` from `backend/` — 25 tests passed, with one
  Starlette/httpx deprecation warning. The suite uses mocks for Gemini and
  database-dependent behavior; it does not prove live service integration.
- Frontend: `npm run lint` passed (`tsc --noEmit`).
- Frontend: `npm run build` passed. Vite still reports the existing
  `__dirname` config-loader warning and large JavaScript chunk warning.
- FastAPI `GET /health` returned HTTP 200 with
  `database_configured: false`. `GET /api/v1/health` returned `degraded`
  because no `DATABASE_URL` is configured.
- The frontend landing page loaded through the existing port-3000 Express/Vite
  development host. A database-backed API workflow could not be completed.
- Alembic head and offline PostgreSQL DDL generation were previously verified.

### Remaining migration dependencies and risks

- No PostgreSQL service/database, Gemini key/model, or embedding/reranker
  model weights were available. Live upload, retrieval, model responses,
  cross-origin browser requests, and end-to-end UI workflows remain unverified.
- Do not remove the Express Gemini handlers yet. The frontend is wired to
  FastAPI, but successful database-backed calls from the UI have not been
  demonstrated. Express still serves Vite on port 3000 and the fallback
  handlers remain transitional duplicate functionality.
- No OCR, worker/job queue, persistent claims/findings, user authentication,
  production object storage, document deletion, or live performance testing.
- The root test invocation still requires running from `backend/` because
  imports are rooted at that directory.
- The editor's selected Pylance interpreter does not have the backend
  dependencies installed, so its missing-import diagnostics are not a valid
  reflection of the Python 3.11 terminal environment; terminal pytest is the
  verified test evidence.

## Fully local completion status (2026-12-04)

- The historical audit above records the earlier migration snapshot.
- `server.ts`, `backend/app/services/gemini.py`, `google-genai`, `@google/genai`,
  `GEMINI_API_KEY`, `GEMINI_MODEL_NAME`, and `APP_URL` have now been removed.
- `npm run dev` runs Vite directly, and all backend LLM capabilities (`copilot`,
  `copilot/generate`, `claims/extract`, `policy-audit`, `findings/compare`, and
  `agent-workflow`) use local Ollama (`qwen2.5:3b`) with local Sentence Transformers
  and PostgreSQL/pgvector.
