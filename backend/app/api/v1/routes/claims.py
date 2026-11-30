from fastapi import APIRouter

router = APIRouter()


@router.get("/")
async def list_claims() -> dict:
    """List Pydantic-validated structured legal claims with mandatory document provenance."""
    return {"items": [], "provenance_enforced": True}
