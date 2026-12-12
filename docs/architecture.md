# STASIS.ai Architecture Reference

STASIS.ai is implemented as a modular monolith built around the **Architecture of Evidence**: PostgreSQL (`pgvector` + full-text search) persists source pages, chunks, and metadata, local Ollama (`qwen2.5:3b`) generates structured outputs from retrieved evidence alone, deterministic Python verifiers validate every quotation against stored source pages, and an isolated **Public Evaluator Mode** exposes read-only demo capabilities through a default-deny security boundary.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Ingress["Client & Tailscale Ingress"]
        PUB["External Evaluator Browser (HTTPS)"]
        PRV["Operator / Dev Browser (Tailnet)"]
        TF["Tailscale Funnel (:8443 public HTTPS)"]
        TS["Tailscale Serve (:443 tailnet-only)"]
    end

    subgraph Frontend["React + TypeScript SPA (dist/ or Vite :5173)"]
        UI["Normal: EditorialLanding (/) -> /workspace (Documents, Copilot, Comparison, Legal Tools) | Evaluator: EvaluatorLogin"]
    end

    subgraph Backend["FastAPI Modular Monolith (backend/app/)"]
        MW["EvaluatorSecurityMiddleware & CSRF / Header Enforcement"]
        RTR["API Router (/api/auth/* & /api/v1/*)"]
        ING["Ingestion Service (ingestion.py)"]
        RET["Hybrid Retrieval Service (retrieval.py)"]
        COP["Copilot Orchestrator (copilot.py)"]
        VER["Source Verification Gate (source_verification.py)"]
        CMP["Version Diff Engine (document_comparison.py)"]
    end

    subgraph LocalModels["Local AI Services"]
        EMB["SentenceTransformer (all-MiniLM-L6-v2) & CrossEncoder (ms-marco-MiniLM-L-6-v2)"]
        OLL["Ollama /api/generate (127.0.0.1:11434, qwen2.5:3b)"]
    end

    subgraph Persistence["Loopback Persistence & Storage"]
        PG_DEMO["PostgreSQL stasis_demo (stasis_evaluator_ro SELECT-only)"]
        PG_DEV["PostgreSQL stasis_db (dev workspace)"]
        FS["PDF Filesystem (storage_demo/ or storage/)"]
    end

    PUB --> TF -->|":8001 loopback"| MW
    PRV --> TS -->|":5173 Vite proxy -> :8000"| RTR
    MW --> UI
    MW --> RTR
    RTR --> ING
    RTR --> COP
    RTR --> CMP
    COP --> RET
    COP --> OLL
    COP --> VER
    ING --> EMB
    ING --> PG_DEV
    ING --> FS
    RET --> EMB
    RET --> PG_DEMO
    RET --> PG_DEV
    CMP --> PG_DEMO
    CMP --> PG_DEV
```

### Runtime Separation
- **Private Development Mode (`STASIS_EVALUATOR_MODE=false`):** Vite serves `127.0.0.1:5173` (with Tailscale Serve on `:443`) proxying `/api/v1` and `/health` to FastAPI on `127.0.0.1:8000` (`stasis_db`). Optional `X-Stasis-Api-Key` (`STASIS_API_TOKEN`) protects `/api/v1/*` business routes and becomes mandatory outside `ENVIRONMENT=development|dev|local`.
- **Public Evaluator Mode (`STASIS_EVALUATOR_MODE=true`):** FastAPI serves built `dist/` static assets alongside `/api/auth/*` and read-only `/api/v1/*` routes on `127.0.0.1:8001` (`--workers 1`), backed strictly by `STASIS_EVALUATOR_DATABASE_URL` (`stasis_demo` via `stasis_evaluator_ro`) and `storage_demo/`, exposed publicly on `:8443` via Tailscale Funnel.

---

## 2. PDF Ingestion and Processing Pipeline

Implemented in [documents.py](../backend/app/api/v1/routes/documents.py) and [ingestion.py](../backend/app/services/ingestion.py):

```mermaid
flowchart TD
    A["POST /api/v1/documents/upload (multipart PDF + domain/date metadata)"] --> B["Validate .pdf extension, filename control chars (<=512), %PDF- signature, <= MAX_UPLOAD_SIZE_MB (25 MB)"]
    B --> C["fitz.open() via PyMuPDF (reject encrypted PDFs -> HTTP 422)"]
    C --> D["Extract per-page text -> DocumentPageModel (reject empty/image-only scanned PDFs -> HTTP 422)"]
    D --> E["DomainProfile heading detection: Legal (Section/Rule/Clause) vs Academic (Abstract/Introduction/Numbered/Roman)"]
    E --> F["Split paragraphs & word-wrap within MAX_CHUNK_CHARS (1600) -> ExtractedChunk[]"]
    F --> G["SHA-256 checksum check against documents.sha256_checksum (duplicate -> HTTP 409)"]
    G --> H["embed_texts() via all-MiniLM-L6-v2 (normalized 384-d float vectors)"]
    H --> I["Write PDF bytes to local STORAGE_DIR/<document_id>.pdf"]
    I --> J["Commit DocumentModel + DocumentPageModel + DocumentChunkModel"]
    J -->|DB Error| K["Rollback DB & delete orphaned PDF file (HTTP 503)"]
    J -->|Success| L["Resolve version lineage & return HTTP 201 DocumentUploadResponse"]
```

- **No OCR:** Image-only or scanned PDFs with zero extractable characters fail fast (`HTTP 422`), ensuring only verbatim extractable text enters `document_pages` and `document_chunks`.
- **Atomicity:** PostgreSQL commits metadata, full page text, embeddings, and generated `search_vector` (`TSVECTOR`) in a single transaction; failures delete the newly written file under `STORAGE_DIR`.

---

## 3. RAG Query Lifecycle (`POST /api/v1/copilot/`)

Implemented in [copilot route](../backend/app/api/v1/routes/copilot.py) and [copilot service](../backend/app/services/copilot.py):

```mermaid
sequenceDiagram
    participant C as Client / Evaluator UI
    participant MW as EvaluatorSecurityMiddleware
    participant R as Ask Copilot Route
    participant T as Threadpool (DB + Local Models)
    participant DB as PostgreSQL (stasis_demo / stasis_db)
    participant O as Ollama (:11434 qwen2.5:3b)
    participant V as Source Verification Gate

    C->>MW: POST /api/v1/copilot/ (cookie + CSRF header)
    MW->>R: Validated evaluator session
    R->>R: Check MAX_QUERY_CHARS (600), Copilot SlidingWindowLimiter (12/IP), Semaphore(1)
    R->>T: run_in_threadpool(search_hybrid, domain, documentIds, assumedDate)
    T->>DB: Execute pgvector cosine + FTS queries
    DB-->>T: Ranked chunks + source_page_text
    R->>T: run_in_threadpool(release_read_session) before LLM call
    alt Zero retrieved passages
        R-->>C: 200 OK (abstentionTriggered=true, citations=[], no LLM call)
    else Retrieved passages [1..k]
        R->>O: Async POST /api/generate (JSON schema CopilotModelOutput, timeout 90s)
        O-->>R: Structured summary + inference + CopilotModelCitation[]
        R->>V: run_in_threadpool(_verify_copilot_model_output)
        alt All citations verified
            V-->>C: 200 OK (verified citations + verificationNotice)
        else Benign verification miss
            R->>O: One diagnostic retry with failure reason
            O-->>R: Retry CopilotModelOutput
            R->>V: Verify with allow_partial_on_benign_miss=true
            V-->>C: 200 OK (Partial disclosure or grounded verification abstention)
        else Hard integrity / schema violation
            V-->>C: Fail closed HTTP 502
        end
    end
```

- **Non-blocking event loop:** Synchronous embedding encoding, PostgreSQL queries, cross-encoder scoring, and CPU verification all run via Starlette `run_in_threadpool(...)`, keeping `/api/auth/session` and `/health` responsive during inference.
- **Connection hygiene:** Read DB transactions are released cleanly before awaiting Ollama generation so DB connections are never held idle across 10–35s LLM calls.

---

## 4. Hybrid Retrieval, Reciprocal Rank Fusion, and Reranking

Implemented in [retrieval.py](../backend/app/services/retrieval.py) and [embeddings.py](../backend/app/services/embeddings.py):

```mermaid
flowchart TD
    Q["User Query + Domain (legal|academic) + optional documentIds + assumedDate"] --> F["Build SQL Filters: domain == active_domain AND optional document_id IN documentIds"]
    F --> TF{"Domain applies temporal filter?"}
    TF -->|"legal"| TEMP["Apply half-open temporal bounds: publication/commencement/effective_from <= assumedDate AND (effective_until IS NULL OR effective_until > assumedDate)"]
    TF -->|"academic"| SKIP["Bypass temporal date filter"]
    TEMP --> PAR["Parallel Candidate Search"]
    SKIP --> PAR

    subgraph PAR["Dual Candidate Retrieval (each top RETRIEVAL_CANDIDATES = 30)"]
        SEM["Semantic Branch: embed_texts(query) -> pgvector cosine distance <= SEMANTIC_DISTANCE_THRESHOLD (0.80)"]
        LEX["Lexical Branch: stop-word/negation-aware OR websearch_to_tsquery('simple') -> PostgreSQL GIN search_vector + ts_rank_cd"]
    end

    SEM --> RRF["Reciprocal Rank Fusion: score = sum(1 / (RRF_K + rank)), RRF_K = 60"]
    LEX --> RRF
    RRF --> CE["Cross-Encoder Rerank: cross-encoder/ms-marco-MiniLM-L-6-v2"]
    CE --> CUT["Drop candidates < RERANK_MIN_SCORE (-8.5)"]
    CUT --> CAP["Select TOP_K_PROVISIONS (6), cap <= 4 chunks per doc when multiple docs qualify"]
    CAP --> EXP["Expand adjacent same-page neighbor chunks if within passage budget"]
    EXP --> OUT["Ordered RetrievedPassage[] with source_page_text"]
```

---

## 5. Citation Verification and Source Traceability

Implemented in [source_verification.py](../backend/app/services/source_verification.py) and [copilot.py](../backend/app/services/copilot.py):

```mermaid
flowchart TD
    IN["Model Citation: evidenceIndex + verbatimQuote + roleInAnswer"] --> IDX{"Valid evidenceIndex in selected passages?"}
    IDX -->|No| FAIL1["Raise ModelOutputError (HTTP 502 unless abstentionTriggered)"]
    IDX -->|Yes| P1["Pass 1 & Direct: exact regex match or projected Unicode/ligature/hyphen normalization against chunk & same-page combined text"]
    P1 -->|Found| PAGE_CHK{"Also verified on document_pages.source_text?"}
    P1 -->|Not Found| P2["Pass 2: fold broken PDF line-wrap hyphens (e.g. 'multi-\\nplicative') + _guards_pass"]
    P2 -->|Found| PAGE_CHK
    P2 -->|Not Found| REC["Span Recovery: extract_supporting_verbatim_span (clipped sentence) or extract_verified_segments (multi-sentence / ellipsis)"]
    REC -->|Found| PAGE_CHK
    REC -->|Not Found| INT["Check Cross-Block Match & has_integrity_conflict (numbers altered, negations inverted, token loop TTR < 0.45)"]
    INT -->|Hard Integrity Conflict| FAIL2["Fail Closed -> HTTP 502"]
    INT -->|Benign Miss| RETRY["Trigger Diagnostic Retry -> Partial Citation Disclosure or Grounded Verification Abstention"]
    PAGE_CHK -->|Yes| OK["Emit Verified CopilotCitation (documentId, documentTitle, section, page, verbatimQuote, roleInAnswer)"]
    PAGE_CHK -->|No| INT
```

---

## 6. Document Comparison Workflow (`POST /api/v1/documents/compare`)

Implemented in [document_comparison.py](../backend/app/services/document_comparison.py):

```mermaid
flowchart TD
    REQ["POST /api/v1/documents/compare (baseDocumentId, targetDocumentId, includeUnchanged)"] --> FAM["Resolve conservative version lineage: (domain, normalized_family_key) + explicit suffix (v1, v2, rev2)"]
    FAM --> LOAD["Load persisted document_chunks ordered by page_number, chunk_index (no LLM calls)"]
    LOAD --> EXACT1["Stage 1: Match exact normalized content + exact section_reference (1-to-1)"]
    EXACT1 --> EXACT2["Stage 2: Match remaining exact normalized content ranked by relative position proximity"]
    EXACT2 --> LIS["Stage 3: Longest Increasing Subsequence (LIS) over matched indices -> isolate true reordered chunks from insertion/deletion page shifts"]
    LIS --> SIM["Stage 4: Pair remaining base/target chunks by SequenceMatcher (>=0.56) or token Jaccard (>=0.42) (relaxed 0.42 / 0.30 in matching sections)"]
    SIM --> DIFF["Compute word-level diffSegments (equal, remove, add) -> 'modified' records"]
    SIM --> UNM["Unpaired chunks -> explicit 'removed' and 'added' records"]
    DIFF --> RESP["Return DocumentVersionComparisonResponse (relationship: same_family|cross_document, summary, changes)"]
    UNM --> RESP
```

---

## 7. Evaluator Authentication and Access Control (`STASIS_EVALUATOR_MODE=true`)

Implemented in [evaluator.py](../backend/app/core/evaluator.py), [auth.py](../backend/app/api/v1/routes/auth.py), [security.py](../backend/app/core/security.py), and [main.py](../backend/app/main.py):

```mermaid
flowchart TD
    REQ["Incoming HTTP Request (Funnel :8443 -> 127.0.0.1:8001)"] --> ROB{"GET /robots.txt?"}
    ROB -->|Yes| ROB200["200 Disallow: / + Security Headers"]
    ROB -->|No| CSRF{"State-changing method (POST/PUT/PATCH/DELETE) has X-Requested-With or application/json?"}
    CSRF -->|No| C403["403 Missing CSRF protection header"]
    CSRF -->|Yes| PUB{"Public route allowlist? (/, /login, /health, /api/v1/health, /assets/*, /src/assets/*, /api/auth/login, /api/auth/logout)"}
    PUB -->|Yes| LOGIN{"POST /api/auth/login?"}
    LOGIN -->|Yes| RL["extract_client_ip (loopback peer only) -> LoginRateLimiter (5/IP & 20 global lockout -> 429) -> scrypt constant-time verify"]
    RL -->|Valid| CK["Mint HMAC-SHA256 cookie (role=evaluator, exp, idle_exp) -> Set-Cookie HttpOnly; Secure; SameSite=strict"]
    RL -->|Invalid| F401["401 Invalid credentials"]
    PUB -->|No| SESS["verify_session_token(cookie, SESSION_SECRET) checking HMAC, exp, and idle_exp"]
    SESS -->|Missing/Invalid/Expired| R401["401 Authentication required (clear stale cookie)"]
    SESS -->|Valid| ALLOW{"Read-only allowlist? (GET /api/auth/session, GET /api/v1/documents/, GET /api/v1/documents/{id}/chunks, POST /api/v1/documents/compare, POST /api/v1/copilot/, POST /api/auth/logout)"}
    ALLOW -->|No| R403["403 Disabled in read-only evaluator mode (upload, delete, findings, claims, policy-audit, workflow, /docs, /openapi.json)"]
    ALLOW -->|Yes| NEXT["Execute handler against stasis_evaluator_ro (stasis_demo) -> refresh sliding idle_exp cookie + apply strict CSP & no-store headers"]
```

---

## 8. Database Architecture and Data Flow

Implemented in [document.py](../backend/app/db/models/document.py) and Alembic migrations `0001_document_chunks` & `0002_document_domain_and_hnsw_index`:

```mermaid
erDiagram
    DOCUMENTS ||--o{ DOCUMENT_PAGES : "cascades delete to"
    DOCUMENT_PAGES ||--o{ DOCUMENT_CHUNKS : "cascades delete to"

    DOCUMENTS {
        varchar(36) id PK
        varchar(512) original_filename
        varchar(512) title
        varchar(64) sha256_checksum UK
        int page_count
        varchar(1024) storage_path
        varchar(32) domain "legal | academic (indexed)"
        varchar(128) jurisdiction "nullable"
        date publication_date "nullable"
        date commencement_date "nullable"
        date effective_from "nullable (inclusive)"
        date effective_until "nullable (exclusive)"
        timestamptz created_at
    }

    DOCUMENT_PAGES {
        varchar(36) id PK
        varchar(36) document_id FK "uq(document_id, page_number)"
        int page_number
        text source_text "verbatim PyMuPDF page text"
    }

    DOCUMENT_CHUNKS {
        varchar(36) id PK
        varchar(36) page_id FK
        int page_number
        varchar(256) section_reference "nullable"
        int chunk_index
        text content
        vector(384) embedding "HNSW cosine (m=16, ef_construction=64)"
        tsvector search_vector "GENERATED ALWAYS AS to_tsvector('simple', content) + GIN"
    }
```

### Physical Isolation Between Development and Public Evaluator
- **`stasis_db` (Development):** Connected via `DATABASE_URL` (`postgres` role with `scram-sha-256` on `localhost:5432`) and local PDF storage `backend/storage/`. Remains strictly untouched by evaluator traffic.
- **`stasis_demo` (Public Evaluator):** Migrated and seeded separately (`stasis_demo_owner`) with PDFs stored under `backend/storage_demo/`. Runtime evaluator queries connect strictly via `STASIS_EVALUATOR_DATABASE_URL` as `stasis_evaluator_ro` (`CONNECT`, `USAGE`, and `SELECT`-only privileges; `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, and `DROP` rejected with `InsufficientPrivilege`).
