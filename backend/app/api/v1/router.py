from fastapi import APIRouter
from app.api.v1.routes import (
    agent_workflow,
    analysis,
    claims,
    copilot,
    documents,
    findings,
    policy_audit,
)
from app.core.database import verify_postgres_connection

api_router = APIRouter()


@api_router.get("/health", tags=["system"])
async def v1_health_check() -> dict:
    """Versioned v1 health check and PostgreSQL connection probe."""
    db_status = verify_postgres_connection()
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


api_router.include_router(documents.router, prefix="/documents", tags=["documents"])
api_router.include_router(analysis.router, prefix="/analysis", tags=["analysis"])
api_router.include_router(claims.router, prefix="/claims", tags=["claims"])
api_router.include_router(findings.router, prefix="/findings", tags=["findings"])
api_router.include_router(copilot.router, prefix="/copilot", tags=["copilot"])
api_router.include_router(
    policy_audit.router, prefix="/policy-audit", tags=["policy-audit"]
)
api_router.include_router(
    agent_workflow.router, prefix="/agent-workflow", tags=["agent-workflow"]
)
