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

logger = logging.getLogger(__name__)
Output = TypeVar("Output")


async def execute_model_service(
    operation: Callable[..., Output], *args: object
) -> Output:
    try:
        return await run_in_threadpool(operation, *args)
    except BackendConfigurationError as exc:
        logger.warning("Model operation unavailable: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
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
