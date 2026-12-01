# STASIS.ai

STASIS.ai is a React + Vite + TypeScript legal-research workspace with a
FastAPI application backend. It is an evidence-first prototype for Indian
labour and employment law, not a source of legal advice.

## Current architecture and status

- The frontend uses a shared API client and sends application requests to
  FastAPI at `VITE_STASIS_API_BASE_URL` (default
  `http://localhost:8000/api/v1`).
- FastAPI implements PDF ingestion, persisted document/chunk reads, hybrid
  retrieval, Gemini-backed copilot/claim extraction/policy audit/workflow, and
  date-aware provision comparison.
- PostgreSQL, pgvector, full-text search, Sentence Transformers, and Gemini
  are required to run the complete backend. They are configured through
  `backend/.env`; migrations are explicit and are not run at startup.
- The frontend `npm run dev` command still starts `server.ts`, an Express host
  that mounts Vite and retains the four former Gemini routes as a transition
  fallback. The frontend no longer calls those Express routes. Keep this
  fallback until a database-backed FastAPI integration is verified; it is not
  the intended application API.
- Static sample workspace content is illustrative and may be fictional.
  Treat only retrieved, source-verified backend evidence as evidence.

## Requirements

- Node.js and npm
- Python 3.11+
- PostgreSQL with permission to enable the `vector` extension
- A Gemini API key and a Gemini model name supported by that key
- Network access to download the configured embedding and reranking models
  the first time they are used

## Configure and run

Create the root environment file for Vite and the transitional Express host:

```powershell
Copy-Item .env.example .env
```

Set `VITE_STASIS_API_BASE_URL` if FastAPI is not at its default local URL.
`GEMINI_API_KEY` and `GEMINI_MODEL_NAME` in the root environment are only used
by the retained Express fallback.

Run the frontend development host:

```powershell
npm install
npm run dev
```

In another PowerShell terminal, configure and run FastAPI:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set DATABASE_URL, GEMINI_API_KEY, and GEMINI_MODEL_NAME in backend/.env.
python -m alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

`GET /health` checks that the API process is up. `GET /api/v1/health` also
probes the database and pgvector extension; it reports `degraded` until both
are available. An empty `DATABASE_URL` is allowed for startup and health
inspection, but database-backed routes will not work.

## Implemented API workflows

- Upload text-based PDFs. PyMuPDF stores page text and section-aware chunks;
  document metadata and vectors are persisted in PostgreSQL.
- Search combines pgvector cosine ranking and PostgreSQL keyword ranking using
  reciprocal-rank fusion, then reranks candidates with a cross-encoder.
- Copilot receives selected passages only. Its quotations are checked against
  both the retrieved chunk and persisted source-page text.
- Claim extraction validates its quote against the submitted source text.
- Policy audit validates returned excerpts against the submitted policy and
  requires one result per requested obligation. It is not a legal compliance
  determination.
- Provision comparison separates semantic from legal relationships and
  reports date/jurisdiction uncertainty. The workflow endpoint is one Gemini
  call, not five autonomous agents.

Persistent claim/finding lists and asynchronous analysis jobs are not
implemented and return HTTP 501. Scanned PDFs requiring OCR are rejected.
Embedding and reranking models are lazy-loaded; model downloads and live model
calls have not been verified in this environment.

## Validation

Run backend tests from `backend/`:

```powershell
python -m pytest
```

Frontend checks:

```powershell
npm run lint
npm run build
```

See [docs/migration-audit.md](docs/migration-audit.md) for the pre-change
baseline and verified migration status, [docs/architecture.md](docs/architecture.md)
for current components, [docs/api-design.md](docs/api-design.md) for endpoint
contracts, and [docs/database-schema.md](docs/database-schema.md) for the
PostgreSQL schema and migration boundaries.
