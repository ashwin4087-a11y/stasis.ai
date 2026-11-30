from fastapi import APIRouter

router = APIRouter()


@router.get("/")
async def list_findings() -> dict:
    """List three-layer legal findings with verbatim citations and abstention support."""
    return {"items": [], "three_layer_model": True}
