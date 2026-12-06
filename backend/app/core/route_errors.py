import logging
from collections.abc import Callable
from typing import TypeVar

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from app.core.errors import (
    BackendConfigurationError,
    ModelOutputError,
    ModelProviderError,
)
from app.services.llm_service import (
    OllamaError,
    OllamaTimeoutError,
    OllamaUnavailableError,
)

logger = logging.getLogger(__name__)
Output = TypeVar("Output")


async def execute_model_service(
    operation: Callable[..., Output], *args: object
) -> Output:
    try:
        return await run_in_threadpool(operation, *args)
    except BackendConfigurationError as exc:
        logger.error("Model operation unavailable: %s", exc)
        raise HTTPException(
            status_code=503,
            detail="A required backend service configuration is missing.",
        ) from exc
    except OllamaTimeoutError as exc:
        logger.warning("Local model inference timed out: %s", exc)
        raise HTTPException(
            status_code=504, detail="Local model inference timed out."
        ) from exc
    except OllamaUnavailableError as exc:
        logger.warning("Local model service unavailable: %s", exc)
        raise HTTPException(
            status_code=503, detail="Local model service is unavailable."
        ) from exc
    except OllamaError as exc:
        logger.exception("Local model inference failed.")
        raise HTTPException(
            status_code=502, detail="Local model inference failed."
        ) from exc
    except ModelProviderError as exc:
        logger.exception("Model provider operation failed.")
        raise HTTPException(
            status_code=502, detail="The configured model provider request failed."
        ) from exc
    except ModelOutputError as exc:
        logger.warning("Model output validation failed: %s", exc)
        raise HTTPException(
            status_code=502, detail="The model returned output that failed validation."
        ) from exc
