# STASIS.ai Public Evaluator Mode — Operations & Security Runbook

This runbook governs **Public Evaluator Mode** (`STASIS_EVALUATOR_MODE=true`), which lets external evaluators access a read-only demo instance over a single Tailscale Funnel HTTPS endpoint using one shared password—without exposing private development documents, write/upload/admin routes, PostgreSQL, or Ollama.

> [!CAUTION]
> Do **not** run `tailscale funnel` until every item in the **Pre-Exposure Checklist** (Section 10) is verified, especially restricting PostgreSQL (`5432`) to `localhost` only.

---

## 1. Architecture Summary & Single-Worker Requirement

```text
External Evaluator Browser (HTTPS only)
   │
   ▼
Tailscale Funnel (`https://<node>.<tailnet>.ts.net:8443` -> `127.0.0.1:8001`)
   │  (Private Tailscale Serve stays untouched on `:443` -> `127.0.0.1:5173`)
   ▼
FastAPI Evaluator Server (`127.0.0.1:8001`, `--workers 1`)
   ├── Serves built frontend `dist/` + `/robots.txt`
   ├── Auth routes: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`
   ├── Public health: `GET /health`, `GET /api/v1/health` -> `{"status":"ok"}`
   ├── Read-only allowlist (`role=evaluator`):
   │     `GET /api/v1/documents/`
   │     `GET /api/v1/documents/{document_id}/chunks`
   │     `POST /api/v1/documents/compare`
   │     `POST /api/v1/copilot/` (rate-limited + concurrency-capped)
   ├── Default-deny: `401` unauthenticated, `403` for upload/delete/write/admin/Legal Tools/raw LLM
   └── Connects ONLY to `STASIS_EVALUATOR_DATABASE_URL` (`stasis_demo`, `SELECT`-only DB role)
         ├── PostgreSQL + pgvector (`127.0.0.1:5432` ONLY)
         └── Ollama (`127.0.0.1:11434` ONLY)
```

### Single-Worker Constraint (`--workers 1`)
Evaluator mode **must** run with **`--workers 1`**:
- `LoginRateLimiter` (per-IP + global failure lockout), `SlidingWindowRateLimiter` (Copilot), and the global `asyncio.Semaphore` (`STASIS_EVALUATOR_COPILOT_CONCURRENCY=1` or `2`) are in-process controls. Multiple Uvicorn workers would multiply limits and concurrency by the worker count and overload Ollama on a single laptop.
- Embedding (`all-MiniLM-L6-v2`) and cross-encoder (`ms-marco-MiniLM-L-6-v2`) models are loaded per worker process.

No feature in evaluator mode requires multiple workers.

---

## 2. Hard Prerequisite: Restrict PostgreSQL & Ollama to Localhost Only

Observed during Phase 0 on this Windows host: Ollama was already bound to `127.0.0.1:11434`, **but PostgreSQL (`5432`) was listening on `0.0.0.0:5432` and `:::5432`**.

### Restrict PostgreSQL to `localhost`
1. Locate `postgresql.conf` in your PostgreSQL data directory (typically `C:\Program Files\PostgreSQL\<version>\data\postgresql.conf`).
2. Edit `listen_addresses`:
   ```ini
   listen_addresses = 'localhost'
   ```
3. Confirm `pg_hba.conf` allows only local loopback (`127.0.0.1/32` and `::1/128`) with **`scram-sha-256`** authentication (do not leave `trust` enabled).
4. Restart the PostgreSQL Windows service from an **elevated Administrator PowerShell** prompt:
   ```powershell
   Restart-Service postgresql-x64-18
   ```
5. **Verify listening addresses (hard gate before exposure):**
   ```powershell
   Get-NetTCPConnection -LocalPort 5432, 11434 -State Listen |
     Sort-Object LocalPort |
     Select-Object LocalAddress, LocalPort, OwningProcess
   ```
   Every row for port `5432` and `11434` **must** show `127.0.0.1` or `::1`. If `0.0.0.0` or `::` appears for `5432`, **stop and fix before proceeding**.

---

## 3. Dedicated Demo Database & Read-Only PostgreSQL Role (`SELECT` Only)

All allowed evaluator routes (`GET /api/v1/documents/`, `GET /api/v1/documents/{id}/chunks`, `POST /api/v1/documents/compare`, `POST /api/v1/copilot/`, and `GET /api/v1/health`) execute **read-only (`SELECT`) queries** against PostgreSQL. Zero evaluator routes write to the database.

Run the following SQL as a PostgreSQL superuser (`psql -U postgres -h 127.0.0.1`):

```sql
-- 1. Create dedicated demo database and owner role (used ONLY for migrations and seeding)
CREATE ROLE stasis_demo_owner WITH LOGIN PASSWORD '<STRONG_OWNER_PASSWORD>';
CREATE DATABASE stasis_demo OWNER stasis_demo_owner;

\c stasis_demo
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Apply Alembic migrations first (see commands below), THEN create the runtime read-only role:
CREATE ROLE stasis_evaluator_ro WITH LOGIN PASSWORD '<STRONG_RO_PASSWORD>';

REVOKE ALL ON DATABASE stasis_demo FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE stasis_demo TO stasis_evaluator_ro;
GRANT USAGE ON SCHEMA public TO stasis_evaluator_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO stasis_evaluator_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE stasis_demo_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO stasis_evaluator_ro;
```

Run migrations as `stasis_demo_owner` (not as `stasis_evaluator_ro`):

```powershell
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\.venv\Lib\site-packages"
$env:DATABASE_URL = "postgresql+psycopg://stasis_demo_owner:<STRONG_OWNER_PASSWORD>@127.0.0.1:5432/stasis_demo"
Set-Location backend
python -S -m alembic upgrade head
```

Set `STASIS_EVALUATOR_DATABASE_URL` in the evaluator runtime environment to use the **`stasis_evaluator_ro` (`SELECT`-only)** role:

```text
STASIS_EVALUATOR_DATABASE_URL=postgresql+psycopg://stasis_evaluator_ro:<STRONG_RO_PASSWORD>@127.0.0.1:5432/stasis_demo
```

---

## 4. Seeded Demo Corpus (Real Documents Only)

Seed `stasis_demo` as `stasis_demo_owner` using [backend/scripts/seed_demo_db.py](../backend/scripts/seed_demo_db.py) (with a dedicated `STORAGE_DIR`, e.g., `./storage_demo`, completely separate from dev `./storage`):

```powershell
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\.venv\Lib\site-packages"
$env:STASIS_EVALUATOR_DATABASE_URL = "postgresql+psycopg://stasis_demo_owner:<STRONG_OWNER_PASSWORD>@127.0.0.1:5432/stasis_demo"
Set-Location backend
python -S scripts\seed_demo_db.py --storage-dir .\storage_demo
```

### Seeded Documents Inventory (Strict Public Demo Corpus — 11 Documents, 109 Chunks)

> [!IMPORTANT]
> Standalone bare Acts from India Code (`indiacode.gov.in`) and Ministry of Labour (`labour.gov.in`) are intentionally **excluded** unless explicit redistribution permission is obtained. The 3 Gazette notifications below preserve official attribution and have their copyright reuse basis explicitly **flagged for legal review**.

| Title | File | Domain | Source URL | Licence / Terms | Retrieved On | Commencement / Temporal Notes |
|---|---|---|---|---|---|---|
| Attention Is All You Need (Vaswani et al., 2017) | `test-documents/attention-is-all-you-need.pdf` | `academic` | `https://arxiv.org/abs/1706.03762` | arXiv.org perpetual, non-exclusive license | Local repo baseline (`2026-12-02`) | Preprint (`2017-06-12`); academic domain ignores temporal filtering |
| Gazette Notification S.O. 5322(E) — Code on Wages, 2019 Commencement | `demo-corpus/gazette/SO_5322E_2025-11-21_Code_on_Wages.pdf` | `legal` | `https://egazette.gov.in/WriteReadData/2025/267885.pdf` | Reuse basis flagged for legal review (asserted under Indian Copyright Act, 1957 s. 52(1)(q)(i) for Official Gazette non-Act notification); Attribution: Controller of Publications, Gazette of India (`CG-DL-E-21112025-267885`) | `2026-12-08` | Published & effective `2025-11-21`; appoints Code on Wages provisions into force |
| Gazette Notification S.O. 5320(E) — Industrial Relations Code, 2020 Commencement | `demo-corpus/gazette/SO_5320E_2025-11-21_Industrial_Relations_Code.pdf` | `legal` | `https://egazette.gov.in/WriteReadData/2025/267883.pdf` | Reuse basis flagged for legal review (asserted under Indian Copyright Act, 1957 s. 52(1)(q)(i) for Official Gazette non-Act notification); Attribution: Controller of Publications, Gazette of India (`CG-DL-E-21112025-267883`) | `2026-12-08` | Published & effective `2025-11-21`; appoints Industrial Relations Code into force |
| Gazette Notification S.O. 5319(E) — Code on Social Security, 2020 Commencement | `demo-corpus/gazette/SO_5319E_2025-11-21_Social_Security_Code.pdf` | `legal` | `https://egazette.gov.in/WriteReadData/2025/267882.pdf` | Reuse basis flagged for legal review (asserted under Indian Copyright Act, 1957 s. 52(1)(q)(i) for Official Gazette non-Act notification); Attribution: Controller of Publications, Gazette of India (`CG-DL-E-21112025-267882`) | `2026-12-08` | Published & effective `2025-11-21`; appoints Code on Social Security provisions into force |
| Code on Wages, 2019 — Commencement History (Educational Commentary) | `demo-corpus/commentary/Code_on_Wages_Commencement_History_Commentary.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (original commentary) | Original STASIS.ai Educational Commentary — Non-Statutory Evaluation Material | `2026-12-08` | Operative from `2025-11-21` (`publication_date: null`) |
| Industrial Relations Code, 2020 — Commencement Overview (Educational Commentary) | `demo-corpus/commentary/Industrial_Relations_Code_Commencement_Commentary.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (original commentary) | Original STASIS.ai Educational Commentary — Non-Statutory Evaluation Material | `2026-12-08` | Operative from `2025-11-21` (`publication_date: null`) |
| Code on Social Security, 2020 — Phased Commencement Overview (Educational Commentary) | `demo-corpus/commentary/Code_on_Social_Security_Commencement_Commentary.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (original commentary) | Original STASIS.ai Educational Commentary — Non-Statutory Evaluation Material | `2026-12-08` | Operative from `2025-11-21` (`publication_date: null`) |
| Historical Transition: Legacy Wage Acts to the Code on Wages, 2019 | `demo-corpus/commentary/Historical_Transition_Wage_Laws_Commentary.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (original commentary) | Original STASIS.ai Educational Commentary — Non-Statutory Evaluation Material | `2026-12-08` | Date bounds `null` (available in both historical and current queries) |
| Methodology Guide: Distinguishing Historical vs Operative Legal Provisions in STASIS | `demo-corpus/commentary/Distinguishing_Historical_vs_Operative_Provisions_Guide.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (original commentary) | Original STASIS.ai Educational Commentary — Non-Statutory Evaluation Material | `2026-12-08` | Date bounds `null` (available across all `assumedDate` queries) |
| Synthetic Wage Compliance Reference Framework v1 | `demo-corpus/synthetic/Synthetic_Wage_Compliance_Framework_v1.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (synthetic fixture) | STASIS.ai Synthetic Evaluation Document — Not Statutory Text | `2026-12-08` | Historical baseline `2020-01-01` until `2025-11-21` (exclusive) |
| Synthetic Wage Compliance Reference Framework v2 | `demo-corpus/synthetic/Synthetic_Wage_Compliance_Framework_v2.pdf` | `legal` | `https://github.com/ashwin4087-a11y/stasis.ai` (synthetic fixture) | STASIS.ai Synthetic Evaluation Document — Not Statutory Text | `2026-12-08` | Operative baseline from `2025-11-21` (`effective_until: null`) |

### `--manifest` JSON Schema (`backend/scripts/seed_demo_db.py`)

Create a JSON file containing an array of document objects and pass `--manifest path\to\manifest.json`. Only the exact keys listed below are read by `_load_manifest()` in [seed_demo_db.py](../backend/scripts/seed_demo_db.py):

| Key | Requirement | Type / Format | Notes |
|---|---|---|---|
| `path` | **Required** | String (repo-relative or absolute path) | Must point to an existing extractable PDF file; DB `title` is derived from filename stem |
| `title` | **Required** | String | Recorded in seeding summary output |
| `source_url` | **Required** | String | Official source URL recorded in seeding summary output |
| `license` | **Required** | String | Verified licence/terms recorded in seeding summary output |
| `domain` | Optional | `"legal"` or `"academic"` (default `"academic"`) | Selects domain retrieval profile |
| `jurisdiction` | Optional | String or `null` (max 128 chars) | e.g., `"India (Central)"` or `"Academic ML"` |
| `publication_date` | Optional | `"YYYY-MM-DD"` or `null` | ISO date parsed via `date.fromisoformat()` |
| `commencement_date` | Optional | `"YYYY-MM-DD"` or `null` | ISO date parsed via `date.fromisoformat()` |
| `effective_from` | Optional | `"YYYY-MM-DD"` or `null` | ISO date parsed via `date.fromisoformat()` |
| `effective_until` | Optional | `"YYYY-MM-DD"` or `null` | ISO date parsed via `date.fromisoformat()` |

> [!NOTE]
> `retrieved_on` and `commencement_notes` are **not** currently parsed by `seed_demo_db.py` (nor stored as columns in PostgreSQL). Record retrieval dates and commencement notes in the **Seeded Documents Inventory** table above.

#### Temporal Date Filtering Semantics (`backend/app/services/retrieval.py`)
- Temporal filtering applies only to `domain: "legal"` (`academic` queries ignore date bounds).
- When `as_of_date` is queried on `legal` documents, each populated date column is evaluated as:
  - `publication_date <= as_of_date` (**inclusive**; `null` allows any date)
  - `commencement_date <= as_of_date` (**inclusive**; `null` allows any date)
  - `effective_from <= as_of_date` (**inclusive**; `null` allows any date)
  - `effective_until > as_of_date` (**exclusive** end bound; `null` means no expiry)
- **Repeal / handover example:** Setting `effective_until: "2025-11-21"` on a repealed Act keeps it active through `2025-11-20` and excludes it starting on `2025-11-21` (`2025-11-21 > 2025-11-21` is false), while the replacing statute with `commencement_date: "2025-11-21"` and `effective_from: "2025-11-21"` becomes active on `2025-11-21`.

Example manifest snippet:

```json
[
  {
    "path": "test-documents/<verified-statute>.pdf",
    "title": "<Verified Act Title>",
    "domain": "legal",
    "source_url": "<Verified official URL>",
    "license": "<Verified site terms>",
    "jurisdiction": "India (Central)",
    "publication_date": "2019-08-08",
    "commencement_date": "2025-11-21",
    "effective_from": "2025-11-21",
    "effective_until": null
  }
]
```

After seeding, grant `SELECT` on any tables if not already covered by `ALTER DEFAULT PRIVILEGES`, then clear `DATABASE_URL` and switch `STASIS_EVALUATOR_DATABASE_URL` to the `stasis_evaluator_ro` credentials before launching evaluator mode.

---

## 5. CSP & Self-Hosted Frontend Verification

Evaluator mode enforces this strict Content-Security-Policy on all responses:

```text
default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'
```

- External Google Fonts `<link>` tags (`fonts.googleapis.com` / `fonts.gstatic.com`) were removed from [index.html](../index.html) so the built frontend loads **zero external resources** (no external scripts, fonts, stylesheets, or images).
- The inline favicon in [index.html](../index.html) uses `data:image/svg+xml` (explicitly allowed by `img-src 'self' data:`), and local UI assets live under `/assets/*` and `/src/assets/*`.

---

## 6. Starting Public Evaluator Mode (`127.0.0.1:8001`)

### Step A — Build the Frontend Bundle (Zero Secrets in `dist/`)

From the repository root:

```powershell
Remove-Item Env:VITE_STASIS_API_TOKEN -ErrorAction SilentlyContinue
$env:VITE_STASIS_API_BASE_URL = "/api/v1"
npm run build
Remove-Item Env:VITE_STASIS_API_BASE_URL -ErrorAction SilentlyContinue
```

### Step B — Start Single-Worker Evaluator FastAPI on Loopback

Create a dedicated environment (or `backend/.env.evaluator` — ensure it matches `.gitignore` rules, e.g., `.env.evaluator` matching `.env.*` in [`.gitignore`](../.gitignore)):

```powershell
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\.venv\Lib\site-packages"
$env:ENVIRONMENT = "production"
$env:STASIS_EVALUATOR_MODE = "true"
# Prefer STASIS_EVALUATOR_PASSWORD_HASH (`scrypt$<salt_hex>$<digest_hex>`) in `backend/.env.evaluator` (or set STASIS_EVALUATOR_PASSWORD >= 20 chars):
$env:STASIS_EVALUATOR_PASSWORD_HASH = "scrypt$<SALT_HEX>$<DIGEST_HEX>"
$env:STASIS_EVALUATOR_SESSION_SECRET = "<MIN_32_CHAR_RANDOM_SECRET>"
$env:STASIS_EVALUATOR_DATABASE_URL = "postgresql+psycopg://stasis_evaluator_ro:<STRONG_RO_PASSWORD>@127.0.0.1:5432/stasis_demo"
$env:STASIS_EVALUATOR_COOKIE_SECURE = "true"
$env:STASIS_EVALUATOR_COOKIE_SAMESITE = "strict"
$env:STASIS_EVALUATOR_TRUSTED_PROXY_HOPS = "1"
$env:STASIS_EVALUATOR_COPILOT_CONCURRENCY = "1"
$env:STASIS_EVALUATOR_HOST = "127.0.0.1"
$env:STASIS_EVALUATOR_PORT = "8001"
$env:PRELOAD_LOCAL_MODELS = "true"
$env:HF_HUB_OFFLINE = "1"
$env:TRANSFORMERS_OFFLINE = "1"
$env:STORAGE_DIR = "./storage_demo"
# Clear dev DATABASE_URL so startup isolation check passes cleanly:
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue

Set-Location backend
python -S -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --workers 1
```

---

## 7. Verifying Forwarded Client IP Headers Under Tailscale Funnel

`STASIS_EVALUATOR_TRUSTED_PROXY_HOPS` controls how `extract_client_ip()` reads forwarded headers (`X-Forwarded-For`, fallback `X-Real-IP` / `Forwarded`) **only when the direct TCP peer is loopback (`127.0.0.1` / `::1`)**.

During your **first supervised Funnel request**:
1. Submit a test failed login from your phone (on cellular data, off local Wi-Fi) and inspect the Uvicorn log line:
   `Evaluator login failed (client_ip=... ip_failures=1 total_failures=1).`
2. Compare `client_ip` in the log with your phone's external cellular IP (`whatismyip`).
3. If `client_ip` logs `127.0.0.1` or an unexpected hop instead of your phone's external IP, check whether Funnel sends `X-Forwarded-For` with multiple hops or omits it, and tune `STASIS_EVALUATOR_TRUSTED_PROXY_HOPS` (`0` to ignore forwarded headers completely, `1` for single proxy hop, `2` if an extra hop is appended). Remember the global failure lockout still protects login even if client IPs vary.

---

## 8. Tailscale Funnel Enable, Disable & Kill-Switch Commands (`Tailscale 1.106.4`)

> [!IMPORTANT]
> Do **not** run these commands until approved. Notice Tailscale Funnel is distinct from Tailscale Serve: keep your private dev workflow off Funnel.

**Enable public HTTPS Funnel on HTTPS port `8443` forwarding to `127.0.0.1:8001` only (preserving private Serve on `:443`):**
```powershell
& "C:\Program Files\Tailscale\tailscale.exe" funnel --bg --https=8443 8001
& "C:\Program Files\Tailscale\tailscale.exe" funnel status
& "C:\Program Files\Tailscale\tailscale.exe" serve status
```

**Disable Funnel cleanly after evaluation (without affecting private `:443` Serve):**
```powershell
& "C:\Program Files\Tailscale\tailscale.exe" funnel --https=8443 8001 off
# (Tailscale CLI also supports: `tailscale funnel --https=8443 off`)
& "C:\Program Files\Tailscale\tailscale.exe" funnel status
& "C:\Program Files\Tailscale\tailscale.exe" serve status
```

> [!WARNING]
> Do **not** run `tailscale funnel reset` or `tailscale serve reset` for routine shutdown because `reset` affects shared serve/funnel state, including your private `:443` Serve route.

**Emergency Full Kill Switch (only if immediate complete cutoff of both Funnel, Serve, and `127.0.0.1:8001` is required):**
```powershell
& "C:\Program Files\Tailscale\tailscale.exe" funnel --https=8443 8001 off
Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

---

## 9. Rotating Password and Session Secret

1. Generate new random values in PowerShell / Python:
   ```powershell
   # Generate new >=32-char SESSION_SECRET:
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   # Generate new >=20-char password:
   python -c "import secrets; print(secrets.token_urlsafe(24))"
   ```
   *(Optional scrypt hash mode using `STASIS_EVALUATOR_PASSWORD_HASH`:)*
   ```powershell
   $env:PYTHONPATH = "$PWD\backend"
   python -S -c "import getpass; from app.core.evaluator import hash_evaluator_password; print(hash_evaluator_password(getpass.getpass()))"
   ```
2. Update `STASIS_EVALUATOR_PASSWORD` (or `STASIS_EVALUATOR_PASSWORD_HASH`) and `STASIS_EVALUATOR_SESSION_SECRET`.
3. Restart the `127.0.0.1:8001` evaluator Uvicorn process. Rotating `STASIS_EVALUATOR_SESSION_SECRET` immediately invalidates every active evaluator session cookie (`401`).

---

## 10. Mandatory Pre-Exposure Checklist

- [x] **HARD BLOCKER:** `Get-NetTCPConnection -LocalPort 5432, 11434 -State Listen` confirms **only** `127.0.0.1` / `::1` (zero `0.0.0.0` or `::` listeners on Postgres or Ollama).
- [x] `stasis_demo` PostgreSQL database exists, migrations applied, 11-document demo corpus seeded, and runtime `STASIS_EVALUATOR_DATABASE_URL` connects using the **`SELECT`-only** role (`stasis_evaluator_ro`).
- [x] Shared evaluator password is `>= 20` characters (`STASIS_EVALUATOR_PASSWORD_HASH` scrypt stored in gitignored `backend/.env.evaluator`) and `STASIS_EVALUATOR_SESSION_SECRET` is `>= 32` characters.
- [x] `STASIS_EVALUATOR_COOKIE_SECURE=true` and `STASIS_EVALUATOR_COOKIE_SAMESITE="strict"`.
- [x] Built `dist/` verified on `http://127.0.0.1:8001` and `https://ashhh-1.tailcf0f53.ts.net:8443` with strict CSP, zero external resource loads, zero post-login console errors, and zero secrets in `dist/assets/*.js`.
- [x] Evaluator server running as `--workers 1` on `127.0.0.1:8001` only (`8000` dev server not exposed).
- [x] Funnel enabled on `--https=8443 8001` while private `:443` Serve (`127.0.0.1:5173`) remains untouched; disable via `tailscale funnel --https=8443 8001 off`.
