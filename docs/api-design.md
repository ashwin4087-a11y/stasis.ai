# STASIS.ai API design

Base path: `/api/v1`. Pydantic schemas reject unknown input fields and expose
camel-case JSON names where those names are part of the frontend contract.
When `STASIS_API_TOKEN` is set, all `/api/v1/*` business routers require the
`X-Stasis-Api-Key` header (checked in constant time; `/health` and
`/api/v1/health` remain public). When `STASIS_API_TOKEN` is empty, local requests
work without the header.

## System and document endpoints

| Method and path | Behavior |
| --- | --- |
| `GET /health` | Process/version/configuration-presence response. Does not connect to PostgreSQL. |
| `GET /api/v1/health` | PostgreSQL and pgvector probe; returns `degraded` if unavailable. |
| `GET /api/v1/documents/` | List persisted document metadata. Requires database. |
| `GET /api/v1/documents/{document_id}/chunks` | Return ordered stored passages. Requires database; unknown ID returns 404. |
| `POST /api/v1/documents/upload` | Multipart PDF plus optional `domain` (`legal` default or `academic`) and jurisdiction/date metadata; returns document and chunks. |

Upload validation returns 415 for non-PDF extension/signature, 413 when the
configured size limit is exceeded, 422 for invalid/password-protected or
textless PDFs, 409 for a duplicate SHA-256 checksum, and 503 for storage or
database failures. Only text-based PDFs are supported; there is no OCR.

## Migrated capabilities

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
source pages. Missing DB/model configuration returns 503; Ollama outages/timeouts
return 503/504; invalid model output or unverified quotes return 502.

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

Request: research objective and optional assumed date. The backend retrieves
evidence and performs one structured local Ollama call. Response includes five
summary sections for compatibility with the UI, but `executionMode` is always
`single_model_call`; verification flags remain false because no independent
verification stage runs.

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
- 409: already-ingested PDF checksum.
- 413 / 415: upload size / file type rejected.
- 501: route functionality explicitly not implemented.
- 502: model provider failure or output/provenance validation failure.
- 503: missing required config, database, or file storage service.

The frontend API client reports response `detail` messages; it uses
`VITE_STASIS_API_BASE_URL`, defaulting to `http://localhost:8000/api/v1`.
