import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import Settings, settings
from app.core.database import get_db
from app.core.errors import ModelOutputError
from app.core.evaluator import EvaluatorRuntimeState, extract_client_ip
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
logger = logging.getLogger(__name__)


def get_ollama_service() -> OllamaLLMService:
    return OllamaLLMService()


@router.post("/", response_model=CopilotResponse)
async def ask_copilot(
    request: CopilotRequest,
    http_request: Request,
    db: Session = Depends(get_db),
    service: OllamaLLMService = Depends(get_ollama_service),
) -> CopilotResponse | JSONResponse:
    active_config: Settings = getattr(http_request.app.state, "config", settings)
    evaluator_state: EvaluatorRuntimeState | None = getattr(
        http_request.app.state, "evaluator", None
    )

    acquired_slot = False
    if active_config.STASIS_EVALUATOR_MODE and evaluator_state is not None:
        if len(request.query) > active_config.STASIS_EVALUATOR_COPILOT_MAX_QUERY_CHARS:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Question exceeds the evaluator maximum of "
                    f"{active_config.STASIS_EVALUATOR_COPILOT_MAX_QUERY_CHARS} characters."
                ),
            )
        client_ip = extract_client_ip(
            http_request, active_config.STASIS_EVALUATOR_TRUSTED_PROXY_HOPS
        )
        allowed, retry_after = evaluator_state.copilot_limiter.allow(client_ip)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={
                    "detail": "Copilot request limit reached. The service is busy, please try again shortly."
                },
            )
        try:
            await asyncio.wait_for(
                evaluator_state.copilot_semaphore.acquire(), timeout=0.05
            )
            acquired_slot = True
        except TimeoutError:
            return JSONResponse(
                status_code=503,
                headers={"Retry-After": "5"},
                content={
                    "detail": "The evaluator assistant is busy handling another request. Please try again shortly."
                },
            )

    try:
        if active_config.STASIS_EVALUATOR_MODE and evaluator_state is not None:
            try:
                return await asyncio.wait_for(
                    answer_copilot(request, db, service),
                    timeout=active_config.STASIS_EVALUATOR_COPILOT_TIMEOUT_SECONDS,
                )
            except TimeoutError as exc:
                logger.warning("Evaluator Copilot request exceeded deadline.")
                raise HTTPException(
                    status_code=504,
                    detail="Local model inference timed out. Please try again.",
                ) from exc
        return await answer_copilot(request, db, service)
    except OllamaTimeoutError as exc:
        logger.warning("Copilot model inference timed out: %s", exc)
        raise HTTPException(
            status_code=504,
            detail="Local model inference timed out.",
        ) from exc
    except OllamaUnavailableError as exc:
        logger.warning("Copilot model service unavailable: %s", exc)
        raise HTTPException(
            status_code=503,
            detail="Local model service is unavailable.",
        ) from exc
    except OllamaError as exc:
        logger.exception("Copilot model inference failed.")
        raise HTTPException(
            status_code=502,
            detail="Local model inference failed.",
        ) from exc
    except ModelOutputError as exc:
        logger.warning("Copilot output validation failed: %s", exc)
        raise HTTPException(
            status_code=502,
            detail="The model returned output that failed validation.",
        ) from exc
    finally:
        if acquired_slot and evaluator_state is not None:
            evaluator_state.copilot_semaphore.release()


@router.post("/generate", response_model=GenerateResponse)
async def generate(
    request: GenerateRequest,
    service: OllamaLLMService = Depends(get_ollama_service),
) -> GenerateResponse:
    try:
        result: LLMGeneration = await service.generate(request.prompt)
    except OllamaTimeoutError as exc:
        logger.warning("Generate endpoint inference timed out: %s", exc)
        raise HTTPException(
            status_code=504,
            detail="Local model inference timed out.",
        ) from exc
    except OllamaUnavailableError as exc:
        logger.warning("Generate endpoint service unavailable: %s", exc)
        raise HTTPException(
            status_code=503,
            detail="Local model service is unavailable.",
        ) from exc
    except OllamaError as exc:
        logger.exception("Generate endpoint inference failed.")
        raise HTTPException(
            status_code=502,
            detail="Local model inference failed.",
        ) from exc

    return GenerateResponse(
        model=result.model,
        response=result.response,
        provider="ollama",
    )
