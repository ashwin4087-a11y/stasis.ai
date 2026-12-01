from fastapi import APIRouter, HTTPException

from app.core.route_errors import execute_model_service
from app.schemas.legal_reasoning import (
    FindingComparisonRequest,
    FindingComparisonResponse,
)
from app.services.legal_reasoning import compare_provisions

router = APIRouter()


@router.get("/")
async def list_findings() -> dict:
    """Finding persistence is not implemented; comparison is available without persistence."""
    raise HTTPException(
        status_code=501,
        detail="Persistent finding listing is not implemented.",
    )


@router.post("/compare", response_model=FindingComparisonResponse)
async def compare_legal_provisions(
    request: FindingComparisonRequest,
) -> FindingComparisonResponse:
    return await execute_model_service(compare_provisions, request)
