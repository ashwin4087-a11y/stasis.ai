from fastapi import APIRouter, HTTPException

from app.core.route_errors import execute_model_service
from app.schemas.capabilities import ClaimExtractionRequest, ClaimExtractionResponse
from app.services.claim_extraction import extract_claim

router = APIRouter()


@router.get("/")
async def list_claims() -> dict:
    """Claim persistence is not implemented; extraction is available without persistence."""
    raise HTTPException(
        status_code=501,
        detail="Persistent claim listing is not implemented.",
    )


@router.post("/extract", response_model=ClaimExtractionResponse)
async def extract_structured_claim(
    request: ClaimExtractionRequest,
) -> ClaimExtractionResponse:
    return await execute_model_service(extract_claim, request)
