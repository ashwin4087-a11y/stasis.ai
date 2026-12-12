# STASIS.ai

**Evidence-grounded research intelligence for legal and academic documents.**

STASIS.ai is a document intelligence platform built around the **Architecture of Evidence**: *an AI-generated claim is only useful when every quotation, page reference, and inference can be traced directly back to verified primary text—and when missing or conflicting evidence triggers grounded abstention instead of hallucination.*

Unlike generic chatbots or black-box PDF summarizers, STASIS.ai combines deterministic PyMuPDF ingestion, PostgreSQL + `pgvector` hybrid retrieval, cross-encoder reranking, local LLM inference via Ollama (`qwen2.5:3b`), strict post-generation quotation verification, deterministic document version diffing, and a hardened read-only **Public Evaluator Mode**.

---

## Problem Statement & Architecture of Evidence

Legal researchers, compliance teams, and policy analysts frequently need to compare evolving legislation, track staggered commencement dates, and verify answers across multi-page PDFs. Standard LLM wrappers fail in high-stakes research for three structural reasons:

1. **Unverified citations:** Models paraphrase quotes, swap numbers or negations, or cite page numbers that do not contain the claim.
2. **Temporal blindness:** Acts may receive assent years before specific sections commence or repeal legacy statutes.
3. **Opaque diffs:** Asking an LLM to "compare two PDFs" misses silent renumbering, subtle word edits, and chunk-level reordering.

**STASIS.ai addresses each boundary deterministically:**

- Every ingested page is persisted verbatim in `document_pages` alongside normalized section-aware passages in `document_chunks`.
- Every non-abstaining Research Copilot citation must pass `source_verification.py` against both the retrieved passage and stored page text (folding ligatures, soft hyphens, and PDF line-wrap splits while enforcing numeric, negation, and token-loop integrity guards).
- Recoverable misses trigger one diagnostic retry, explicit partial-verification disclosure, or grounded abstention (`abstentionTriggered: true`); hard integrity/schema failures fail closed with `HTTP 502`.
- Document version comparison (`POST /api/v1/documents/compare`) runs **without LLM inference**, aligning PostgreSQL chunks deterministically with Longest Increasing Subsequence (LIS) reorder detection and word-level diffs.

---

## Key Features

- **Workspace & Domain Isolation (`legal` & `academic`):** Separate ingestion heading detectors, retrieval domain profiles, Copilot system prompts, and temporal filtering across legal and academic PDFs.
- **Hybrid Semantic + Lexical Retrieval & Reranking:** Combines `pgvector` HNSW cosine distance (`sentence-transformers/all-MiniLM-L6-v2`, 384 dims) with PostgreSQL `websearch_to_tsquery('simple', ...)` full-text search via Reciprocal Rank Fusion (`RRF_K=60`), followed by `cross-encoder/ms-marco-MiniLM-L-6-v2` reranking (`RERANK_MIN_SCORE=-8.5`).
- **Temporal Legal Filtering (`assumedDate`):** Evaluates half-open effective windows (`effective_from <= assumedDate < effective_until`) alongside inclusive `publication_date` and `commencement_date` checks while retaining rows with unknown metadata so uncertainty is surfaced.
- **Evidence-Grounded Research Copilot (`POST /api/v1/copilot/`):** Multi-turn research assistant with inline clickable citations, expandable Citation Inspector source passages, and fail-closed verification notices.
- **Deterministic Version Diff (`POST /api/v1/documents/compare`):** Conservative same-domain family lineage resolution (`v1`, `v2`, … vs standalone `Indexed PDF`), exact + similarity matching (`SequenceMatcher` + token Jaccard), LIS reorder detection, and word-level `diffSegments`.
- **Legal Analysis Tools (Private Dev / Full Workspace):** Statutory Provision Compare (`POST /api/v1/findings/compare`), Claim Extraction (`POST /api/v1/claims/extract`), Policy Audit (`POST /api/v1/policy-audit/`), and Scoped Single-Call Agent Workflow (`POST /api/v1/agent-workflow/`).
- **Hardened Public Evaluator Mode (`STASIS_EVALUATOR_MODE=true`):** Serves the built frontend and read-only API on `127.0.0.1:8001` (`--workers 1`) behind Tailscale Funnel with shared password `scrypt` authentication, signed `HttpOnly; Secure; SameSite=strict` session cookies, default-deny route allowlisting, per-IP and global rate limiting, Copilot concurrency semaphore (`1`), strict `style-src 'self'` CSP, disabled OpenAPI/Swagger, and a `SELECT`-only PostgreSQL role (`stasis_evaluator_ro`) connected strictly to an isolated `stasis_demo` database.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, `@phosphor-icons/react` |
| Design Language | Forest Green (`#123D32`) × Sand Beige (`#E8DDC5`) × Warm Ivory (`#F5F1E8`) |
| Backend | Python 3.11+, FastAPI, Uvicorn, Pydantic v2 (`pydantic-settings`), SQLAlchemy 2.x, Alembic |
| Database & Search | PostgreSQL 18, `pgvector` (HNSW cosine index, `vector(384)`), PostgreSQL `TSVECTOR` + GIN index |
| PDF Processing | PyMuPDF (`fitz`) text extraction (text-based PDFs; no OCR) |
| Embeddings & Reranking | `sentence-transformers/all-MiniLM-L6-v2` (384 dims), `cross-encoder/ms-marco-MiniLM-L-6-v2` |
| Local LLM | Ollama (`/api/generate` with JSON schema `format`), tested with `qwen2.5:3b` |
| Public/Private Ingress | Tailscale Serve (`:443` tailnet-only dev UI) & Tailscale Funnel (`:8443` public evaluator → `127.0.0.1:8001`) |
| Testing | `pytest`, `tsx --test`, TypeScript `tsc --noEmit`, `scripts/evaluator_smoke.ps1` |

---

## System Architecture Overview

```mermaid
flowchart LR
    U[Browser / External Evaluator] -->|HTTPS| TF[Tailscale Funnel :8443]
    TF -->|Loopback HTTP| API[FastAPI App 127.0.0.1:8001 / :8000]
    API --> AUTH[Evaluator Middleware & Auth]
    API --> ING[PyMuPDF Ingestion & Chunker]
    API --> RET[Hybrid Retrieval + RRF + Reranker]
    API --> VER[Citation Verifier & Integrity Guards]
    API --> CMP[Deterministic Version Diff]
    RET --> PG[(PostgreSQL + pgvector + FTS)]
    ING --> PG
    ING --> FS[(Local PDF Storage)]
    RET --> OL[Ollama qwen2.5:3b 127.0.0.1:11434]
    VER -->|Verified Citations / Abstention| API
```

See [docs/architecture.md](docs/architecture.md) for all eight detailed system diagrams covering ingestion, query lifecycle, hybrid retrieval/RRF/reranking, citation verification, version diffing, evaluator authentication, and database architecture.

---

## Core Workflows

### 1. PDF Ingestion Pipeline (`backend/app/services/ingestion.py`)
1. Validates `.pdf` extension, `%PDF-` signature, sanitized filename (`<= 512` chars, no null/control chars), `MAX_UPLOAD_SIZE_MB` (`25 MB` default), extractable text (`HTTP 422` if empty/password-protected), and unique SHA-256 checksum (`HTTP 409` on duplicate).
2. Extracts text page-by-page using PyMuPDF (`fitz`), retaining raw `source_text` in `document_pages`.
3. Applies domain-specific heading detection (`Section`/`Rule`/`Clause` for `legal`; `Abstract`/`Introduction`/numbered/Roman headings for `academic`) and splits passages within `MAX_CHUNK_CHARS` (`1600` chars).
4. Generates 384-dimensional normalized embeddings via `all-MiniLM-L6-v2` (`embeddings.py`), writes the PDF binary under `STORAGE_DIR` (or `storage_demo/` for evaluator mode), and commits `documents`, `document_pages`, and `document_chunks` atomically (rolling back stored file bytes on DB failure).

### 2. Hybrid Retrieval, RRF, and Cross-Encoder Reranking (`backend/app/services/retrieval.py`)
1. Encodes the query with `all-MiniLM-L6-v2` and runs top-`RETRIEVAL_CANDIDATES` (`30`) cosine distance search filtered by `domain`, optional `document_ids`, `SEMANTIC_DISTANCE_THRESHOLD` (`0.80`), and (for `legal` domain) temporal `assumedDate` bounds.
2. Builds a stop-word-aware lexical query (`OR` disjunction preserving legal negations and dotted section references) via PostgreSQL `websearch_to_tsquery('simple', ...)` and ranks candidates using `ts_rank_cd`.
3. Fuses vector and lexical ranks using Reciprocal Rank Fusion: $\text{score}(d) = \sum \frac{1}{k + \text{rank}(d)}$ with `RRF_K=60`.
4. Scores fused passages with `cross-encoder/ms-marco-MiniLM-L-6-v2`, drops passages below `RERANK_MIN_SCORE` (`-8.5`), selects up to `TOP_K_PROVISIONS` (`6`) passages (capping single-document dominance at 4 passages when multiple documents qualify), and expands single-chunk neighbor context when passages sit on the same page.

### 3. Citation Verification & Source Traceability (`backend/app/services/copilot.py`, `source_verification.py`)
1. Sends only retrieved evidence blocks `[1..k]` to Ollama (`OLLAMA_MODEL=qwen2.5:3b`, `temperature=0.0`, `seed=42`, structured JSON schema). Zero evidence short-circuits directly to grounded abstention without an LLM call.
2. Verifies every cited `evidenceIndex` and `verbatimQuote` against both the cited chunk (including same-page combined chunks) and the original extracted PDF page in `document_pages`:
   - Pass 1: exact whitespace match and character projection (Unicode quotes/dashes/Greek math/ligatures `ﬀ ﬁ ﬂ ﬃ ﬄ` and compound hyphen folding).
   - Pass 2: broken PDF line-wrap hyphen folding (e.g., `multi-\nplicative` → `multiplicative`).
   - Pass 3: deterministic window extraction (`extract_supporting_verbatim_span`) for clipped sentences and multi-segment extraction (`extract_verified_segments`) for ellipsis/multi-sentence quotes.
3. Enforces integrity checks (`has_integrity_conflict`): rejects altered numbers, swapped/invented negations, and low-diversity token loops. Hard integrity/schema violations fail closed with `HTTP 502`; benign misses trigger one diagnostic retry, preserving verified citations with `Partial citation verification` disclosure or falling back to grounded abstention.

### 4. Document Comparison (`backend/app/services/document_comparison.py`)
1. Groups same-domain PDFs sharing a stripped family stem + explicit version suffix (`v1`, `v2`, `rev2`, `(1)`) via `resolve_document_versions`.
2. Loads persisted `document_chunks` for `baseDocumentId` and `targetDocumentId` without invoking an LLM.
3. Matches identical chunks (`exact text + same section_reference`, then proximity-ranked exact text), flags genuine positional permutations via Longest Increasing Subsequence (LIS) while distinguishing page shifts from insertions/deletions, pairs high-similarity revisions (`SequenceMatcher >= 0.56` or token Jaccard `>= 0.42`, relaxed slightly within matching sections), and computes word-level `diffSegments` (`equal`, `remove`, `add`).

### 5. Database & Security Architecture
- **PostgreSQL Schema ([database-schema.md](docs/database-schema.md)):** Three relational tables (`documents`, `document_pages`, `document_chunks`) managed via Alembic migrations `0001_document_chunks` and `0002_document_domain_and_hnsw_index`. `document_chunks` stores `embedding vector(384)` with HNSW cosine index (`m=16`, `ef_construction=64`) and generated `TSVECTOR` (`search_vector`) with a GIN index.
- **PostgreSQL Hardening:** Local host binds strictly to loopback (`listen_addresses = 'localhost'`, `127.0.0.1/32` & `::1/128` using `scram-sha-256`).
- **Private Dev Auth:** Optional `X-Stasis-Api-Key` (`STASIS_API_TOKEN`, required when `ENVIRONMENT` is not `development`/`dev`/`local`) with `/docs`, `/redoc`, and `/api/v1/openapi.json` disabled outside development.
- **Public Evaluator Mode (`STASIS_EVALUATOR_MODE=true`):**
  - Enforces minimum 20-char shared password (`scrypt` hash or constant-time compare), minimum 32-char HMAC `STASIS_EVALUATOR_SESSION_SECRET`, and a distinct `STASIS_EVALUATOR_DATABASE_URL` connected as `stasis_evaluator_ro` (`SELECT`-only).
  - Default-deny `EvaluatorSecurityMiddleware`: unauthenticated requests return `401`; non-read routes (upload, delete, storage reconciliation, `findings/compare`, `analysis`, `claims`, `policy-audit`, `agent-workflow`, `/copilot/generate`, `/docs`, `/openapi.json`, `/redoc`) return `403`.
  - CSRF header/JSON enforcement, sliding idle + absolute session expiry, login rate limit (`5` failures/IP per 300s + `20` global failure cap), Copilot rate limit (`12` req/IP per 300s) + concurrency semaphore (`1`) + `90s` timeout, and strict CSP (`style-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'`, `X-Robots-Tag: noindex`).

---

## Repository Structure

```text
stasis.ai/
├── backend/
│   ├── alembic/versions/     # 0001_document_chunks.py, 0002_document_domain_and_hnsw_index.py
│   ├── app/
│   │   ├── api/v1/routes/    # auth, documents, copilot, claims, findings, policy_audit, analysis, agent_workflow
│   │   ├── core/             # config, database, domains, evaluator, logging, prompts, security, errors
│   │   ├── db/models/        # documents, document_pages, document_chunks
│   │   ├── schemas/          # Pydantic API contracts
│   │   └── services/         # ingestion, embeddings, retrieval, copilot, source_verification, document_comparison, ...
│   ├── scripts/              # seed_demo_db.py
│   └── tests/                # 194 automated backend tests
├── demo-corpus/              # Strict public demo corpus manifest & PDFs (Gazette, commentary, synthetic v1/v2)
├── docs/                     # architecture.md, api-design.md, database-schema.md, deployment.md, evaluator-runbook.md, ...
├── scripts/                  # evaluator_smoke.ps1, start-private-tailscale.ps1
├── src/
│   ├── components/           # DocumentIntelligenceView, CopilotAndAgentsView, ComparisonViewer, EvaluatorLogin, ...
│   ├── lib/                  # api.ts, copilotCitationState.ts, + unit tests
│   ├── styles/theme.css      # Forest Green × Sand Beige × Warm Ivory tokens
│   └── types/                # TypeScript domain & API interfaces
├── test-documents/           # Baseline academic test paper (attention-is-all-you-need.pdf)
├── artifacts/linkedin-showcase/ # 6 portfolio-ready 16:9 screenshots + index README
├── .env.example              # Frontend environment template
└── vite.config.ts            # Vite config with .ts.net host allowlist & local proxy
```

---

## Windows Local Setup & Running Locally

### Prerequisites
- Windows 10/11, Python 3.11+, Node.js 20+ and `npm`
- PostgreSQL 18 with `pgvector` extension
- Ollama installed locally (`127.0.0.1:11434`)

### 1. Database & Ollama Setup

Enable `pgvector` in your development PostgreSQL database (as superuser):

```sql
CREATE DATABASE stasis_db;
\c stasis_db
CREATE EXTENSION IF NOT EXISTS vector;
```

Pull and verify the tested Ollama model:

```powershell
ollama pull qwen2.5:3b
ollama list
```

### 2. Backend Setup (`backend/.env`)

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` with safe local development values (never commit `.env` files):

```ini
ENVIRONMENT="development"
DATABASE_URL="postgresql+psycopg://<DEV_DB_USER>:<DEV_DB_PASSWORD>@localhost:5432/stasis_db"
STORAGE_DIR="./storage"
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="qwen2.5:3b"
SENTENCE_TRANSFORMER_MODEL_NAME=sentence-transformers/all-MiniLM-L6-v2
CROSS_ENCODER_MODEL_NAME=cross-encoder/ms-marco-MiniLM-L-6-v2
```

Run migrations and start FastAPI on loopback:

```powershell
# Standard venv invocation:
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000

# If venv wrapper Scripts\python.exe is unavailable on your Python build (skips global site-packages cleanly):
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD;$PWD\.venv\Lib\site-packages"
python -S -m alembic upgrade head
python -S -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. Frontend Setup (`.env`)

From the repository root:

```powershell
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

> **Security note:** Any `VITE_*` variable is bundled into static browser JavaScript. Keep `VITE_STASIS_API_TOKEN` unset in production builds and use `VITE_STASIS_API_BASE_URL="/api/v1"` behind a same-origin proxy (or Public Evaluator Mode).

---

## Public Evaluator Access & Operations

Public Evaluator Mode isolates external evaluation traffic onto a dedicated PostgreSQL database (`stasis_demo`) accessed by a `SELECT`-only database role (`stasis_evaluator_ro`), running on `127.0.0.1:8001` (`--workers 1`) and served over Tailscale Funnel HTTPS (`:8443`) while leaving private Tailscale Serve (`:443` → `127.0.0.1:5173`) intact.

- **Public Evaluator URL:** `https://ashhh-1.tailcf0f53.ts.net:8443`
- **Credentials:** Shared evaluator login uses an out-of-band passphrase (`STASIS_EVALUATOR_PASSWORD_HASH` / `STASIS_EVALUATOR_PASSWORD`); never place evaluator credentials in repository files, frontend code, or logs.
- **Read-only scope:** Evaluators can browse the seeded corpus, inspect document chunks, run Version Diff comparison, and query Research Copilot (`legal` & `academic` domains). Uploads, deletions, Legal Tools, raw LLM generation, and OpenAPI docs are disabled (`403`).
- Full deployment, PostgreSQL hardening, seeding, secret rotation, and Tailscale Funnel runbook instructions live in [docs/evaluator-runbook.md](docs/evaluator-runbook.md) and [docs/deployment.md](docs/deployment.md).

---

## Testing & Verification Commands

From repository root:

```powershell
# Frontend TypeScript check (tsc --noEmit) & unit tests (17 passed)
npm run lint
npx tsx --test src/lib/api.test.ts src/lib/copilotCitationState.test.ts

# Production frontend build (same-origin API path for evaluator / reverse proxy)
$env:VITE_STASIS_API_BASE_URL = "/api/v1"
npm run build
```

Backend unit/integration tests (from repository root or `backend/`, 194 passed with mocked DB/Ollama):

```powershell
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\.venv\Lib\site-packages"
python -S -m pytest backend\tests -q
```

Live end-to-end evaluator smoke suite (against running `127.0.0.1:8001`, real `stasis_demo`, and real Ollama; 27 checks):

```powershell
$env:STASIS_EVALUATOR_PASSWORD = "<EVALUATOR_PASSWORD>"
$env:STASIS_EVALUATOR_DATABASE_URL = "postgresql+psycopg://stasis_evaluator_ro:<RO_PASSWORD>@127.0.0.1:5432/stasis_demo"
.\scripts\evaluator_smoke.ps1
```

---

## Demo Corpus Disclaimer

The public demo database (`stasis_demo`, 11 documents / 109 chunks in [demo-corpus/manifest.json](demo-corpus/manifest.json)) is provided **for evaluation only, not legal advice**:

- **Academic baseline (1):** `Attention Is All You Need` (Vaswani et al., 2017, arXiv perpetual non-exclusive license).
- **Official Gazette notifications (3):** `S.O. 5322(E)` (Code on Wages, 2019), `S.O. 5320(E)` (Industrial Relations Code, 2020), and `S.O. 5319(E)` (Code on Social Security, 2020) dated 21 November 2025 from `egazette.gov.in`, preserving official attribution to the Controller of Publications, Gazette of India, with reuse asserted under Section 52(1)(q)(i) of the Copyright Act, 1957 and **flagged for legal review**. Standalone bare Acts from India Code are intentionally excluded pending redistribution permission.
- **Original educational commentary (5):** STASIS-authored historical transition and commencement guides explicitly labelled non-statutory educational commentary.
- **Synthetic legal evaluation fixtures (2):** Clearly labelled pre-commencement (`v1`, effective until `2025-11-21` exclusive) and operative (`v2`, effective from `2025-11-21`) compliance frameworks built to demonstrate temporal filtering and deterministic `v1 → v2` comparison.

---

## Known Limitations

- **Text-based PDFs only (no OCR):** Image-only or scanned PDFs lacking extractable text are rejected with `HTTP 422`.
- **Single-worker evaluator rate limits & LLM latency:** In-memory rate limits and Ollama concurrency semaphore (`1`) run in one laptop Uvicorn worker; concurrent visitors share Ollama inference latency (~10–35s per non-abstained response on CPU).
- **Explicit `HTTP 501` persistence & benchmark stubs:** `GET /api/v1/claims/`, `GET /api/v1/findings/`, and `/api/v1/analysis/jobs*` return `HTTP 501`; automated benchmark runner tables (`benchmark_pairs`, `model_runs`) described in [docs/evaluation-methodology.md](docs/evaluation-methodology.md) are not yet implemented.
- **Illustrative frontend fixtures:** Non-live demo fixtures in `src/data/indianLabourCorpus.ts` (Sample corpus, Legal Tools timelines, initial workflow trace preview) remain explicitly separated from live PostgreSQL documents.
- **Single-operator private auth:** Outside Evaluator Mode, private access uses a single shared `STASIS_API_TOKEN` (`X-Stasis-Api-Key`) without individual user accounts or multi-tenant RBAC.

---

## Contributor & Repository Attribution

- **Repository Author / Maintainer (verified in Git commit history):** `ashwin4087-a11y`

## Further Documentation

- [docs/architecture.md](docs/architecture.md) — Detailed Mermaid system, pipeline, verification, diffing, security, and DB diagrams
- [docs/api-design.md](docs/api-design.md) — API endpoint contracts and error semantics
- [docs/database-schema.md](docs/database-schema.md) — PostgreSQL, `pgvector` HNSW, `TSVECTOR`, and Alembic schema details
- [docs/deployment.md](docs/deployment.md) — Reverse proxy production deployment and private Tailscale Serve guide
- [docs/evaluator-runbook.md](docs/evaluator-runbook.md) — Public Evaluator Mode hardening, seeding, monitoring, and Funnel runbook
- [artifacts/linkedin-showcase/README.md](artifacts/linkedin-showcase/README.md) — Portfolio visual showcase guide and verified screenshots
