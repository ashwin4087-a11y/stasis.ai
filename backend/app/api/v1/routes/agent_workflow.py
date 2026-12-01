from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.route_errors import execute_model_service
from app.schemas.capabilities import AgentWorkflowRequest, AgentWorkflowResponse
from app.services.agent_workflow import run_agent_workflow

router = APIRouter()


@router.post("/", response_model=AgentWorkflowResponse)
async def run_workflow(
    request: AgentWorkflowRequest, db: Session = Depends(get_db)
) -> AgentWorkflowResponse:
    return await execute_model_service(run_agent_workflow, request, db)
