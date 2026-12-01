from fastapi import APIRouter
from app.api.v1.routes import documents, analysis, claims, findings, copilot
from app.core.database import verify_postgres_connection

api_router = APIRouter()


@api_router.get("/health", tags=["system"])
async def v1_health_check() -> dict:
    """Versioned v1 health check and PostgreSQL connection probe."""
    db_status = verify_postgres_connection()
    return {
        "status": "ok",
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
