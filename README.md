# STASIS.ai

STASIS.ai is a legal-intelligence workspace focused on Indian labour and employment law. The repository currently contains a React/Vite prototype, an Express server for Gemini-powered demo endpoints, and an early FastAPI backend foundation.

## Requirements

- Node.js and npm
- Python 3.11 or newer
- PostgreSQL with pgvector for database-backed backend development
- A Gemini API key to use the Express server's Gemini endpoints

## Frontend and Express development server

```bash
npm install
Copy-Item .env.example .env
# Set GEMINI_API_KEY in .env before using Gemini-powered endpoints.
npm run dev
```

The development server serves the Vite application and listens on port 3000.

## FastAPI backend

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

Set `DATABASE_URL` and `GEMINI_API_KEY` in `backend/.env` for local backend integrations. The database URL in the example is a placeholder.

Run the backend health tests from the `backend` directory:

```powershell
pytest
```

## Project status and data

The frontend is a demonstration workspace backed by in-memory sample state. `data/sample_corpus.json` is explicitly fictional demonstration data, not real legislation. The FastAPI routes and data models are an early foundation; some route handlers return placeholder responses and do not yet implement ingestion, persistence, retrieval, or legal analysis. Review any output against authoritative sources and qualified legal advice.

Architecture and evaluation notes are in [`docs/architecture.md`](docs/architecture.md) and [`docs/evaluation-methodology.md`](docs/evaluation-methodology.md).
