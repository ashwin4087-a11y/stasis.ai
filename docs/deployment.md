# STASIS.ai Production Deployment Guide

This guide describes how to deploy STASIS.ai in production **without Docker** and **without adding a separate user-login database**, while keeping `STASIS_API_TOKEN` and database credentials completely out of browser-side React code.

---

## 1. Architecture and Trust Boundaries

```text
Browser (HTTPS only — zero secrets in JS bundle)
   │  VITE_STASIS_API_BASE_URL="/api/v1"
   │  (VITE_STASIS_API_TOKEN unset)
   ▼
Reverse Proxy (Caddy or Nginx, public :443 TLS)
   │  1. Terminates HTTPS and applies edge access control
   │  2. Serves static frontend bundle from `dist/` with SPA fallback
   │  3. Proxies `/health` and `/api/v1/*` to `127.0.0.1:8000`
   │  4. Overwrites `X-Stasis-Api-Key` with server-side `STASIS_API_TOKEN`
   ▼
FastAPI / Uvicorn (`127.0.0.1:8000` loopback only)
   ├── PostgreSQL + pgvector (loopback or private TLS link)
   ├── Persistent `STORAGE_DIR` (uploaded PDFs)
   └── Ollama inference (`127.0.0.1:11434` or private HTTPS host)
```

### Core Security Assumptions

1. **No secrets in React:** Vite embeds every `VITE_*` variable into static files under `dist/`. Leave `VITE_STASIS_API_TOKEN` unset in production builds and route requests through a same-origin proxy (`VITE_STASIS_API_BASE_URL="/api/v1"`).
2. **Edge access control at the proxy:** Because STASIS.ai uses a single shared backend service token (`STASIS_API_TOKEN`) rather than per-user accounts or RBAC, anyone permitted past the reverse proxy gains workspace access. Restrict proxy access using reverse-proxy authentication (Basic Auth over TLS, OIDC/`forward_auth`, mTLS) or private network boundaries (VPN / Tailscale / corporate allowlist).
3. **Loopback-only backend & private data services:** Bind Uvicorn to `127.0.0.1:8000` and firewall PostgreSQL (`5432`) and Ollama (`11434`) off public network interfaces so external clients cannot bypass proxy access control or token injection.
4. **Header overwrite:** The proxy must explicitly set (overwrite) `X-Stasis-Api-Key` on upstream requests to `127.0.0.1:8000` so spoofed client headers cannot be relied upon or forged.

---

## 2. Production Environment Variable Checklist

Keep **browser build variables** strictly separate from **server-only secrets**.

### Frontend Build Variables (Browser-Safe Only)

| Variable | Production Value | Notes |
| --- | --- | --- |
| `VITE_STASIS_API_BASE_URL` | `"/api/v1"` | Same-origin relative path routed to FastAPI via reverse proxy (`/health` and `/api/v1/*`). |
| `VITE_STASIS_API_TOKEN` | *(unset)* | **Never set in production.** Leaving it unset ensures `X-Stasis-Api-Key` is never compiled into `dist/`. |

### Backend Server Variables (`backend/.env` or systemd/process environment)

| Variable | Classification | Production Value / Guidance |
| --- | --- | --- |
| `ENVIRONMENT` | Config | `"production"` (fails closed if `STASIS_API_TOKEN` is missing; disables `/docs`, `/redoc`, and `/api/v1/openapi.json`). |
| `STASIS_API_TOKEN` | **Server-only secret** | High-entropy random token (for example generated via `python -c "import secrets; print(secrets.token_urlsafe(32))"`). Shared **only** with FastAPI and the reverse proxy. |
| `DATABASE_URL` | **Server-only secret** | `postgresql+psycopg://<user>:<password>@<private-host>:5432/<db>` (with TLS/private network if remote). |
| `DB_CONNECT_TIMEOUT_SECONDS` | Config | `5` (positive integer libpq connect timeout for PostgreSQL). |
| `ALLOWED_ORIGINS` | Security | `["https://stasis.example.com"]` (or `[]` when strictly same-origin). Never include `"*"` or `http://localhost:*` in production. |
| `STORAGE_DIR` | Storage | Explicit persistent directory (e.g., `/var/lib/stasis/storage`), owned by the backend service user. |
| `MAX_UPLOAD_SIZE_MB` | Config | `25` (reverse proxy upload limit must be higher, e.g., `30 MB`). |
| `PRELOAD_LOCAL_MODELS` | Config | `true` (loads Sentence Transformer and Cross-Encoder models during startup rather than delaying the first request). |
| `SENTENCE_TRANSFORMER_MODEL_NAME` | Config | `sentence-transformers/all-MiniLM-L6-v2` (must match `EMBEDDING_DIMENSIONS=384` and database schema). |
| `CROSS_ENCODER_MODEL_NAME` | Config | `cross-encoder/ms-marco-MiniLM-L-6-v2`. |
| `OLLAMA_BASE_URL` | Inference | `http://127.0.0.1:11434` (local GPU host) or `https://<private-ollama-host>` (never non-loopback plaintext `http://`). |
| `OLLAMA_MODEL` | Inference | `qwen2.5:3b` (minimum tested) or larger Ollama model as hardware allows. |
| `OLLAMA_TIMEOUT_SECONDS` | Inference | `120` (reverse proxy read timeout must be higher, e.g., `150s`). |

---

## 3. Build Frontend Static Assets

From the repository root:

```bash
npm ci
VITE_STASIS_API_BASE_URL="/api/v1" npm run build
```

Confirm `VITE_STASIS_API_TOKEN` is unset in the build shell and verify no secret token appears in `dist/`.

---

## 4. Database Setup, Migrations, and Persistent Storage

1. **PostgreSQL + pgvector:** Ensure PostgreSQL is reachable only on loopback or a private network, with `pgvector` enabled in the target database:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
2. **Pre-migration backup:** Always snapshot the database (`pg_dump`) and `STORAGE_DIR` before upgrading an existing environment.
3. **Run migrations:**
   ```bash
   cd backend
   .venv/bin/python -m alembic upgrade head
   ```
4. **Coordinated backups:** Extracted metadata, pages, chunks, and embeddings live in PostgreSQL while original PDFs live on disk under `STORAGE_DIR`. Back up PostgreSQL and `STORAGE_DIR` together on the same schedule so document rows and stored PDFs remain consistent. You can audit path parity anytime using `GET /api/v1/documents/storage/reconciliation` (authenticated via `X-Stasis-Api-Key`).

---

## 5. FastAPI Loopback Startup

Run Uvicorn bound strictly to loopback (`127.0.0.1`) with proxy header forwarding enabled:

```bash
cd /srv/stasis.ai/backend
.venv/bin/uvicorn app.main:app \
  --host 127.0.0.1 \
  --port 8000 \
  --proxy-headers \
  --forwarded-allow-ips=127.0.0.1
```

Notes:
- FastAPI emits sanitized startup warnings (never logging URLs, passwords, or tokens) if `ENVIRONMENT` is non-development and `ALLOWED_ORIGINS` still contains `http://` / `localhost` origins or `OLLAMA_BASE_URL` uses plaintext HTTP to a non-loopback host.
- Run under a process supervisor such as `systemd` with `EnvironmentFile=/etc/stasis/backend.env` (`chmod 600`) so restarts and log capture are managed cleanly.

---

## 6. Reverse Proxy Configuration

Both examples below:
- Terminate HTTPS/TLS and enforce edge access control before requests reach the app or API.
- Serve `dist/` with SPA fallback (`index.html`).
- Proxy `/health` and `/api/v1/*` to `127.0.0.1:8000`.
- Enforce **at least 30 MB** request body size (above `MAX_UPLOAD_SIZE_MB=25`).
- Enforce **at least 150s** upstream read timeout (above `OLLAMA_TIMEOUT_SECONDS=120`).
- Inject and overwrite `X-Stasis-Api-Key` from server-side configuration.

### Option A: Complete Caddy Configuration (`/etc/caddy/Caddyfile`)

Requires Caddy v2.10.0 or later because the configuration uses the `request_body` directive.

Store `STASIS_API_TOKEN` and the hashed edge password in a root-readable Caddy environment file (`chmod 600`), never in frontend files.

```caddyfile
stasis.example.com {
	# Automatic HTTPS certificate management via Caddy.
	encode gzip zstd

	# Baseline transport and browser security headers.
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		X-Frame-Options "DENY"
		-Server
	}

	# Allow 25 MB PDF uploads plus multipart overhead.
	request_body {
		max_size 30MB
	}

	# Optional public unauthenticated liveness check for external monitors;
	# remove or place behind basic_auth if liveness should also require edge login.
	handle /health {
		reverse_proxy 127.0.0.1:8000 {
			transport http {
				read_timeout 150s
				response_header_timeout 150s
			}
		}
	}

	# Edge access control for UI and API routes (replace with forward_auth/OIDC or VPN/IP ACL if preferred).
	handle {
		basic_auth {
			# Generate hash via: caddy hash-password
			research-operator {$STASIS_PROXY_PASSWORD_HASH}
		}

		handle /api/v1/* {
			reverse_proxy 127.0.0.1:8000 {
				# `header_up Field Value` replaces any client-supplied X-Stasis-Api-Key header.
				header_up X-Stasis-Api-Key {$STASIS_API_TOKEN}
				header_up X-Forwarded-Proto {scheme}
				transport http {
					read_timeout 150s
					write_timeout 150s
					response_header_timeout 150s
				}
			}
		}

		handle {
			root * /srv/stasis.ai/dist
			try_files {path} /index.html
			file_server
		}
	}
}
```

### Option B: Complete Nginx Configuration (`/etc/nginx/sites-available/stasis.conf`)

Keep `/etc/nginx/stasis-api-key.conf` readable only by root/Nginx (`chmod 600`) or generate it at service start from your secret store.

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name stasis.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name stasis.example.com;

    ssl_certificate     /etc/letsencrypt/live/stasis.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/stasis.example.com/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    # Baseline security headers.
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Frame-Options "DENY" always;

    # Allow 25 MB PDF uploads plus multipart overhead.
    client_max_body_size 30m;

    # Edge access control (replace with auth_request/SSO or private IP allow/deny rules as required).
    auth_basic "STASIS.ai Restricted Workspace";
    auth_basic_user_file /etc/nginx/.htpasswd-stasis;

    location = /health {
        auth_basic off;
        proxy_pass http://127.0.0.1:8000/health;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 150s;
        proxy_send_timeout 150s;
    }

    location /api/v1/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Overwrites any client-supplied X-Stasis-Api-Key header with the server-side token.
        proxy_set_header X-Stasis-Api-Key "<REPLACE_WITH_STASIS_API_TOKEN>";

        proxy_connect_timeout 10s;
        proxy_send_timeout 150s;
        proxy_read_timeout 150s;
    }

    location / {
        root /srv/stasis.ai/dist;
        try_files $uri /index.html;
    }
}
```

---

## 7. Local Ollama vs. Private Production Inference

- **Local development:** Ollama runs on developer hardware (`OLLAMA_BASE_URL="http://localhost:11434"`, `OLLAMA_MODEL="qwen2.5:3b"`).
- **Production inference:** `OllamaLLMService` uses Ollama's `/api/generate` endpoint with structured JSON schema `format` constraints (not OpenAI `/v1/chat/completions`). In production:
  - Prefer running Ollama on the same host (`OLLAMA_BASE_URL="http://127.0.0.1:11434"`, firewall port `11434` closed externally) or across an HTTPS/VPN private tunnel (`https://ollama.internal`).
  - Set `PRELOAD_LOCAL_MODELS=true` so `all-MiniLM-L6-v2` and `ms-marco-MiniLM-L-6-v2` load once at startup rather than on the first request.
  - Size GPU/RAM and `OLLAMA_TIMEOUT_SECONDS` for concurrent users; consider a larger Qwen model (`qwen2.5:7b` or `14b`) on GPU hosts if latency budget allows.

---

## 8. Deployment Verification and Rollback

### Verification Checklist

1. **Direct loopback health & auth check (from the host):**
   ```bash
   curl -s http://127.0.0.1:8000/api/v1/health
   # Expect connected=true and vector_extension_available=true
   curl -i http://127.0.0.1:8000/api/v1/documents/
   # Expect HTTP 401 when X-Stasis-Api-Key is missing
   ```
2. **External proxy & TLS checks:**
   - Confirm `https://stasis.example.com/health` returns `200` and `/docs` / `/api/v1/openapi.json` return `404`.
   - Confirm unauthenticated access without proxy credentials is rejected at the proxy.
   - Confirm passing a bogus `X-Stasis-Api-Key` header through an authenticated proxy session still succeeds cleanly because the proxy overwrites it with the real `STASIS_API_TOKEN` (and fails closed `401` if proxy injection is misconfigured).
   - Inspect built assets in `dist/assets/*.js` to confirm `STASIS_API_TOKEN` does not appear anywhere in client JavaScript.

### Rollback Procedure

1. Stop the new Uvicorn service cleanly and check out the previous known-good release commit/tag.
2. Restore the previous frontend `dist/` bundle.
3. If the failed release included a schema migration (`alembic upgrade`), restore the pre-deployment PostgreSQL backup (`pg_restore` / `psql`) paired with the matching `STORAGE_DIR` snapshot before restarting Uvicorn, or run `alembic downgrade` only if you have verified the downgrade path on staging.
4. Restart Uvicorn (`127.0.0.1:8000`), reload Caddy/Nginx, and verify `/api/v1/health` returns `"status": "ok"`.

---

## 9. Private Tailscale Serve Setup (Windows Host)

For private single-operator or tailnet-only access on Windows without exposing public ports, Tailscale Serve can terminate private HTTPS on your `*.ts.net` MagicDNS hostname while FastAPI, PostgreSQL (`pgvector`), and Ollama remain bound to localhost.

- **Never use `tailscale funnel` on `:443`** for private deployments (`funnel` exposes the target port to the public internet and overwrites `:443` Serve). If exposing the read-only Public Evaluator Mode concurrently on `:8443` → `127.0.0.1:8001`, follow [docs/evaluator-runbook.md](evaluator-runbook.md).
- [vite.config.ts](../vite.config.ts) permits `.ts.net` hostnames and proxies `/api/v1` and `/health` to `http://127.0.0.1:8000` in both `server` (`5173`) and `preview` (`4173`) modes.
- Keep `backend/.env` at local defaults or ensure `ENVIRONMENT="development"` with `STASIS_API_TOKEN` empty when using Tailscale Serve directly (because Tailscale Serve alone does not inject `X-Stasis-Api-Key`). For `ENVIRONMENT="production"`, place Caddy v2.10.0+ or Nginx in front of FastAPI as shown in Section 6.

### Repeatable Startup Script

From the repository root in PowerShell:

```powershell
# Development server mode (127.0.0.1:5173) without modifying Tailscale Serve:
.\scripts\start-private-tailscale.ps1 -Mode dev

# Built production bundle preview mode (builds dist/ first, then serves on 127.0.0.1:4173):
.\scripts\start-private-tailscale.ps1 -Mode preview

# Opt in to enabling Tailscale Serve if no Serve rule is already configured:
.\scripts\start-private-tailscale.ps1 -Mode preview -EnableTailscaleServe
```

Note: `vite preview` (`-Mode preview`) is an intermediate local server for the built `dist/` bundle, not a hardened final production web server (use Caddy v2.10.0+ or Nginx from Section 6 for final production).

The script refuses to start if ports `8000`, `5173`, or `4173` are already occupied, preserves any existing Tailscale Serve configuration, saves and restores shell environment variables, and automatically falls back to `python -S` with `PYTHONPATH` if `backend/.venv/Scripts/python.exe` is missing (avoiding system `site-packages` conflicts such as mismatched `torchvision`).

### Exact Manual Startup Commands

**Terminal 1 — FastAPI backend (`127.0.0.1:8000`):**

```powershell
# If backend/.venv/Scripts/python.exe exists:
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Fallback if backend/.venv/Scripts/python.exe is absent:
$env:PYTHONNOUSERSITE = "1"
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\.venv\Lib\site-packages"
Set-Location backend
python -S -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend (dev `:5173` or preview `:4173`):**

```powershell
$env:VITE_STASIS_API_BASE_URL = "/api/v1"

# Dev mode:
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --bypass-lock

# Or built-bundle preview mode:
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock
```

**Terminal 3 — Private Tailscale Serve (never Funnel):**

```powershell
& "C:\Program Files\Tailscale\tailscale.exe" serve status
& "C:\Program Files\Tailscale\tailscale.exe" serve --bg 5173   # or 4173 for preview
```

### Phone Verification Checklist (Tailscale Connected)

1. Open the private `https://<machine>.<tailnet>.ts.net` URL on your tailnet-connected phone.
2. Upload a text-based PDF in **Documents** (`Upload`) and verify indexing succeeds (`HTTP 201`) and appears in the live document list.
3. Ask a Copilot question against the uploaded document and inspect the verified source citation passage.
4. Upload a second version (or distinct document) and run **Comparison -> Version Diff** to verify version lineage and mobile passage-diff cards.
