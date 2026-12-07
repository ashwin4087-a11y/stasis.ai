# STASIS.ai API design

Base path: `/api/v1`. Pydantic schemas reject unknown input fields and expose
camel-case JSON names where those names are part of the frontend contract.
When `STASIS_API_TOKEN` is set, all `/api/v1/*` business routers require the
`X-Stasis-Api-Key` header (checked in constant time; `/health` and
`/api/v1/health` remain public). Outside local development (`ENVIRONMENT` not in
`development`, `dev`, or `local`), `STASIS_API_TOKEN` is required at startup and
OpenAPI/Swagger/ReDoc routes are disabled. When `ENVIRONMENT` is local
development and `STASIS_API_TOKEN` is empty, local requests work without the header.

## System and document endpoints

| Method and path | Behavior |
| --- | --- |
| `GET /health` | Sanitized liveness response (service name, version, horizon; no database/config details). |
| `GET /api/v1/health` | PostgreSQL connectivity and pgvector extension boolean probe (`connected`, `vector_extension_available`; no DB version/error disclosure). |
| `GET /api/v1/documents/` | List persisted document metadata (including conservative same-domain version lineage fields `document_family`, `version_label`, `version_number`, `total_versions`, `previous_version_id`) with optional `?domain=legal\|academic` filter. Requires database. |
| `GET /api/v1/documents/{document_id}/chunks` | Return ordered stored passages. Requires database; unknown ID returns 404. |
| `POST /api/v1/documents/upload` | Multipart PDF plus optional `domain` (`legal` default or `academic`) and jurisdiction/date metadata; returns document metadata (with version lineage) and chunks. |
| `POST /api/v1/documents/compare` | Deterministic indexed-passage diff (`baseDocumentId`, `targetDocumentId`, `includeUnchanged`) across two versions or distinct PDFs using persisted PostgreSQL chunks; unknown ID returns 404. |
| `DELETE /api/v1/documents/{document_id}` | Delete a document (cascading pages/chunks) and its stored PDF cleanly; unknown ID returns 404. |
| `GET /api/v1/documents/storage/reconciliation` | Read-only dry-run audit comparing stored PDFs against DB paths (`orphan_files`, `missing_files`, sanitized folder basename). |

Upload validation returns 415 for non-PDF extension/signature, 413 when the
configured size limit is exceeded, 422 for invalid/control-char filenames or
password-protected/textless PDFs, 409 for a duplicate SHA-256 checksum, and 503
for storage or database failures. Only text-based PDFs are supported; there is no OCR.

## Migrated capabilities

### `POST /api/v1/documents/compare`

Request: `baseDocumentId` (`base_document_id`), `targetDocumentId` (`target_document_id`), and optional `includeUnchanged` (`false` default). No LLM call is made; comparison runs deterministically over persisted `document_chunks` ordered by page and chunk index.

Response: `baseDocument`, `targetDocument`, `relationship` (`"same_family"` or `"cross_document"`), optional `documentFamily`, documented `similarityThresholds`, `summary` (`totalBaseChunks`, `totalTargetChunks`, `unchangedCount`, `modifiedCount`, `addedCount`, `removedCount`), and `changes` (`modified`, `added`, `removed`, `unchanged`, `reordered` flag, `basePassage`/`targetPassage` with `chunkId`/`pageNumber`/`sectionReference`/`content`, and word-level `diffSegments`). Missing document IDs return 404; database failures return 503.

### `POST /api/v1/copilot/`

Request: `query`, optional `domain` (`"legal"` default or `"academic"`), optional
`documentIds` (`document_ids` alias) list, optional ISO `assumedDate` (defaults to
the current date in `DEFAULT_TIMEZONE`), and up to six conversation-history
entries. The API retrieves evidence from PostgreSQL; it does not accept a
client-supplied corpus.

Response: assumed date, abstention flag, direct summary, contextual inference,
verified citations, and a verification notice. No retrieved evidence causes an
explicit abstention without an Ollama call. Non-abstaining model responses must
include verifiable citations grounded against selected passages and extracted
source pages (covering Unicode/math normalization, clipped leading sentences, and
multi-segment ellipsis/sentence quotes alongside numeric, negation, token-loop, and
cross-block integrity guards). Recoverable benign verification misses trigger a
diagnostic retry; after retry exhaustion, valid citations are preserved with a
`Partial citation verification` disclosure or a grounded verification abstention
fallback (`abstentionTriggered: true`) is returned. Missing DB/model configuration
returns 503; Ollama outages/timeouts return 503/504; schema, provider, or hard
integrity verification failures return 502.

### `POST /api/v1/claims/extract`

Request: `documentTitle`, `section`, one-based `page`, `rawText`, and
`jurisdiction`. Response: subject/action/object, modality, optional time
constraint, conditions, exceptions, numerical values, applicable entities,
verbatim quote and `verbatimVerified`. Verification is exact source substring
checking after whitespace normalization; quote length is never treated as
proof.

This extracts a claim from text supplied by the caller. It does not persist
claims or independently establish that the submitted text came from an
official document.

### `POST /api/v1/policy-audit/`

Request: policy text and 1–200 obligations. Response contains a result for each
requested obligation, with a constrained status, excerpt and explanation.
Unknown/duplicate/missing obligation IDs or an excerpt absent from the policy
are rejected. This is a model-assisted comparison, not a compliance
certification.

### `POST /api/v1/agent-workflow/`

Request: `researchObjective`, optional `assumedDate`, optional `domain` (`"legal"` default or `"academic"`), and optional `documentIds` list. The backend enforces domain isolation and scoped retrieval, then performs one structured local Ollama call. Response includes five summary sections for compatibility with the UI, but `executionMode` is always `single_model_call`; verification flags remain false because no independent verification stage runs.

### `POST /api/v1/findings/compare`

Request contains two provisions with source references, text, jurisdiction
and temporal metadata, plus an `asOfDate`. The model classifies semantic
relationship separately from legal relationship. Python computes applicability
from supplied dates/jurisdictions. Missing evidence/context yields uncertainty
or abstention. This comparison is not persisted.

## Explicitly unavailable persistence APIs

These routes return HTTP 501 and do not return success-shaped placeholder
data:

- `GET /api/v1/claims/`
- `GET /api/v1/findings/`
- `POST /api/v1/analysis/jobs`
- `GET /api/v1/analysis/jobs/{job_id}`

Claim/finding storage and a background worker/job table are not implemented.

## Model and service errors

- 422: request/schema validation or invalid PDF text/extraction.
- 404: requested document ID (`chunks`, `delete`, or `compare`) was not found.
- 409: already-ingested PDF checksum.
- 413 / 415: upload size / file type rejected.
- 501: route functionality explicitly not implemented.
- 502: model provider failure or output/provenance validation failure.
- 503: missing required config, database, or file storage service (or missing auth token outside local dev).
- 504: local model inference timed out (`OLLAMA_TIMEOUT_SECONDS`).

The frontend API client reports response `detail` messages; it uses
`VITE_STASIS_API_BASE_URL`, defaulting to `http://localhost:8000/api/v1`.
