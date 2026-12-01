from fastapi import APIRouter
from fastapi import HTTPException

router = APIRouter()


@router.post("/jobs")
async def create_analysis_job() -> dict:
    """Analysis jobs are unavailable until a real worker and persistence layer exist."""
    raise HTTPException(
        status_code=501,
        detail="Persistent asynchronous analysis jobs are not implemented.",
    )


@router.get("/jobs/{job_id}")
async def get_analysis_job(job_id: str) -> dict:
    """Job polling is unavailable until analysis jobs are persisted."""
    raise HTTPException(
        status_code=501,
        detail="Persistent asynchronous analysis jobs are not implemented.",
    )
