from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.errors import (
    BackendConfigurationError,
    FileStorageError,
    ModelOutputError,
    ModelProviderError,
)
from app.core.logging import setup_logging
from app.api.v1.router import api_router
from app.services.embeddings import warmup_local_models

setup_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    if settings.PRELOAD_LOCAL_MODELS:
        await run_in_threadpool(warmup_local_models)
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="STASIS.ai Modular Monolith — Legal Intelligence & Regulatory Reasoning Engine",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=_lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.exception_handler(BackendConfigurationError)
async def backend_configuration_error(
    _request: Request, exc: BackendConfigurationError
) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(ModelProviderError)
async def model_provider_error(
    _request: Request, exc: ModelProviderError
) -> JSONResponse:
    logger.error("Model provider unavailable: %s", exc)
    return JSONResponse(
        status_code=502, content={"detail": "A configured model service is unavailable."}
    )


@app.exception_handler(ModelOutputError)
async def model_output_error(
    _request: Request, exc: ModelOutputError
) -> JSONResponse:
    logger.warning("Model output failed validation: %s", exc)
    return JSONResponse(
        status_code=502, content={"detail": "Model output failed validation."}
    )


@app.exception_handler(FileStorageError)
async def file_storage_error(
    _request: Request, exc: FileStorageError
) -> JSONResponse:
    logger.error("PDF storage unavailable: %s", exc)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(SQLAlchemyError)
async def database_error(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
    logger.exception("Database request failed.", exc_info=exc)
    return JSONResponse(
        status_code=503, content={"detail": "Database service is unavailable."}
    )


@app.get("/health", tags=["system"])
async def root_health_check() -> dict:
    """Milestone 1 baseline health check endpoint."""
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "horizon": "Horizon 1 Foundation",
        "database_configured": bool(settings.DATABASE_URL),
    }
