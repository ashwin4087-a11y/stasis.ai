# STASIS.ai

**Research intelligence, grounded in evidence.**

STASIS.ai is an AI-powered research intelligence platform designed to help people explore complex information, connect knowledge across documents, and generate verifiable, evidence-backed insights.

The core engine is being developed to work across domains. Academic research, business intelligence, scientific literature, technology research, and policy analysis are potential applications. **Legal research is the first domain being developed**, and the current specialised workflows and evaluation requirements reflect that starting point.

STASIS.ai combines a React + Vite + TypeScript workspace with a FastAPI backend. It is an evidence-first prototype: the goal is not simply to generate answers, but to make it possible to inspect the sources and verify how an answer was reached.

## Current architecture and status

- The frontend uses a shared API client and sends application requests to FastAPI at `VITE_STASIS_API_BASE_URL` (default `http://localhost:8000/api/v1`).
- FastAPI implements PDF ingestion, persisted document/chunk reads, conservative document version lineage, deterministic indexed-passage comparison (`POST /api/v1/documents/compare`), hybrid retrieval, local Ollama-backed grounded copilot, claim extraction, policy audit, staged workflow synthesis, and date-aware provision comparison.
- PostgreSQL, pgvector, full-text search, Sentence Transformers, Cross-Encoder reranking, and local Ollama (`qwen2.5:3b`) power the complete local-first backend. They are configured through `backend/.env`; migrations are explicit and are not run at startup.
- The frontend `npm run dev` command launches Vite directly, cleanly separated from FastAPI. The former transitional Express host (`server.ts`) has been retired.
- Static sample workspace content is illustrative and may be fictional. Treat only retrieved, source-verified backend evidence as evidence.

The central idea is simple: research should not stop at generating an answer. STASIS should preserve source context, connect relevant material, distinguish evidence from inference, and make important claims verifiable.

**Developed by:**
- Ashwin Perumal S R
- Selva Sudar Karthika A

> **Project status:** STASIS.ai runs a React + Vite + TypeScript frontend backed by a fully local FastAPI + PostgreSQL/pgvector + Sentence Transformers + Ollama (`qwen2.5:3b`) pipeline, supporting both Legal and Academic research domains with zero paid API dependencies.

---

## What STASIS is being built to do

STASIS is being designed around a reusable research engine and domain-specific workflows. The core pipeline should be shared; specialised analysis should be added where a domain requires it.

### 1. Knowledge workspace

Upload and organise source material such as research papers, reports, policy documents, technical documentation, and other text-based PDFs. Extract content while preserving page references and document metadata.

### 2. Research Copilot

Ask questions across an uploaded collection and receive answers grounded in retrieved passages. The system should show where information came from, preserve document and page-level citations, and acknowledge when the available evidence is insufficient.

### 3. Cross-document analysis

Compare sources, identify agreements and contradictions, trace how ideas or findings relate, and synthesise evidence across a collection. Research-gap discovery and structured insight generation are planned capabilities, not claims of current implementation.

### Initial domain: legal research

The first specialised workflow focuses on Indian legal and regulatory material. It explores provision analysis, structured claim extraction, and date-aware comparison while accounting for legal context such as commencement, amendments, exceptions, jurisdiction, and applicability. These legal-specific capabilities are one application of the broader research engine, not the limit of the product.

These workflows are intended to share the same ingestion, indexing, retrieval, and evidence-verification pipeline.

## Design principles

- **Evidence before answers:** important statements should be traceable to source passages.
- **Verifiable citations:** quoted text and page references must be checked against extracted source content.
- **Explicit uncertainty:** abstain when the corpus cannot support a conclusion.
- **Context matters:** preserve document structure, dates, definitions, scope, and domain-specific context rather than relying on text similarity alone.
- **Reusable research engine:** keep ingestion, indexing, retrieval, and provenance separate from domain-specific analysis workflows.
- **Local-first AI:** the target system should support local inference without requiring hosted LLM or embedding API keys.
- **Engineering over appearances:** features should only be described as implemented when they have been tested in the running application.

STASIS is an experimental research tool. Its outputs may be incomplete or incorrect; users should inspect original sources and apply appropriate domain expertise before relying on conclusions.

---

## Target architecture

```text
React + TypeScript research workspace
                 |
                 v
       FastAPI application
                 |
                 v
     Document ingestion and parsing
                 |
                 v
    Structure-aware chunking + metadata
                 |
                 v
       Embeddings + keyword index
                 |
                 v
   Hybrid retrieval + Reciprocal Rank Fusion
                 |
                 v
       Optional local reranking
                 |
                 v
          LLM inference
                 |
                 v
      Source and citation verification
                 |
                 v
   Grounded answers + research workflows
```

### Intended technology stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, TypeScript, Tailwind CSS |
| Backend | Python, FastAPI, Pydantic |
| PDF extraction | PyMuPDF |
| Database | PostgreSQL |
| Vector retrieval | pgvector |
| Keyword retrieval | PostgreSQL full-text search |
| Embeddings | Local Sentence Transformers |
| LLM runtime | Ollama |
| Reranking | Optional local cross-encoder |
| Testing | Pytest, frontend TypeScript/build checks |

The architecture is intentionally a **modular monolith**. Microservices, distributed task queues, and agent frameworks are not prerequisites for the core RAG workflow.

## Engineering ownership and contribution areas

STASIS.ai is being developed collaboratively, with the AI workflow divided into two complementary engineering tracks. Both tracks contribute directly to the RAG and AI engine: one focuses on preparing and retrieving reliable evidence, while the other focuses on reasoning over that evidence and generating verifiable responses.

The responsibilities below describe the planned ownership and contribution scope. They should not be read as a claim that every listed component is already implemented or production-ready. Implementation status is tracked separately in the section below.

### Selva Sudar Karthika A:

**Primary focus:** document understanding, indexing, and retrieval.

This track is responsible for turning uploaded source documents into structured, searchable evidence that the generation layer can consume.

| Responsibility | Engineering scope |
|---|---|
| Document ingestion | Design the PDF ingestion workflow and handle document-level metadata, identifiers, and processing states. |
| Text extraction | Extract text from PDFs with PyMuPDF while retaining page boundaries and source locations. |
| Structure-aware chunking | Split documents into retrieval-ready chunks using page, heading, section, and paragraph context rather than arbitrary text windows alone. |
| Metadata and provenance | Preserve document IDs, page numbers, section labels, chunk IDs, and source text so retrieved passages can be traced back to the original document. |
| Embedding generation | Evaluate and integrate local Sentence Transformers models to generate vector representations without depending on hosted embedding APIs. |
| Vector indexing | Design the chunk/vector persistence layer using PostgreSQL and pgvector. |
| Keyword retrieval | Implement lexical retrieval using PostgreSQL full-text search to complement semantic similarity. |
| Hybrid retrieval | Combine semantic and keyword result sets, using Reciprocal Rank Fusion (RRF) or another evaluated fusion strategy. |
| Retrieval quality | Build representative test queries and assess whether the correct passages are retrieved, including page and section relevance. |

**Expected outputs:** a repeatable ingestion pipeline, traceable document chunks, a persistent searchable index, and a retrieval interface that returns ranked passages with their source metadata.

**Relevant engineering areas:** Python, PyMuPDF, text processing, chunking strategies, Sentence Transformers, embeddings, PostgreSQL, pgvector, full-text search, information retrieval, hybrid search, and retrieval evaluation.

### Ashwin Perumal S R

**Primary focus:** evidence-grounded generation, verification, and specialised analysis workflows.

This track is responsible for converting retrieved evidence into useful answers while making the system explicit about what the source material does and does not establish.

| Responsibility | Engineering scope |
|---|---|
| Local LLM runtime | Integrate Ollama as the local inference runtime and evaluate suitable models for the available hardware and task requirements. |
| Context construction | Select, order, and format retrieved passages into bounded model context while preserving source identifiers and page references. |
| Prompt engineering | Design prompts that instruct the model to answer from supplied evidence, distinguish source statements from inference, and avoid unsupported conclusions. |
| Grounded generation | Implement the answer-generation stage of the RAG pipeline, including clear handling of incomplete or conflicting evidence. |
| Citation handling | Carry source metadata through generation and associate answer claims with the passages that support them. |
| Citation verification | Check quoted passages and page references against the extracted source text; reject or flag citations that cannot be verified. |
| Abstention and uncertainty | Define conditions under which the system should ask for clarification, qualify an answer, or abstain because the corpus does not provide sufficient support. |
| Domain-specific analysis | Develop specialised extraction, comparison, and reasoning workflows on top of the shared research engine. |
| Initial legal workflows | Explore structured legal-claim extraction, provision comparison, and temporal/jurisdictional context for the first domain. |
| Evaluation | Build evaluation cases for groundedness, citation accuracy, and abstention, then extend them to other research domains. |

**Expected outputs:** a local generation service, evidence-aware prompts and context assembly, answer and citation verification logic, specialised analysis workflows, and evaluation cases for groundedness and abstention.

**Relevant engineering areas:** Python, FastAPI, Ollama, local LLM inference, prompt engineering, RAG orchestration, structured extraction, source attribution, citation validation, and evaluation of generated answers.

### Shared integration contract

The two tracks meet at a clearly defined retrieval-to-generation boundary. Agree on this contract before building the full pipeline:

- Each indexed chunk should expose a stable `chunk_id`, `document_id`, extracted text, page number or page range, section metadata where available, and any other provenance needed to locate the source.
- The retrieval interface should accept a query and retrieval settings, then return ranked chunks with their scores and complete provenance metadata.
- The generation interface should accept the user query and retrieved evidence, and return an answer together with the source chunk IDs used to support it.
- Citation verification should use the original extracted text and metadata, not model-generated page references alone.
- Both tracks should use shared document and chunk schemas. Avoid building separate ingestion or indexing paths for individual analysis features.

During parallel development, the retrieval track can expose fixture-based or mock results, while the generation track builds against the agreed response shape. Once both sides are ready, replace the fixtures with the live retrieval API and test the complete workflow.

### End-to-end ownership and collaboration

Neither track is an isolated feature. Retrieval quality affects answer quality, and generation depends on reliable provenance from ingestion. Both contributors should participate in architecture decisions, API integration, test design, debugging, and end-to-end evaluation.

A useful integration test should exercise the full sequence:

1. Upload a text-based source PDF.
2. Extract its text while preserving page information.
3. Chunk the document and store its metadata.
4. Generate local embeddings and index the chunks.
5. Retrieve evidence using semantic and keyword search.
6. Assemble context and generate an answer using the local LLM.
7. Verify that cited passages and page references match the original extracted text.
8. Confirm that the system abstains or qualifies its response when the corpus does not support an answer.

For portfolio and placement discussions, contributions should be described according to the components actually implemented, tested, and evaluated. The ownership split communicates the intended engineering responsibilities; it is not a substitute for implementation evidence, benchmark results, or verified end-to-end functionality.

---

## Current implementation status

The following distinction is important: the target architecture is not a claim that every component is already operational.

| Area | Repository status |
|---|---|
| React/Vite frontend | Active Forest Green × Sand Beige × Warm Ivory Research Workspace opening directly into Documents & Collections, Citation Inspector, Comparison (**Compare** / **Version Diff** / **Findings**), Copilot, Legal Tools, and System Status (`dist/`, lazy-loaded modules) |
| Vite dev & preview | `npm run dev` (`vite` on `:5173`), `npm run build` + `npm run preview` (`:4173`) |
| FastAPI application | Active `/api/v1` modular monolith backend |
| SQLAlchemy & Alembic | Applied `0001_document_chunks` and `0002_domain_hnsw` (`documents.domain` + HNSW index) |
| PDF ingestion & lifecycle | PyMuPDF section/page chunking (text-based PDFs only; no OCR), duplicate SHA-256 detection, safe deletion (`DELETE`), dry-run reconciliation |
| Version lineage & diffing | Conservative same-domain document family resolution (`v1`, `v2`, … or standalone `Indexed PDF`) and deterministic PostgreSQL passage diffing (`POST /api/v1/documents/compare`) |
| PostgreSQL + pgvector | Hybrid HNSW cosine vector + `websearch_to_tsquery` FTS + RRF retrieval with domain & temporal isolation |
| Local Ollama inference | Copilot, claim extraction, policy audit (batched + clause pre-check), provision comparison, and single-call workflow use Ollama (`qwen2.5:3b`) |
| Local embeddings & reranking | `all-MiniLM-L6-v2` embeddings + `ms-marco-MiniLM-L-6-v2` cross-encoder reranking |
| Complete PDF-to-cited-answer workflow | Verified end-to-end across Legal and Academic domain profiles (`DomainProfile`) |
| Static illustrative previews | Temporal/Regulatory Change timelines (Legal Tools) and the initial illustrative Workflow Trace sample remain static UI previews separated from live uploaded PDFs |

**Local-inference scope:** All FastAPI generation and structured extraction workflows use local Ollama (`qwen2.5:3b`) and local Sentence Transformers with zero external or paid API dependencies.

## Development setup

### Local LLM with Ollama

Ollama provides the local model runtime for all FastAPI LLM endpoints, sending requests to the configured local Ollama instance with zero cloud API keys.

1. Install Ollama from [ollama.com](https://ollama.com) and start the Ollama application/service.
2. Pull the default model and verify it can run locally:

```powershell
ollama pull qwen2.5:3b
ollama run qwen2.5:3b
```

Keep Ollama running while using the API. Its default API address is `http://localhost:11434`. The backend never downloads model weights at startup.

### Requirements (Windows without Docker)

- **Node.js and npm** (for React, Vite `5173`/`4173`, `tsc`, and `tsx` tests)
- **Python 3.11+** (tested with 3.11.9)
- **Ollama** (`qwen2.5:3b` pulled locally for LLM generation)
- **PostgreSQL 18+** with `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector;`)
- Initial HuggingFace cache download once for `sentence-transformers/all-MiniLM-L6-v2` and `cross-encoder/ms-marco-MiniLM-L-6-v2`
- **Git**

## Configure and run

### 1. Frontend environment & startup

Create the root environment file for Vite if overriding defaults:

```powershell
Copy-Item .env.example .env
```

- `VITE_STASIS_API_BASE_URL`: FastAPI base URL (defaults to `http://localhost:8000/api/v1`).
- `VITE_STASIS_API_TOKEN`: Optional client token matching `STASIS_API_TOKEN` for trusted local/private testing. Note that `VITE_*` variables are embedded into built browser JS; untrusted multi-user deployments should keep it unset and inject auth at a reverse proxy.

Install dependencies and start Vite dev server or production preview:

```powershell
npm install
npm run dev       # Vite dev server (default http://localhost:5173)
npm run build     # Production build -> dist/
npm run preview   # Production bundle preview (default http://localhost:4173)
```

### 2. PostgreSQL & pgvector setup

Create a PostgreSQL database matching the database name configured in `backend/.env`'s `DATABASE_URL` and enable `pgvector` before running migrations:

```sql
CREATE DATABASE <your_database>;
\c <your_database>
CREATE EXTENSION IF NOT EXISTS vector;
```

### 3. FastAPI backend, migrations & startup

From the repository root, using PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit backend/.env: set DATABASE_URL, OLLAMA_MODEL, model names, STASIS_API_TOKEN (required outside dev), and ALLOWED_ORIGINS
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`backend/app/core/config.py` anchors `.env` loading explicitly to `backend/.env` regardless of working directory and wraps `DATABASE_URL` and `STASIS_API_TOKEN` in Pydantic `SecretStr`.

### Security configuration

- **API authentication:** All `/api/v1/*` business routers enforce `X-Stasis-Api-Key` via constant-time `hmac.compare_digest` when `STASIS_API_TOKEN` is set.
- **Production vs. local dev:** When `ENVIRONMENT` is not `development`, `dev`, or `local`, `STASIS_API_TOKEN` is strictly required (fail-closed startup and runtime check), and `/docs`, `/redoc`, and `/api/v1/openapi.json` are disabled.
- **Health endpoints & errors:** `/health` returns sanitized liveness metadata without config flags; `/api/v1/health` probes PostgreSQL connectivity and `pgvector` readiness without disclosing PostgreSQL version strings or raw connection errors. Exception handlers and `/api/v1/documents/storage/reconciliation` suppress internal paths, environment variable names, and tracebacks.
- **CORS:** `ALLOWED_ORIGINS` explicitly lists trusted origins including Vite dev (`5173`) and preview (`4173`), disallows `"*"` wildcards, disables credentials, and restricts methods/headers to `GET, POST, DELETE, OPTIONS` and `Content-Type, X-Stasis-Api-Key, Accept`.

## Implemented API workflows

- `POST /api/v1/documents/upload` — Validates `.pdf` extension, `%PDF-` signature, filename control characters, size cap (`MAX_UPLOAD_SIZE_MB`), and SHA-256 uniqueness before PyMuPDF chunking, embedding, local PDF write, and PostgreSQL persistence (supports `domain`: `legal` or `academic`; no OCR for scanned/image-only PDFs). Returns document metadata including resolved version lineage (`document_family`, `version_label`, `version_number`, `total_versions`, `previous_version_id`) and chunks.
- `GET /api/v1/documents/` (`?domain=legal|academic`) — Lists persisted PDFs with conservative same-domain version lineage metadata; paired with `GET /api/v1/documents/{document_id}/chunks`, `DELETE /api/v1/documents/{document_id}` (safe transactional DB cascade + staged physical PDF removal), and `GET /api/v1/documents/storage/reconciliation` (read-only dry-run audit).
- `POST /api/v1/documents/compare` — Deterministically aligns and diffs persisted PostgreSQL passages across two versions of the same document family (`same_family`) or arbitrary uploaded PDFs (`cross_document`) without LLM inference. Classifies `modified`, `added`, `removed`, `unchanged`, and `reordered` passages with word-level `diffSegments` and verified `chunkId`/`pageNumber`/`sectionReference` provenance.
- `POST /api/v1/copilot/` — Domain-isolated (`legal` default or `academic`) hybrid pgvector HNSW + FTS + RRF + cross-encoder retrieval, multi-turn follow-up contextualisation, Unicode/math normalization, verbatim quotation + source-page verification (including split words, ligatures, clipped leading sentences, multi-segment ellipsis/sentence quotes, numeric/negation/loop integrity guards, and same-page straddling chunks), diagnostic retry with partial verified-citation disclosure or grounded verification abstention fallback, and fail-closed HTTP `502` on hard integrity/schema/provider failures.
- `POST /api/v1/claims/extract` — Structured claim extraction with verbatim source substring check (`verbatimVerified`).
- `POST /api/v1/policy-audit/` — Obligation batching, `OLLAMA_NUM_CTX`-bounded policy windowing, deterministic clause-candidate verification on misses, and verbatim policy excerpt validation.
- `POST /api/v1/findings/compare` — Separate semantic vs. legal classification combined with deterministic jurisdiction and half-open `[effective_from, effective_until)` applicability checks.
- `POST /api/v1/agent-workflow/` — Enforces `domain` and optional `documentIds` scoping on retrieval followed by a single structured Ollama call (`executionMode="single_model_call"`).
- `GET /api/v1/claims/`, `GET /api/v1/findings/`, `POST /api/v1/analysis/jobs`, and `GET /api/v1/analysis/jobs/{job_id}` explicitly return **HTTP 501 Not Implemented**.

## Local generation endpoint

`POST /api/v1/copilot/generate` accepts a prompt and returns the selected model, generated response, and provider:

```powershell
$body = @{ prompt = "Summarise the main findings in this research paper." } | ConvertTo-Json
Invoke-RestMethod `
  -Uri "http://localhost:8000/api/v1/copilot/generate" `
  -Method Post `
  -ContentType "application/json" `
  -Body $body
```

For example:

```json
{
  "model": "qwen2.5:3b",
  "response": "The paper's main findings are...",
  "provider": "ollama"
}
```

To select another model, pull it with `ollama pull <model>`, set `OLLAMA_MODEL=<model>` in `backend/.env`, and restart FastAPI. Set `OLLAMA_BASE_URL` to another Ollama server address if needed, and set `OLLAMA_TIMEOUT_SECONDS` to a positive value suitable for the model and hardware.

This `/copilot/generate` endpoint performs plain prompt generation only. The main evidence-grounded RAG workflow lives at `POST /api/v1/copilot/`, which also uses local Ollama (`qwen2.5:3b`) alongside pgvector/FTS retrieval and citation verification.

## Validation

Run backend mocked tests from `backend/`:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest
```

Frontend unit tests, TypeScript check, and production build from the repository root:

```powershell
node --test src/lib/api.test.ts src/lib/copilotCitationState.test.ts
npm run lint
npm run build
```

Note that mocked pytest (`179` tests) and Node `*.test.ts` unit tests (`15` tests) isolate database/retrieval/Ollama/fetch boundaries, whereas end-to-end verification requires running PostgreSQL (`pgvector`), Ollama (`qwen2.5:3b`), FastAPI, and Vite together.

See [docs/migration-audit.md](docs/migration-audit.md) for the pre-change baseline, [docs/architecture.md](docs/architecture.md) for system architecture, [docs/api-design.md](docs/api-design.md) for endpoint contracts, [docs/database-schema.md](docs/database-schema.md) for PostgreSQL schema/migrations, and [docs/evaluation-methodology.md](docs/evaluation-methodology.md) for the evaluation plan.

---

## Known limitations

1. **Single shared API token:** Security relies on one shared `STASIS_API_TOKEN` (`X-Stasis-Api-Key`); user accounts, sessions, and role-based access control (RBAC) are not implemented.
2. **No scanned-PDF OCR:** Only text-extractable PDFs are supported; image-only/scanned PDFs return HTTP `422`.
3. **Unimplemented persistence (`HTTP 501`):** Stored claims (`/api/v1/claims/`), stored findings (`/api/v1/findings/`), and asynchronous job queues (`/api/v1/analysis/jobs`) return HTTP `501`.
4. **Illustrative static preview modules:** Temporal/Regulatory Change timeline tabs (inside **Legal Tools**) and the initial Workflow Trace sample in the UI are illustrative previews (explicitly separated from live uploaded PDFs) rather than live backend pipelines.
5. **Local `qwen2.5:3b` model constraints:** CPU inference adds multi-second latency per query, and 3B model reasoning limits can occasionally trigger verification retries, `Partial citation verification` disclosure, grounded abstention fallback, or fail-closed HTTP `502` rejections when hard integrity or schema checks fail.
6. **Legal PDF corpus evaluation:** No standalone statutory legal PDF corpus has been evaluated live against PostgreSQL yet (the live instance currently holds only the academic test paper `attention-is-all-you-need.pdf`; legal chunking and temporal filtering are verified via mocked tests and JSON payload endpoints).

## Corpus and source-data caution

Sample or illustrative documents in this repository are demonstration material, not authoritative sources. Do not use them as a basis for consequential conclusions. A serious evaluation corpus should use identifiable primary sources, preserve document provenance, and include human-reviewed labels appropriate to the research domain.

## Disclaimer

STASIS.ai is an experimental research intelligence project. Its outputs may be incomplete or incorrect. Always inspect the original sources and apply appropriate domain expertise before relying on generated analysis. Its initial legal-research workflows do not constitute legal advice or replace qualified legal professionals.
