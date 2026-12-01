from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.route_errors import execute_model_service
from app.schemas.capabilities import CopilotRequest, CopilotResponse
from app.services.copilot import answer_copilot

from app.schemas.generation import GenerateRequest, GenerateResponse
from app.services.llm_service import (
    LLMGeneration,
    OllamaError,
    OllamaLLMService,
    OllamaTimeoutError,
    OllamaUnavailableError,
)

router = APIRouter()


@router.post("/", response_model=CopilotResponse)
async def ask_copilot(
    request: CopilotRequest, db: Session = Depends(get_db)
) -> CopilotResponse:
    return await execute_model_service(answer_copilot, request, db)


def get_ollama_service() -> OllamaLLMService:
    return OllamaLLMService()


@router.post("/generate", response_model=GenerateResponse)
async def generate(
    request: GenerateRequest,
    service: OllamaLLMService = Depends(get_ollama_service),
) -> GenerateResponse:
    try:
        result: LLMGeneration = await service.generate(request.prompt)
    except OllamaTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="Local model inference timed out.",
        ) from exc
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="Local model service is unavailable.",
        ) from exc
    except OllamaError as exc:
        raise HTTPException(
            status_code=502,
            detail="Local model inference failed.",
        ) from exc

    return GenerateResponse(
        model=result.model,
        response=result.response,
        provider="ollama",
    )
