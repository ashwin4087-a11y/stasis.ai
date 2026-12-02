# STASIS.ai

**Research intelligence, grounded in evidence.**

STASIS.ai is an AI-powered research intelligence platform designed to help people explore complex information, connect knowledge across documents, and generate verifiable, evidence-backed insights.

The core engine is being developed to work across domains. Academic research, business intelligence, scientific literature, technology research, and policy analysis are potential applications. **Legal research is the first domain being developed**, and the current specialised workflows and evaluation requirements reflect that starting point.

STASIS.ai combines a React + Vite + TypeScript workspace with a FastAPI backend. It is an evidence-first prototype: the goal is not simply to generate answers, but to make it possible to inspect the sources and verify how an answer was reached.

## Current architecture and status

- The frontend uses a shared API client and sends application requests to FastAPI at `VITE_STASIS_API_BASE_URL` (default `http://localhost:8000/api/v1`).
- FastAPI implements PDF ingestion, persisted document/chunk reads, hybrid retrieval, Gemini-backed copilot/claim extraction/policy audit/workflow, and date-aware provision comparison, alongside the local Ollama text-generation endpoint.
- PostgreSQL, pgvector, full-text search, Sentence Transformers, and Gemini are required to run the complete backend. They are configured through `backend/.env`; migrations are explicit and are not run at startup.
- The frontend `npm run dev` command still starts `server.ts`, an Express host that mounts Vite and retains the four former Gemini routes as a transition fallback. The frontend no longer calls those Express routes. Keep this fallback until a database-backed FastAPI integration is verified; it is not the intended application API.
- Static sample workspace content is illustrative and may be fictional. Treat only retrieved, source-verified backend evidence as evidence.

The central idea is simple: research should not stop at generating an answer. STASIS should preserve source context, connect relevant material, distinguish evidence from inference, and make important claims verifiable.

**Developed by:**
- Ashwin Perumal S R
- Selva Sudar Karthika A

> **Project status:** STASIS is under active development. The repository contains a React/Vite frontend, a legacy Express server with Gemini-powered demo endpoints, and a FastAPI backend with document, retrieval, and generation foundations. A complete local-first RAG workflow has not yet been verified end to end. Some current screens and data are demonstrative rather than fully operational.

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
| React/Vite frontend | Present |
| Express development server | Present; includes legacy Gemini endpoints |
| FastAPI application | Present |
| SQLAlchemy models and Alembic foundation | Present in the backend |
| PDF ingestion and page-aware retrieval | Part of the intended backend direction; verify against current running implementation |
| PostgreSQL + pgvector | Migration/configuration foundation present; a working local database setup is not guaranteed |
| Local Ollama inference | FastAPI generation endpoint implemented; mocked tests pass, live inference not yet verified |
| Local embedding and reranking | Not yet verified end to end |
| Complete PDF-to-cited-answer workflow | Not yet verified end to end |
| Domain-independent workflows | Product direction; not yet implemented or evaluated across domains |
| Provision comparison and legal relationship analysis | Under development; do not assume production-grade legal reasoning |

**Local-inference scope:** the FastAPI generation endpoint documented below uses Ollama and does not require a hosted inference key. Existing Gemini configuration and legacy Express Gemini endpoints remain in the repository and have not been removed or migrated. The new endpoint is a prompt-to-text foundation; it does not yet implement RAG, evidence grounding, citations, or frontend integration.

## Development setup

### Local LLM with Ollama

Ollama provides a local model runtime for the FastAPI generation endpoint. This endpoint sends prompts to the configured Ollama instance rather than a hosted inference API; the endpoint does not need a Gemini key.

1. Install Ollama from [ollama.com](https://ollama.com) and start the Ollama application/service.
2. Pull the default model and verify it can run locally:

```powershell
ollama pull qwen2.5:3b
ollama run qwen2.5:3b
```

Keep Ollama running while using the API. Its default API address is `http://localhost:11434`. The backend never downloads model weights at startup.

### Requirements

- Node.js and npm
- Python 3.11+
- Ollama for local generation
- PostgreSQL with permission to enable the `vector` extension
- A Gemini API key and model name for existing Gemini-backed workflows and the legacy Express fallback
- Network access to download the configured embedding and reranking models the first time they are used
- Git

## Configure and run

Create the root environment file for Vite and the transitional Express host:

```powershell
Copy-Item .env.example .env
```

Set `VITE_STASIS_API_BASE_URL` if FastAPI is not at its default local URL. `GEMINI_API_KEY` and `GEMINI_MODEL_NAME` in the root environment are only used by the retained Express fallback.

Run the frontend development host:

```bash
npm install
npm run dev
```

The Express development server serves the Vite application on port `3000`.

**Note:** the Express server retains legacy Gemini-powered endpoints. The new FastAPI `/copilot/generate` endpoint uses local Ollama; the existing evidence-grounded Copilot route continues to use its Gemini configuration.

### FastAPI backend

From the repository root, using PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Configure DATABASE_URL for database-backed routes, GEMINI_API_KEY and
# GEMINI_MODEL_NAME for existing Gemini-backed workflows, and Ollama settings
# for local generation.
python -m alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

`GET /health` checks that the API process is up. `GET /api/v1/health` also probes the database and pgvector extension; it reports `degraded` until both are available. An empty `DATABASE_URL` is allowed for startup and health inspection, but database-backed routes will not work.

## Implemented API workflows

- Upload text-based PDFs. PyMuPDF stores page text and section-aware chunks; document metadata and vectors are persisted in PostgreSQL.
- Search combines pgvector cosine ranking and PostgreSQL keyword ranking using reciprocal-rank fusion, then reranks candidates with a cross-encoder.
- Copilot receives selected passages only. Its quotations are checked against both the retrieved chunk and persisted source-page text.
- Claim extraction validates its quote against the submitted source text.
- Policy audit validates returned excerpts against the submitted policy and requires one result per requested obligation. It is not a legal compliance determination.
- Provision comparison separates semantic from legal relationships and reports date/jurisdiction uncertainty. The workflow endpoint is one Gemini call, not five autonomous agents.

Persistent claim/finding lists and asynchronous analysis jobs are not implemented and return HTTP 501. Scanned PDFs requiring OCR are rejected. Embedding and reranking models are lazy-loaded; model downloads and live model calls have not been verified in this environment.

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

This endpoint performs plain prompt generation only. It does not retrieve documents, construct RAG context, produce or verify citations, or connect the frontend to Ollama. The evidence-grounded Copilot route remains separate and uses the existing Gemini integration. Tests mock Ollama and do not require model weights; a live local Ollama inference test has not been completed.

## Validation

Run backend tests from `backend/`:

```powershell
python -m pytest
```

Frontend TypeScript check and production build:

```powershell
npm run lint
npm run build
```

See [docs/migration-audit.md](docs/migration-audit.md) for the pre-change baseline and verified migration status, [docs/architecture.md](docs/architecture.md) for current components, [docs/api-design.md](docs/api-design.md) for endpoint contracts, and [docs/database-schema.md](docs/database-schema.md) for the PostgreSQL schema and migration boundaries.

---

## Development priorities

The next milestones are deliberately narrow:

1. Verify one complete workflow: upload a text-based PDF, extract and chunk pages, index it, ask a question, retrieve evidence, generate an answer, and verify its citations against the source.
2. Build a small evaluation set to measure retrieval relevance, citation accuracy, and abstention before tuning the pipeline.
3. Separate the reusable document/retrieval engine from legal-specific workflows without duplicating ingestion or indexing.
4. Test the shared engine with a second document domain, such as academic research papers, and identify only the domain-specific adaptations that are actually needed.

OCR, multi-agent workflows, knowledge graphs, and distributed workers should remain out of scope until there is a demonstrated need.

## Corpus and source-data caution

Sample or illustrative documents in this repository are demonstration material, not authoritative sources. Do not use them as a basis for consequential conclusions. A serious evaluation corpus should use identifiable primary sources, preserve document provenance, and include human-reviewed labels appropriate to the research domain.

## Disclaimer

STASIS.ai is an experimental research intelligence project. Its outputs may be incomplete or incorrect. Always inspect the original sources and apply appropriate domain expertise before relying on generated analysis. Its initial legal-research workflows do not constitute legal advice or replace qualified legal professionals.
