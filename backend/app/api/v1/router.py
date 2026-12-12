from fastapi import APIRouter, Depends, Request
from starlette.concurrency import run_in_threadpool
from app.api.v1.routes import (
    agent_workflow,
    analysis,
    claims,
    copilot,
    documents,
    findings,
    policy_audit,
)
from app.core.config import settings
from app.core.database import verify_postgres_connection
from app.core.security import require_api_key

api_router = APIRouter()


@api_router.get("/health", tags=["system"])
async def v1_health_check(request: Request) -> dict:
    """Versioned v1 health check and PostgreSQL connection probe."""
    active_config = getattr(request.app.state, "config", settings)
    if active_config.STASIS_EVALUATOR_MODE:
        return {"status": "ok"}
    db_status = await run_in_threadpool(verify_postgres_connection)
    return {
        "status": (
            "ok"
            if db_status["connected"] and db_status.get("vector_extension_available")
            else "degraded"
        ),
        "api_version": "v1",
        "database": db_status,
        "services": [
            "ingestion",
            "extraction",
            "retrieval",
            "reasoning",
            "verification",
            "temporal",
        ],
    }


_PROTECTED_DEPS = [Depends(require_api_key)]

api_router.include_router(
    documents.router,
    prefix="/documents",
    tags=["documents"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    analysis.router,
    prefix="/analysis",
    tags=["analysis"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    claims.router,
    prefix="/claims",
    tags=["claims"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    findings.router,
    prefix="/findings",
    tags=["findings"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    copilot.router,
    prefix="/copilot",
    tags=["copilot"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    policy_audit.router,
    prefix="/policy-audit",
    tags=["policy-audit"],
    dependencies=_PROTECTED_DEPS,
)
api_router.include_router(
    agent_workflow.router,
    prefix="/agent-workflow",
    tags=["agent-workflow"],
    dependencies=_PROTECTED_DEPS,
)
