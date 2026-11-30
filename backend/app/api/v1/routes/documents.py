from fastapi import APIRouter

router = APIRouter()


@router.get("/")
async def list_documents() -> dict:
    """List ingested legal instruments with separate publication, commencement, and effective dates."""
    return {"items": [], "storage_backend": "local_filesystem"}
