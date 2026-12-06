import React, { useState } from 'react';
import { stasisApi } from '../lib/api';

const HISTORICAL_SKELETON_FILES: Record<
  string,
  { path: string; layer: string; purpose: string; code: string }
> = {
  'backend/app/main.py': {
    path: 'backend/app/main.py',
    layer: 'FastAPI Entrypoint & Lifespan',
    purpose:
      'Mounts /api/v1 routes, CORS middleware, sanitized error handlers, and optional model preloading/engine disposal.',
    code: `# Reference summary — inspect live source at backend/app/main.py
@app.get("/health", tags=["system"])
async def root_health_check() -> dict:
    return {
        "status": "ok",
        "service": config.PROJECT_NAME,
        "version": config.VERSION,
        "horizon": "Horizon 1 Foundation",
    }`,
  },
  'backend/app/core/database.py': {
    path: 'backend/app/core/database.py',
    layer: 'Core Infrastructure · PostgreSQL 18 + pgvector HNSW',
    purpose:
      'Manages SQLAlchemy engine/session lifecycle and PostgreSQL + pgvector readiness checks.',
    code: `# Reference summary — inspect live source at backend/app/core/database.py
def verify_postgres_connection() -> dict:
    with get_engine().connect() as conn:
        conn.execute(text("SELECT 1;")).scalar()
        vector_available = bool(
            conn.execute(
                text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')")
            ).scalar()
        )
        return {
            "connected": True,
            "vector_extension_available": vector_available,
        }`,
  },
  'backend/app/api/v1/router.py': {
    path: 'backend/app/api/v1/router.py',
    layer: 'Versioned v1 API Router',
    purpose:
      'Mounts documents, copilot, claims, policy-audit, findings, and agent-workflow behind optional X-Stasis-Api-Key auth.',
    code: `# Active /api/v1 routers:
# /health, /documents, /copilot, /claims, /policy-audit, /findings, /agent-workflow, /analysis (501)`,
  },
  'backend/app/api/v1/routes/analysis.py': {
    path: 'backend/app/api/v1/routes/analysis.py',
    layer: 'Analysis Jobs Endpoint (Unimplemented HTTP 501)',
    purpose:
      'Explicitly returns HTTP 501 rather than pretending to enqueue or poll asynchronous worker jobs.',
    code: `@router.post("/jobs")
async def create_analysis_job() -> dict:
    raise HTTPException(
        status_code=501,
        detail="Persistent asynchronous analysis jobs are not implemented.",
    )`,
  },
};

export const ArchitectureBlueprintView: React.FC = () => {
  const [selectedFileKey, setSelectedFileKey] = useState<string>(
    'backend/app/main.py'
  );
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [healthProbeResult, setHealthProbeResult] = useState<{
    checkedAt: string;
    endpoint: string;
    payload: Record<string, unknown>;
  } | null>(null);

  const handleRunHealthProbe = async (
    endpoint: 'GET /health' | 'GET /api/v1/health'
  ) => {
    setIsProbing(true);
    setProbeError(null);
    try {
      const target = endpoint === 'GET /health' ? 'root' : 'v1';
      const payload = await stasisApi.probeHealth(target);
      setHealthProbeResult({
        checkedAt: new Date().toISOString(),
        endpoint,
        payload,
      });
    } catch (error) {
      setProbeError(
        error instanceof Error
          ? error.message
          : 'Live FastAPI health probe failed.'
      );
      setHealthProbeResult(null);
    } finally {
      setIsProbing(false);
    }
  };

  const activeFile = HISTORICAL_SKELETON_FILES[selectedFileKey];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            ARCHITECTURE DIAGNOSTICS · LIVE FASTAPI HEALTH & STATIC REFERENCE
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Runtime service health and modular monolith reference.
          </h1>
        </div>

        <div className="flex items-center gap-2 caption-3 font-mono text-[var(--text-secondary)]">
          <span>FastAPI + PostgreSQL/pgvector + Ollama</span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {[
          {
            id: 'A',
            title: 'API versioning',
            path: 'backend/app/api/v1/routes/',
            desc: 'Versioned REST routes for documents, retrieval-grounded copilot, extraction, policy audit, comparison, and single-call workflow.',
          },
          {
            id: 'B',
            title: 'DB models vs schemas',
            path: 'db/models/ vs schemas/',
            desc: 'SQLAlchemy persistence tables (`documents`, `document_pages`, `document_chunks`) separated from Pydantic contracts.',
          },
          {
            id: 'C',
            title: 'Local RAG & Ollama',
            path: 'backend/app/services/',
            desc: 'PyMuPDF ingestion, all-MiniLM-L6-v2 embeddings, HNSW + PostgreSQL FTS + RRF, CrossEncoder rerank, and qwen2.5:3b.',
          },
          {
            id: 'D',
            title: 'Analysis jobs (HTTP 501)',
            path: 'routes/analysis.py',
            desc: 'Async background job queues are explicitly unimplemented (HTTP 501) in the synchronous local architecture.',
          },
          {
            id: 'E',
            title: 'Local PDF storage',
            path: 'backend/storage/ (gitignored)',
            desc: 'Uploaded PDFs are stored locally with SHA-256 deduplication and explicit cascade deletion support.',
          },
        ].map((ref) => (
          <div
            key={ref.id}
            className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-2"
          >
            <div className="caption-3 font-mono text-[var(--text-metadata)]">
              {ref.id} · {ref.title}
            </div>
            <div className="caption-4 font-mono text-[var(--action-primary)]">
              {ref.path}
            </div>
            <p className="body-6 text-[var(--text-secondary)] pt-1">{ref.desc}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Reference Snippets */}
        <div className="lg:col-span-7 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
            <div>
              <div className="caption-3 font-mono text-[var(--action-primary)]">
                STATIC REFERENCE OVERVIEW (NON-LIVE SNIPPETS)
              </div>
              <h2 className="title-1 text-[var(--text-primary)] mt-1">
                Modular backend module summary
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {Object.keys(HISTORICAL_SKELETON_FILES).map((fileKey) => (
              <button
                key={fileKey}
                type="button"
                onClick={() => setSelectedFileKey(fileKey)}
                className={`button-xsm py-2 px-3 font-mono rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                  selectedFileKey === fileKey
                    ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border-[var(--action-primary)]'
                    : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--text-metadata)]'
                }`}
              >
                {fileKey}
              </button>
            ))}
          </div>

          {activeFile && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 caption-2">
                <span className="title-4 text-[var(--text-primary)]">
                  {activeFile.layer}
                </span>
                <span className="font-mono text-[var(--text-metadata)]">
                  /{activeFile.path}
                </span>
              </div>
              <p className="body-6 text-[var(--text-secondary)]">
                {activeFile.purpose}
              </p>
              <pre
                data-lenis-prevent
                className="p-4 bg-[var(--surface-footer)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg caption-2 font-mono overflow-x-auto"
              >
                {activeFile.code}
              </pre>
            </div>
          )}
        </div>

        {/* Right: Live FastAPI Probe & Explicit 501 Boundary Notice */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <div className="caption-3 font-mono text-[var(--action-primary)]">
                  LIVE BACKEND DIAGNOSTICS
                </div>
                <h2 className="title-1 text-[var(--text-primary)] mt-1">
                  Live FastAPI & PostgreSQL health probe
                </h2>
              </div>
              {healthProbeResult && (
                <span className="caption-3 font-mono text-[var(--text-metadata)]">
                  Live response
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isProbing}
                onClick={() => void handleRunHealthProbe('GET /health')}
                className="flex-1 button-xsm py-2 px-3 font-mono bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] disabled:opacity-50 border border-[var(--border-subtle)] text-[var(--text-secondary)] rounded-lg cursor-pointer"
              >
                {isProbing ? 'Probing...' : 'Probe GET /health'}
              </button>
              <button
                type="button"
                disabled={isProbing}
                onClick={() => void handleRunHealthProbe('GET /api/v1/health')}
                className="flex-1 button-xsm py-2 px-3 font-mono bg-[var(--surface-card-elevated)] hover:opacity-90 disabled:opacity-50 border border-[var(--border-sand)]/30 text-[var(--text-primary)] rounded-lg cursor-pointer"
              >
                {isProbing ? 'Probing...' : 'Probe GET /api/v1/health'}
              </button>
            </div>

            {probeError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[var(--surface-card-inset)] border border-[var(--border-card)] caption-2 font-mono text-[var(--action-primary)]"
              >
                {probeError}
              </div>
            )}

            {healthProbeResult ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between caption-4 font-mono text-[var(--text-muted)]">
                  <span>Endpoint: {healthProbeResult.endpoint}</span>
                  <span>
                    Checked: {healthProbeResult.checkedAt.slice(11, 19)} UTC
                  </span>
                </div>
                <pre
                  data-lenis-prevent
                  className="p-4 bg-[var(--surface-footer)] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-lg caption-2 font-mono overflow-x-auto"
                >
                  {JSON.stringify(healthProbeResult.payload, null, 2)}
                </pre>
              </div>
            ) : (
              !probeError && (
                <div className="p-4 bg-[var(--surface-footer)] border border-[var(--border-subtle)] rounded-lg caption-2 font-mono text-[var(--text-muted)]">
                  No probe executed yet. Click either button above to send a
                  real HTTP request to the configured FastAPI backend.
                </div>
              )
            )}
          </div>

          <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-3">
            <div className="caption-3 font-mono text-[var(--text-metadata)]">
              EXPLICIT PERSISTENCE BOUNDARIES (HTTP 501)
            </div>
            <h2 className="title-2 text-[var(--text-primary)]">
              Unimplemented async worker & persistence routes
            </h2>
            <p className="body-6 text-[var(--text-secondary)]">
              Asynchronous analysis job queues (<code className="font-mono">POST /api/v1/analysis/jobs</code>,{' '}
              <code className="font-mono">GET /api/v1/analysis/jobs/{'{job_id}'}</code>) and persistent{' '}
              <code className="font-mono">GET /api/v1/claims/</code> /{' '}
              <code className="font-mono">GET /api/v1/findings/</code> listing endpoints intentionally return{' '}
              <strong className="text-[var(--text-primary)]">HTTP 501 Not Implemented</strong> rather than returning simulated jobs or placeholder records.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
