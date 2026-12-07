# STASIS.ai

**Document-grounded research intelligence.**

STASIS.ai is a research workspace for legal and academic PDF documents. It helps users organise source material, retrieve relevant passages, ask questions, inspect citations, compare document versions, and carry out structured analysis across documents.

The product is built around a simple principle: **an answer is only useful when its supporting evidence can be inspected.** STASIS.ai is more than a general-purpose chatbot or PDF summariser; it combines document ingestion, hybrid retrieval, local language-model inference, strict source verification, and deterministic passage comparison in one research workflow.

## What it does

1. **Enter directly into the workspace (`Documents`)** to upload and organise PDFs across separate Legal and Academic research domains.
2. **Build searchable document collections** and scope research to selected material.
3. **Extract and index evidence** from text-based PDFs, retaining document, section, and page context while resolving conservative same-domain version lineage (`v1`, `v2`, … or standalone `Indexed PDF`).
4. **Retrieve relevant passages** using semantic and lexical search, followed by cross-encoder reranking.
5. **Ask questions with Research Copilot**, including multi-turn follow-ups, inspected citations, and grounded abstention.
6. **Compare provisions and document versions** via date-aware Provision Compare, Findings review, and deterministic **Version Diff** across versions of the same document family or distinct uploaded PDFs.
7. **Run structured legal tools** including Policy Audit, Claim Extraction, Temporal/Regulatory timelines, and scoped Agent Workflow.

## Core features

- **Documents & Collections (`GET/POST/DELETE /api/v1/documents/*`):** PDF upload, listing with conservative version lineage (`document_family`, `version_label`, `version_number`, `total_versions`, `previous_version_id`), chunk inspection, safe cascade deletion, and dry-run storage reconciliation.
- **Legal & Academic domain separation:** Isolated `DomainProfile` ingestion, retrieval, Copilot, and scoped workflows across `legal` and `academic` corpora.
- **Hybrid retrieval & reranking:** pgvector HNSW cosine similarity + PostgreSQL full-text search combined via reciprocal-rank fusion (`RRF`) and `ms-marco-MiniLM-L-6-v2` cross-encoder reranking.
- **Multi-turn Research Copilot (`POST /api/v1/copilot/`):** Local Ollama (`qwen2.5:3b`) generation with Unicode/math normalization, split-word/ligature/straddling-chunk matching, clipped-sentence and multi-segment quote verification, numeric/negation/token-loop integrity guards, benign-miss diagnostic retry with `Partial citation verification` disclosure or grounded verification abstention fallback, and fail-closed HTTP `502` on hard integrity or schema failures.
- **Version Diff & Indexed-Passage Comparison (`POST /api/v1/documents/compare`):** Deterministic, non-LLM alignment over persisted PostgreSQL chunks (prioritizing exact text + section matches, distinguishing true LIS chunk reordering from insertion/deletion page shifts, classifying `modified`, `added`, `removed`, `unchanged` via documented `SequenceMatcher` + token Jaccard thresholds, and rendering word-level diffs with exact `chunkId`, `pageNumber`, and `sectionReference` provenance).
- **Legal analysis workflows:** Provision comparison (`POST /api/v1/findings/compare` with half-open effective periods), Claim Extraction (`POST /api/v1/claims/extract`), Policy Audit (`POST /api/v1/policy-audit/`), Scoped Agent Workflow (`POST /api/v1/agent-workflow/`), and backend/database health diagnostics (`/health`, `/api/v1/health`).

Live uploaded PDFs are strictly separated in the workspace from illustrative sample items (`Sample corpus`, `Sample pairs`, Legal Tools timelines, and the initial workflow preview), which are explicitly labelled and must not be mistaken for results extracted from a user's documents.

## How it works

```mermaid
flowchart TD
    A[PDF upload] --> B[React frontend]
    B --> C[FastAPI backend]
    C --> D[PDF text extraction]
    D --> E[Chunking and metadata]
    E --> F[Embeddings and indexing]
    F --> G[(PostgreSQL + pgvector)]
    H[Research question] --> C
    C --> I[Hybrid retrieval]
    I --> J[Cross-encoder reranking]
    J --> K[Relevant source passages]
    K --> L[Ollama local LLM]
    L --> M[Citation verification]
    M --> N[Grounded answer and source links]
```

- **Ingestion:** PyMuPDF extracts text from text-based PDFs (no OCR) and the backend creates searchable chunks with page and section metadata.
- **Indexing:** Sentence Transformers creates embeddings (`all-MiniLM-L6-v2`); PostgreSQL stores document data and pgvector indexes vectors alongside PostgreSQL full-text search.
- **Retrieval:** Semantic and lexical results are combined through reciprocal-rank fusion and reranked.
- **Generation:** Retrieved evidence is passed to a locally hosted language model through Ollama (`qwen2.5:3b`).
- **Verification:** Copilot quotations and page references are verified against both the selected passage and extracted page text using Unicode/whitespace normalization, clipped-quote and multi-segment verification, and numeric/negation/loop integrity guards. Benign verification misses trigger diagnostic retry, partial verified-citation disclosure, or grounded abstention; unverified quotes are never emitted as verified citations.
- **Version comparison:** Conservative `(domain, family_key)` matching resolves explicit version lineage, and `POST /api/v1/documents/compare` deterministically diffs persisted PostgreSQL passages across versions or distinct documents without LLM calls.

Always inspect original sources before relying on generated research.

## Technology

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI |
| Database and migrations | PostgreSQL, SQLAlchemy, Alembic |
| Vector search | pgvector (HNSW cosine index) |
| PDF processing | PyMuPDF |
| Embeddings | Sentence Transformers (`all-MiniLM-L6-v2`) |
| Reranking | Cross-encoder reranker (`ms-marco-MiniLM-L-6-v2`) |
| Local inference | Ollama |
| Tested local model | Qwen 2.5 3B (`qwen2.5:3b`) |

## Repository structure

```text
stasis.ai/
├── backend/
│   ├── alembic/          # Database migrations
│   ├── app/
│   │   ├── api/          # API routes
│   │   ├── core/         # Configuration, domain profiles, and security
│   │   ├── db/           # Database models and access
│   │   └── services/     # Ingestion, retrieval, version diffing, and AI workflows
│   └── tests/            # Backend tests
├── docs/                 # Architecture, API, database, and evaluation docs
├── public/               # Static frontend assets
├── src/
│   ├── components/       # Workspace screens, Version Diff, Citation Inspector, and UI components
│   ├── lib/              # API client, citation state, and version lookup utilities
│   ├── providers/        # Application providers
│   ├── styles/           # Forest Green × Sand Beige × Warm Ivory theme tokens
│   └── types/            # TypeScript types
├── index.html
├── package.json
└── vite.config.ts
```

## Run locally

The frontend and backend run separately. PostgreSQL with the `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector;` in your configured database) and Ollama must be available.

### Prerequisites

- Node.js and npm
- Python 3.11+
- PostgreSQL with pgvector
- Ollama
- The configured local model (the tested setup used `qwen2.5:3b`)

### 1. Backend

From the repository root:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Configure `DATABASE_URL` (for example `postgresql+psycopg://username:password@localhost:5432/stasis`; bare `postgresql://` URLs are also normalized to the `psycopg` v3 dialect), Ollama settings, `STASIS_API_TOKEN` (required outside `ENVIRONMENT=development`), and other values using `backend/.env.example` as the reference. Do not commit populated environment files.

Ensure your PostgreSQL database has the `pgvector` extension available (`CREATE EXTENSION IF NOT EXISTS vector;`), then apply migrations before starting FastAPI:

```powershell
python -m alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

The API is available at `http://localhost:8000` by default.

### 2. Ollama

Install and start Ollama, then pull the model used in the tested setup:

```bash
ollama pull qwen2.5:3b
```

Keep Ollama running and ensure the backend can reach it.

### 3. Frontend

From the repository root:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Configure `VITE_STASIS_API_BASE_URL` (default `http://localhost:8000/api/v1`) and any required frontend settings using the root `.env.example`. Open the local URL printed by Vite (`http://localhost:5173`).

**Security note:** values bundled into frontend environment variables (`VITE_*`) are visible in the browser. Never put production secrets or `STASIS_API_TOKEN` in frontend build variables; for production, serve `dist/` and proxy `/api/v1/*` behind a same-origin TLS reverse proxy as documented in [docs/deployment.md](docs/deployment.md).

## Tests and build

From the repository root:

```bash
npm run lint
npx tsx --test src/lib/api.test.ts src/lib/copilotCitationState.test.ts
npm run build
```

The `lint` script currently runs TypeScript checking (`tsc --noEmit`); ESLint is not configured. Using `npx tsx --test` ensures TypeScript frontend tests run consistently across Node versions without depending on native Node TypeScript execution support.

Run backend tests from the `backend` directory:

```bash
python -m pytest
```

The latest verified automated run passed **184 backend tests** (`pytest`) and **15 frontend unit tests** (`npx tsx --test`). These automated suites isolate database/Ollama/fetch boundaries with test doubles, while end-to-end verification exercises PostgreSQL (`pgvector`), Ollama (`qwen2.5:3b`), FastAPI, and Vite together; neither proves every possible research scenario has been evaluated.

## Limitations and transparency

- **Scanned PDFs (no OCR):** OCR for image-only or scanned documents is not implemented; uploads lacking extractable text are rejected with `HTTP 422`.
- **Authentication:** The current implementation uses a single shared API token (`X-Stasis-Api-Key`). It does not provide individual user accounts, role-based access control, or multi-tenant isolation.
- **Persistence gaps:** Stored claim listing (`GET /api/v1/claims/`), finding listing (`GET /api/v1/findings/`), and asynchronous job routes (`/api/v1/analysis/jobs`) return explicit `HTTP 501 Not Implemented` stubs.
- **Illustrative data:** Sample corpus entries (`Sample corpus`, `Sample pairs`), Legal Tools Temporal/Regulatory timelines, and the initial illustrative Workflow Trace preview are demonstration fixtures separated from live PostgreSQL evidence.
- **Model limitations:** Smaller local models (`qwen2.5:3b`) can make reasoning mistakes, omit context, or produce citations that trigger verification retries, partial citation disclosure, grounded verification abstention, or fail-closed `HTTP 502` validation rejections. Verification and abstention reduce risk but do not guarantee correctness.
- **Legal evaluation:** A dedicated live evaluation against a representative statutory legal PDF corpus has not yet been completed (while live academic verification uses `test-documents/attention-is-all-you-need.pdf`).
- **Corpus scope:** Current ingestion targets text-based PDFs; document quality and extraction structure affect retrieval quality.

STASIS.ai is a research aid, not a legal authority or a substitute for professional legal judgment. Verify important propositions against the original legislation, case law, policy, or other primary source.

## Further documentation

See [docs/deployment.md](docs/deployment.md), [docs/architecture.md](docs/architecture.md), [docs/api-design.md](docs/api-design.md), [docs/database-schema.md](docs/database-schema.md), and [docs/evaluation-methodology.md](docs/evaluation-methodology.md) for implementation and production deployment details.
