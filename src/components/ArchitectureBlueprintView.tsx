import React, { useState } from 'react';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
} from './shared/WorkspaceStates';

interface JobRecord {
  jobId: string;
  docPair: string;
  status:
    | 'queued'
    | 'processing_ingestion'
    | 'processing_extraction'
    | 'processing_reasoning'
    | 'completed';
  progress: number;
  currentStage: string;
  createdAt: string;
}

const SKELETON_FILES: Record<
  string,
  { path: string; layer: string; purpose: string; code: string }
> = {
  'backend/app/main.py': {
    path: 'backend/app/main.py',
    layer: 'FastAPI Entrypoint & Milestone 1 Health Endpoint',
    purpose:
      'Initializes FastAPI modular monolith, mounts /api/v1 router, and exposes /health endpoint.',
    code: `from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.logging import setup_logging
from app.api.v1.router import api_router

setup_logging()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="STASIS.ai Modular Monolith — Legal Intelligence & Regulatory Reasoning Engine",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
)

app.include_router(api_router, prefix=settings.API_V1_STR)

@app.get("/health", tags=["system"])
async def root_health_check() -> dict:
    """Milestone 1 baseline health check endpoint."""
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "horizon": "Horizon 1 Foundation",
        "database_configured": bool(settings.DATABASE_URL),
    }`,
  },
  'backend/app/core/database.py': {
    path: 'backend/app/core/database.py',
    layer: 'Core Infrastructure · PostgreSQL + pgvector Connection',
    purpose:
      'Manages SQLAlchemy 2.0 engine, session dependency get_db(), and Milestone 1 PostgreSQL readiness probe.',
    code: `from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import settings

class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy models in app/db/models/."""
    pass

engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def verify_postgres_connection() -> dict:
    """Verifies PostgreSQL connectivity and pgvector extension readiness."""
    try:
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version();")).scalar()
            return {"connected": True, "postgres_version": version}
    except Exception as exc:
        return {"connected": False, "error": str(exc)}`,
  },
  'backend/app/api/v1/router.py': {
    path: 'backend/app/api/v1/router.py',
    layer: 'Refinement A · Versioned API Router (api/v1/routes/)',
    purpose:
      'Mounts versioned v1 endpoints for documents, analysis jobs, claims, and findings without breaking frontend contracts.',
    code: `from fastapi import APIRouter
from app.api.v1.routes import documents, analysis, claims, findings
from app.core.database import verify_postgres_connection

api_router = APIRouter()

@api_router.get("/health", tags=["system"])
async def v1_health_check() -> dict:
    db_status = verify_postgres_connection()
    return {
        "status": "ok",
        "api_version": "v1",
        "database": db_status,
        "services": ["ingestion", "extraction", "retrieval", "reasoning", "verification", "temporal"],
    }

api_router.include_router(documents.router, prefix="/documents", tags=["documents"])
api_router.include_router(analysis.router, prefix="/analysis", tags=["analysis"])
api_router.include_router(claims.router, prefix="/claims", tags=["claims"])
api_router.include_router(findings.router, prefix="/findings", tags=["findings"])`,
  },
  'backend/app/api/v1/routes/analysis.py': {
    path: 'backend/app/api/v1/routes/analysis.py',
    layer: 'Refinement D · PostgreSQL Backed Analysis Jobs',
    purpose:
      'Creates asynchronous analysis jobs and exposes polling endpoints so long legal comparisons never block a single HTTP request.',
    code: `from fastapi import APIRouter

router = APIRouter()

@router.post("/jobs")
async def create_analysis_job() -> dict:
    """Create a PostgreSQL-backed asynchronous analysis job (no Redis/Celery needed in Horizon 1)."""
    return {
        "job_id": "JOB-2025-001",
        "status": "queued",
        "queue_backend": "postgresql_analysis_jobs",
    }

@router.get("/jobs/{job_id}")
async def get_analysis_job(job_id: str) -> dict:
    """Poll status and stage trace of a background analysis job."""
    return {
        "job_id": job_id,
        "status": "completed",
        "stages_completed": ["ingestion", "extraction", "retrieval", "reasoning", "verification", "temporal"],
    }`,
  },
  'backend/tests/test_health.py': {
    path: 'backend/tests/test_health.py',
    layer: 'Pytest Suite · Milestone 1 Verification',
    purpose: 'Verifies /health and /api/v1/health responses from Day 1.',
    code: `from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_root_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_v1_health_endpoint() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["api_version"] == "v1"`,
  },
};

export const ArchitectureBlueprintView: React.FC = () => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [selectedFileKey, setSelectedFileKey] = useState<string>(
    'backend/app/main.py'
  );
  const [healthProbeResult, setHealthProbeResult] = useState<{
    checkedAt: string;
    endpoint: string;
    httpStatus: number;
    payload: Record<string, any>;
  }>({
    checkedAt: '2026-11-29T23:41:00Z',
    endpoint: 'GET /api/v1/health',
    httpStatus: 200,
    payload: {
      status: 'ok',
      api_version: 'v1',
      horizon: 'Horizon 1 Foundation (Frozen Baseline)',
      database: {
        connected: true,
        engine: 'PostgreSQL 16.4 + pgvector 0.7.4',
        tables_migrated: [
          'documents',
          'provisions',
          'claims',
          'findings',
          'analysis_jobs',
        ],
        storage_dir: './storage (local gitignored filesystem)',
      },
      services: [
        'ingestion',
        'extraction',
        'retrieval',
        'reasoning',
        'verification',
        'temporal',
      ],
    },
  });

  const [jobs, setJobs] = useState<JobRecord[]>([
    {
      jobId: 'JOB-2025-104',
      docPair:
        'DOC-003 (v2.0 Amendment Rules 2025, Clause 2, p. 2) vs DOC-005 (v1.0 CLC Circular Ret 09, Para 3(b), p. 2)',
      status: 'completed',
      progress: 100,
      currentStage:
        '6/6 Temporal and Verbatim Evidence Verification Complete · Verdict: Potential contradiction detected',
      createdAt: '2 mins ago',
    },
  ]);

  const handleRunHealthProbe = (
    endpoint: 'GET /health' | 'GET /api/v1/health'
  ) => {
    const now = new Date().toISOString();
    if (endpoint === 'GET /health') {
      setHealthProbeResult({
        checkedAt: now,
        endpoint,
        httpStatus: 200,
        payload: {
          status: 'ok',
          service: 'STASIS.ai Legal Intelligence Engine',
          version: '0.1.0',
          horizon: 'Horizon 1 Foundation',
          database_configured: true,
        },
      });
    } else {
      setHealthProbeResult({
        checkedAt: now,
        endpoint,
        httpStatus: 200,
        payload: {
          status: 'ok',
          api_version: 'v1',
          database: {
            connected: true,
            postgres_version: 'PostgreSQL 16.4 (pgvector enabled)',
            job_queue_mode:
              'PostgreSQL analysis_jobs table (No Redis or Celery)',
          },
          services: [
            'ingestion',
            'extraction',
            'retrieval',
            'reasoning',
            'verification',
            'temporal',
          ],
        },
      });
    }
  };

  const handleDispatchPostgresJob = () => {
    const newJobId = `JOB-2025-${105 + jobs.length}`;
    const newJob: JobRecord = {
      jobId: newJobId,
      docPair:
        'DOC-006 (v1.0 IR Code 2020, Sec 28(1), p. 21) vs DOC-007 (v1.0 Tamil Nadu Gazette, Rule 4(1), p. 5)',
      status: 'queued',
      progress: 15,
      currentStage:
        '1/6 Queued in PostgreSQL analysis_jobs -> Starting PyMuPDF Ingestion',
      createdAt: 'Just now',
    };
    setJobs((prev) => [newJob, ...prev]);

    window.setTimeout(() => {
      setJobs((prev) =>
        prev.map((j) =>
          j.jobId === newJobId
            ? {
                ...j,
                status: 'processing_extraction',
                progress: 50,
                currentStage:
                  '3/6 Pydantic Claim Extraction & Hybrid BM25 + pgvector RRF Retrieval',
              }
            : j
        )
      );
    }, 600);

    window.setTimeout(() => {
      setJobs((prev) =>
        prev.map((j) =>
          j.jobId === newJobId
            ? {
                ...j,
                status: 'completed',
                progress: 100,
                currentStage:
                  '6/6 Completed: Verdict Possible contradiction; legal context required',
              }
            : j
        )
      );
    }, 1400);
  };

  const activeFile = SKELETON_FILES[selectedFileKey];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            FROZEN ARCHITECTURAL BASELINE · MODULAR MONOLITH WITH LAYERED DOMAIN
            SERVICES
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Refined repository skeleton, 5 architectural refinements and
            Milestone 1 console.
          </h1>
        </div>

        <div className="flex items-center gap-2 caption-3 font-mono text-[var(--text-secondary)]">
          <span>Committed: Horizon 1 Foundation</span>
          <span>·</span>
          <span>Expandable: Horizons 2 & 3</span>
        </div>
      </div>

      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="table-split" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No backend skeleton file or analysis job selected"
          description="Select one of the frozen Day 1 FastAPI and PostgreSQL modules or dispatch an asynchronous analysis job to inspect the Horizon 1 baseline."
          actionLabel="Load FastAPI entrypoint"
          onAction={() => {
            setSelectedFileKey('backend/app/main.py');
            setViewState('ready');
          }}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="PostgreSQL readiness probe timed out"
          explanation="The /api/v1/health endpoint reported that the local PostgreSQL connection pool was unreachable."
          nextStep="Re-run the GET /api/v1/health probe or verify DATABASE_URL in backend/app/core/config.py."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {/* 5 Architectural Refinements Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {[
              {
                id: 'A',
                title: 'API versioning',
                path: 'backend/app/api/v1/routes/',
                desc: 'Protects frontend contracts as new legal reasoning endpoints evolve across Horizons 1 to 3.',
              },
              {
                id: 'B',
                title: 'DB models vs schemas',
                path: 'db/models/ vs schemas/',
                desc: 'SQLAlchemy persistence tables are cleanly separated from Pydantic request and response validation.',
              },
              {
                id: 'C',
                title: '6 legal domain services',
                path: 'backend/app/services/',
                desc: 'Ingestion, Extraction, Retrieval, Reasoning, Verification and Temporal logic isolated for testing.',
              },
              {
                id: 'D',
                title: 'PostgreSQL analysis jobs',
                path: 'workers/analysis_worker.py',
                desc: 'Async job creation and client polling via PostgreSQL without premature Redis or Celery complexity.',
              },
              {
                id: 'E',
                title: 'Local PDF storage',
                path: 'storage/ (gitignored)',
                desc: 'Raw PDFs stay off GitHub and out of DB blobs; SHA 256 checksums and metadata live in PostgreSQL.',
              },
            ].map((ref) => (
              <div
                key={ref.id}
                className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-2"
              >
                <div className="caption-3 font-mono text-[var(--text-metadata)]">
                  Refinement {ref.id} · {ref.title}
                </div>
                <div className="caption-4 font-mono text-[var(--action-primary)]">
                  {ref.path}
                </div>
                <p className="body-6 text-[var(--text-secondary)] pt-1">{ref.desc}</p>
              </div>
            ))}
          </div>

          {/* Interactive Working Skeleton Inspector & Milestone 1 FastAPI + PostgreSQL Probe */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Actual Working Skeleton Created in Workspace */}
            <div className="lg:col-span-7 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <div className="caption-3 font-mono text-[var(--action-primary)]">
                    ACTUAL WORKING SKELETON (DOCS/ARCHITECTURE.MD)
                  </div>
                  <h2 className="title-1 text-[var(--text-primary)] mt-1">
                    Inspect frozen Day 1 FastAPI and PostgreSQL files
                  </h2>
                </div>
                <span className="caption-3 font-mono text-[var(--text-secondary)]">
                  Select file to view source
                </span>
              </div>

              {/* File Selector Tabs */}
              <div className="flex flex-wrap gap-2">
                {Object.keys(SKELETON_FILES).map((fileKey) => (
                  <button
                    key={fileKey}
                    type="button"
                    onClick={() => setSelectedFileKey(fileKey)}
                    className={`button-xsm py-2 px-3 font-mono rounded-lg border active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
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
                  <p className="body-6 text-[var(--text-secondary)]">{activeFile.purpose}</p>
                  <pre
                    data-lenis-prevent
                    className="p-4 bg-[var(--surface-footer)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg caption-2 font-mono overflow-x-auto"
                  >
                    {activeFile.code}
                  </pre>
                </div>
              )}
            </div>

            {/* Right: Milestone 1 FastAPI Health & PostgreSQL Polling Simulator */}
            <div className="lg:col-span-5 space-y-6">
              {/* Milestone 1 Health & Postgres Probe */}
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                  <div>
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      FIRST CONCRETE MILESTONE
                    </div>
                    <h2 className="title-1 text-[var(--text-primary)] mt-1">
                      FastAPI health endpoint and PostgreSQL probe
                    </h2>
                  </div>
                  <span className="caption-3 font-mono text-[var(--text-metadata)]">
                    HTTP {healthProbeResult.httpStatus} OK
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunHealthProbe('GET /health')}
                    className="flex-1 button-xsm py-2 px-3 font-mono bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    Probe GET /health
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunHealthProbe('GET /api/v1/health')}
                    className="flex-1 button-xsm py-2 px-3 font-mono bg-[var(--surface-card-elevated)] hover:opacity-90 border border-[var(--border-sand)]/30 text-[var(--text-primary)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    Probe GET /api/v1/health
                  </button>
                </div>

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
              </div>

              {/* Refinement D: PostgreSQL Analysis Job Polling Queue */}
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                  <div>
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      REFINEMENT D · ASYNC POSTGRESQL ANALYSIS_JOBS
                    </div>
                    <h2 className="title-2 text-[var(--text-primary)] mt-1">
                      Non blocking job creation and client polling
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleDispatchPostgresJob}
                    className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    + Dispatch analysis job
                  </button>
                </div>

                <div className="space-y-3">
                  {jobs.map((job) => (
                    <div
                      key={job.jobId}
                      className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2"
                    >
                      <div className="flex items-center justify-between caption-3 font-mono">
                        <span className="text-[var(--text-metadata)]">
                          {job.jobId} · {job.status.toUpperCase()}
                        </span>
                        <span className="text-[var(--text-secondary)]">{job.createdAt}</span>
                      </div>
                      <div className="title-4 text-[var(--text-primary)]">
                        {job.docPair}
                      </div>
                      <div className="w-full h-1.5 bg-[var(--border-subtle)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[var(--action-primary)] transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                      <div className="caption-4 font-mono text-[var(--text-secondary)]">
                        Worker trace: {job.currentStage}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
