# STASIS.ai

**Document-grounded research intelligence.**

STASIS.ai is a research workspace for legal and academic PDF documents. It helps users organise source material, retrieve relevant passages, ask questions, inspect citations, and carry out structured analysis across documents.

The product is built around a simple principle: **an answer is only useful when its supporting evidence can be inspected.** STASIS.ai is more than a general-purpose chatbot or PDF summariser; it combines document ingestion, hybrid retrieval, local language-model inference, and source verification in one research workflow.

## What it does

1. **Upload and organise PDFs** in separate Legal and Academic research domains.
2. **Build searchable document collections** and scope research to selected material.
3. **Extract and index evidence** from text-based PDFs, retaining document and page context.
4. **Retrieve relevant passages** using semantic and lexical search, followed by reranking.
5. **Ask questions with Research Copilot**, including multi-turn follow-ups.
6. **Inspect citations** and trace answers back to source passages.
7. **Run structured workflows** such as document comparison, Policy Audit, and Agent Workflow.

## Core features

- PDF upload, listing, search, inspection, and deletion.
- Legal and Academic domain separation.
- Document collections and scoped retrieval.
- Hybrid semantic and full-text retrieval with cross-encoder reranking.
- Local LLM inference through Ollama.
- Multi-turn Research Copilot.
- Citation verification, source inspection, and abstention when evidence is insufficient.
- Cross-document comparison.
- Policy Audit against supplied policy text and statutory obligations.
- Scoped Agent Workflow.
- Backend and database health diagnostics.

Some comparison and Policy Audit reference items are illustrative samples. They are labelled in the interface and must not be mistaken for results extracted from a user's documents.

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

- **Ingestion:** PyMuPDF extracts text from supported PDFs and the backend creates searchable chunks with source metadata.
- **Indexing:** Sentence Transformers creates embeddings; PostgreSQL stores document data and pgvector indexes vectors. PostgreSQL full-text search supports lexical retrieval.
- **Retrieval:** semantic and lexical results are combined through reciprocal-rank fusion and reranked.
- **Generation:** retrieved evidence is passed to a locally hosted language model through Ollama.
- **Verification:** citation text and source references are checked against extracted source content. When evidence cannot adequately support an answer, the system can abstain.

Always inspect original sources before relying on generated research.

## Technology

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI |
| Database and migrations | PostgreSQL, SQLAlchemy, Alembic |
| Vector search | pgvector |
| PDF processing | PyMuPDF |
| Embeddings | Sentence Transformers |
| Reranking | Cross-encoder reranker |
| Local inference | Ollama |
| Tested local model | Qwen 2.5 3B (`qwen2.5:3b`) |

## Repository structure

```text
stasis.ai/
├── backend/
│   ├── alembic/          # Database migrations
│   ├── app/
│   │   ├── api/          # API routes
│   │   ├── core/         # Configuration and security
│   │   ├── db/           # Database models and access
│   │   └── services/     # Ingestion, retrieval and AI workflows
│   └── tests/            # Backend tests
├── docs/                 # Architecture, API, database and evaluation docs
├── public/               # Static frontend assets
├── src/
│   ├── components/       # Product screens and UI components
│   ├── lib/              # API client and utilities
│   ├── providers/        # Application providers
│   ├── styles/           # Theme and global styles
│   └── types/            # TypeScript types
├── index.html
├── package.json
└── vite.config.ts
```

## Run locally

The frontend and backend run separately. PostgreSQL with the pgvector extension and Ollama must be available.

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

Configure the database connection, Ollama settings, and other required values using `backend/.env.example` as the reference. Do not commit populated environment files.

Apply migrations and start FastAPI:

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

Configure the API base URL and any required frontend settings using the root `.env.example`. Open the local URL printed by Vite.

**Security note:** values bundled into frontend environment variables are visible in the browser. Never put production secrets or private API tokens in frontend build variables.

## Tests and build

From the repository root:

```bash
npm run lint
npx tsc --noEmit --noUnusedLocals --noUnusedParameters
npx tsx --test src/lib/copilotCitationState.test.ts src/lib/api.test.ts
npm run build
```

The `lint` script currently runs TypeScript checking; ESLint is not configured.

Run backend tests from the `backend` directory:

```bash
python -m pytest
```

The latest reported verification run passed **161 backend tests** and **12 frontend tests**. These are automated suite results, not proof that every possible legal research scenario has been evaluated.

## Limitations and transparency

- **Scanned PDFs:** OCR for image-only or scanned documents is not implemented.
- **Authentication:** the current implementation uses a single shared API token. It does not provide individual user accounts, role-based access control, or multi-tenant isolation.
- **Persistence gaps:** claims, findings, and analysis-job persistence/listing endpoints are not fully implemented.
- **Illustrative data:** some Policy Audit and comparison reference items are sample data, not extracted findings from uploaded documents.
- **Model limitations:** smaller local models can make reasoning mistakes, omit context, or produce citations that fail verification. Verification and abstention reduce risk but do not guarantee correctness.
- **Legal evaluation:** a dedicated live evaluation against a representative statutory legal PDF corpus has not yet been completed.
- **OCR and corpus scope:** current ingestion is intended for text-based PDFs; document quality and extraction structure affect retrieval quality.

STASIS.ai is a research aid, not a legal authority or a substitute for professional legal judgment. Verify important propositions against the original legislation, case law, policy, or other primary source.

## Further documentation

See [docs/architecture.md](docs/architecture.md), [docs/api-design.md](docs/api-design.md), [docs/database-schema.md](docs/database-schema.md), and [docs/evaluation-methodology.md](docs/evaluation-methodology.md) for implementation details.

