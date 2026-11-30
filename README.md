# STASIS.ai

**Legal intelligence grounded in evidence.**

STASIS.ai is a legal-document intelligence engineering project exploring how AI can help users inspect, retrieve, understand, and compare legal provisions across uploaded documents.

Its central idea is simple: legal analysis should not stop at generating an answer. It should show the source evidence, preserve document context, and make every important claim verifiable.

**Developed by:**
- Ashwin Perumal S R
- Selva Sudar Karthika A

> **Project status:** STASIS is under active development. The repository contains a React/Vite frontend, a legacy Express server with Gemini-powered demo endpoints, and an early FastAPI backend foundation. A complete local-first RAG workflow has not yet been verified end to end. Some current screens and data are demonstrative rather than fully operational.

---

## What STASIS is being built to do

The intended product is organised around three core capabilities:

### 1. Documents
Upload and manage legal PDFs, extract their text, preserve page references, and prepare the material for retrieval.

### 2. Legal RAG Copilot
Ask questions about the uploaded corpus and receive answers grounded in retrieved passages, with document and page-level citations. When the available evidence is insufficient, the system should say so rather than invent an answer.

### 3. Provision Analysis
Extract structured claims from legal provisions and compare relevant passages. Distinguish semantic relationships (such as contradiction or entailment) from legal relationships (such as amendment, exception, or supersession), while accounting for dates and applicability context.

These capabilities are intended to share the same ingestion, indexing, retrieval, and evidence-verification pipeline.

## Design principles

- **Evidence before answers:** important statements should be traceable to source passages.
- **Verifiable citations:** quoted text and page references must be checked against extracted source content.
- **Explicit uncertainty:** abstain when the corpus cannot support a conclusion.
- **Legal context matters:** dates, commencement, jurisdiction, exceptions, and instrument hierarchy must not be collapsed into simple text similarity.
- **Local-first AI:** the target system should run inference locally without requiring hosted LLM or embedding API keys.
- **Engineering over appearances:** features should only be described as implemented when they have been tested in the running application.

STASIS is an engineering project, not legal advice. It does not determine legal validity or replace qualified legal professionals.

---

## Target architecture

```text
React + TypeScript frontend
          |
          v
FastAPI application (modular monolith)
          |
          v
PDF ingestion and page-aware parsing
          |
          v
Section-aware chunking and metadata
          |
          v
Local embeddings + keyword index
          |
          v
Hybrid retrieval + Reciprocal Rank Fusion
          |
          v
Optional local reranking
          |
          v
Local LLM inference
          |
          v
Source and citation verification
          |
          v
Grounded answer / provision analysis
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

## Current implementation status

The following distinction is important: the target architecture is not a claim that every component is already operational.

| Area | Repository status |
|---|---|
| React/Vite frontend | Present |
| Express development server | Present; includes legacy Gemini endpoints |
| FastAPI application | Present |
| SQLAlchemy models and Alembic foundation | Present in the backend |
| PDF ingestion and page-aware retrieval | Part of the intended backend direction; verify against current running implementation |
| PostgreSQL + pgvector | Migration/configuration foundation present; a working local database setup is not guaranteed |
| Local Ollama inference | Not yet verified as integrated |
| Local embedding and reranking | Not yet verified end to end |
| Complete PDF-to-cited-answer workflow | Not yet verified end to end |
| Provision comparison and legal relationship analysis | Under development; do not assume production-grade legal reasoning |

**Known local-inference gap:** the checked-in Express server, FastAPI settings, and environment examples still contain Gemini configuration. The current repository therefore does not yet meet the intended no-external-inference-key requirement. The next major engineering milestone is to replace the active inference path with local inference and verify one complete RAG workflow.

## Development setup

### Requirements

- Node.js and npm
- Python 3.11 or newer
- PostgreSQL with pgvector for the planned persistent backend
- Git

### Frontend and Express development server

From the repository root:

```bash
npm install
npm run dev
```

The Express development server serves the Vite application on port `3000`.

**Note:** the current Express server contains Gemini-powered endpoints. Some AI functionality may require a Gemini API key until the legacy inference path is replaced. This is a known mismatch with the intended local-first direction.

### FastAPI backend

From the repository root, using PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

Configure `DATABASE_URL` in `backend/.env` for database-backed development. The example connection string is a placeholder; PostgreSQL and the required extension must be installed and configured separately.

The health endpoint is available at:

```text
http://localhost:8000/health
```

### Checks

Frontend TypeScript check:

```bash
npm run lint
```

Frontend production build:

```bash
npm run build
```

Backend tests, from the `backend/` directory:

```powershell
pytest
```

A passing unit test suite or frontend build does not, by itself, establish that database integrations, local model inference, or the complete RAG workflow work end to end.

---

## Development priorities

The next milestone is deliberately narrow:

1. Remove the active dependency on hosted Gemini inference.
2. Integrate Ollama for local LLM inference.
3. Integrate local embeddings and establish a persistent document/chunk index.
4. Complete one end-to-end workflow: upload a text-based PDF, extract and chunk pages, index it, ask a question, retrieve evidence, generate a locally inferred answer, and verify its citations against the source.
5. Test the workflow with actual local services before expanding the feature set.

After that workflow is reliable, extend the shared retrieval foundation into structured claim extraction and provision comparison. OCR, multi-agent workflows, knowledge graphs, and distributed workers should remain out of scope until there is a demonstrated need.

## Corpus and legal-data caution

Any fictional or illustrative sample corpus in this repository is demonstration material, not authoritative legislation. Do not use it as a source of legal conclusions. A serious evaluation corpus should be built from identifiable primary legal sources, with document provenance and human-reviewed labels.

## Disclaimer

STASIS.ai is an experimental legal-document intelligence project. Its outputs may be incomplete or incorrect. Always consult the original legal instruments and qualified legal professionals before relying on legal interpretations or taking action.
