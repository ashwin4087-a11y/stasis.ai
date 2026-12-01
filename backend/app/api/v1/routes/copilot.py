from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.route_errors import execute_model_service
from app.schemas.capabilities import CopilotRequest, CopilotResponse
from app.services.copilot import answer_copilot

router = APIRouter()


@router.post("/", response_model=CopilotResponse)
async def ask_copilot(
    request: CopilotRequest, db: Session = Depends(get_db)
) -> CopilotResponse:
    return await execute_model_service(answer_copilot, request, db)
