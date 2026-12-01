from fastapi import APIRouter

from app.core.route_errors import execute_model_service
from app.schemas.capabilities import PolicyAuditRequest, PolicyAuditResponse
from app.services.policy_audit import audit_policy

router = APIRouter()


@router.post("/", response_model=PolicyAuditResponse)
async def run_policy_audit(request: PolicyAuditRequest) -> PolicyAuditResponse:
    return await execute_model_service(audit_policy, request)
