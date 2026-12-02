# STASIS.ai — Project Instructions

## Product Identity

**STASIS.ai — Research intelligence, grounded in evidence.**

STASIS.ai is an AI-powered research intelligence platform that helps users explore complex information, connect knowledge across documents, and generate verifiable, evidence-backed insights.

The platform supports multiple research domains:

- Legal Research — the original domain and foundation of the existing implementation.
- Academic Research — the second domain, introduced to validate the domain independence of the core architecture.

The long-term goal is to support multiple domains through one shared research intelligence engine.

## Product Philosophy

The core workflow is:

1. Upload research documents.
2. Organise documents into research collections.
3. Ask questions about the documents.
4. Generate answers grounded in retrieved evidence.
5. Inspect citations and original source passages.
6. Discover connections across documents.
7. Generate structured research reports.

STASIS.ai is not intended to be a NotebookLM clone.

Its differentiation should focus on:
- Evidence verification and citation reliability.
- Transparent retrieval and source inspection.
- Cross-document reasoning.
- Configurable domain-specific workflows.
- Model independence.

## Existing Architecture

Preserve the current architecture unless a demonstrable technical limitation requires a change.

- Frontend: React, Vite, TypeScript, Tailwind CSS.
- Backend: FastAPI.
- Database: PostgreSQL with pgvector.
- Embeddings: sentence-transformers/all-MiniLM-L6-v2.
- Reranking: cross-encoder/ms-marco-MiniLM-L-6-v2.
- Local LLM: Ollama with qwen2.5:3b.
- PDF processing: PyMuPDF.

## Existing Functionality

The repository already contains substantial functionality:

- PDF ingestion and text extraction.
- Chunking and embeddings.
- Hybrid semantic and keyword retrieval.
- Reciprocal Rank Fusion.
- Cross-encoder reranking.
- RAG Copilot.
- Citation and source verification.
- Legal claim extraction.
- Policy auditing.
- Legal reasoning and agent workflows.

Inspect the implementation before proposing new functionality.

## Development Principles

1. Preserve all existing functionality, especially legal research workflows.
2. Extend existing components rather than duplicating the core pipeline.
3. Distinguish domain-independent services from domain-specific services.
4. Maintain backward compatibility with existing APIs.
5. Avoid unnecessary dependencies, abstractions and infrastructure.
6. Prioritise correctness, reliability and evidence traceability.
7. Keep the user experience intuitive, understandable and premium.

## Academic Research Validation

The initial academic test document is:

"Attention Is All You Need" — Vaswani et al. (2017).

Use it to validate document ingestion, section extraction, retrieval, grounded question answering, citation verification and abstention.

## Change Management — Important

Do not make code changes without explicit approval.

Before implementing a proposed change:
1. Inspect the existing implementation.
2. Explain the problem being addressed.
3. Identify affected files and dependencies.
4. Describe the expected impact on existing functionality.
5. Present the proposed changes for approval.

Do not delete features, rewrite APIs, modify database schemas, change dependencies or redesign the frontend without explicit approval.

For validation tasks, prefer read-only inspection and non-destructive tests. Clearly distinguish successful mocked tests from live integration tests.
