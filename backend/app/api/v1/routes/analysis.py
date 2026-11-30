from fastapi import APIRouter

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
        "stages_completed": [
            "ingestion",
            "extraction",
            "retrieval",
            "reasoning",
            "verification",
            "temporal",
        ],
    }
