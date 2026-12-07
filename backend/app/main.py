from contextlib import asynccontextmanager
import logging
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings, settings
from app.core.database import dispose_engine
from app.core.errors import (
    BackendConfigurationError,
    FileStorageError,
    ModelOutputError,
    ModelProviderError,
)
from app.core.logging import setup_logging
from app.api.v1.router import api_router
from app.services.embeddings import warmup_local_models
from app.services.llm_service import (
    OllamaError,
    OllamaTimeoutError,
    OllamaUnavailableError,
)

setup_logging()
logger = logging.getLogger(__name__)
_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def _is_insecure_production_origin(origin: str) -> bool:
    """Return True when an origin uses non-HTTPS transport or a loopback hostname."""
    parsed = urlsplit(origin.strip())
    hostname = (parsed.hostname or "").lower()
    return parsed.scheme.lower() != "https" or not hostname or hostname in _LOOPBACK_HOSTS


def _is_non_loopback_http_url(raw_url: str) -> bool:
    """Return True when a configured service URL uses plaintext HTTP to a non-loopback host."""
    cleaned = raw_url.strip()
    if not cleaned:
        return False
    parsed = urlsplit(cleaned)
    hostname = (parsed.hostname or "").lower()
    return parsed.scheme.lower() == "http" and bool(hostname) and hostname not in _LOOPBACK_HOSTS


@asynccontextmanager
async def _lifespan(application: FastAPI):
    config: Settings = getattr(application.state, "config", settings)
    if not config.is_development and not config.get_api_token():
        raise BackendConfigurationError(
            "STASIS_API_TOKEN must be configured outside development."
        )
    if not config.is_development:
        if any(_is_insecure_production_origin(origin) for origin in config.ALLOWED_ORIGINS):
            logger.warning(
                "ALLOWED_ORIGINS includes non-HTTPS or localhost origins outside development; restrict ALLOWED_ORIGINS to explicit HTTPS deployment origins."
            )
        if _is_non_loopback_http_url(config.OLLAMA_BASE_URL):
            logger.warning(
                "OLLAMA_BASE_URL uses plaintext HTTP for a non-loopback host outside development; use HTTPS or private loopback transport."
            )
    if not config.SENTENCE_TRANSFORMER_MODEL_NAME.strip():
        logger.warning(
            "SENTENCE_TRANSFORMER_MODEL_NAME is not configured; document upload and semantic retrieval will return HTTP 503."
        )
    if not config.CROSS_ENCODER_MODEL_NAME.strip():
        logger.warning(
            "CROSS_ENCODER_MODEL_NAME is not configured; cross-encoder reranking will return HTTP 503."
        )
    if config.PRELOAD_LOCAL_MODELS:
        await run_in_threadpool(warmup_local_models)
    try:
        yield
    finally:
        await run_in_threadpool(dispose_engine)


def create_app(config: Settings = settings) -> FastAPI:
    is_dev = config.is_development
    application = FastAPI(
        title=config.PROJECT_NAME,
        version=config.VERSION,
        description="STASIS.ai Modular Monolith — Legal Intelligence & Regulatory Reasoning Engine",
        openapi_url=f"{config.API_V1_STR}/openapi.json" if is_dev else None,
        docs_url="/docs" if is_dev else None,
        redoc_url="/redoc" if is_dev else None,
        lifespan=_lifespan,
    )
    application.state.config = config

    application.add_middleware(
        CORSMiddleware,
        allow_origins=config.ALLOWED_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Stasis-Api-Key", "Accept"],
    )

    application.include_router(api_router, prefix=config.API_V1_STR)

    @application.exception_handler(BackendConfigurationError)
    async def backend_configuration_error(
        _request: Request, exc: BackendConfigurationError
    ) -> JSONResponse:
        logger.error("Backend configuration error: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"detail": "A required backend service configuration is missing."},
        )

    @application.exception_handler(ModelProviderError)
    async def model_provider_error(
        _request: Request, exc: ModelProviderError
    ) -> JSONResponse:
        logger.error("Model provider unavailable: %s", exc)
        return JSONResponse(
            status_code=502,
            content={"detail": "A configured model service is unavailable."},
        )

    @application.exception_handler(OllamaTimeoutError)
    async def ollama_timeout_error(
        _request: Request, exc: OllamaTimeoutError
    ) -> JSONResponse:
        logger.warning("Local model inference timed out: %s", exc)
        return JSONResponse(
            status_code=504,
            content={"detail": "Local model inference timed out."},
        )

    @application.exception_handler(OllamaUnavailableError)
    async def ollama_unavailable_error(
        _request: Request, exc: OllamaUnavailableError
    ) -> JSONResponse:
        logger.warning("Local model service unavailable: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"detail": "Local model service is unavailable."},
        )

    @application.exception_handler(OllamaError)
    async def ollama_error(_request: Request, exc: OllamaError) -> JSONResponse:
        logger.exception("Local model inference failed.", exc_info=exc)
        return JSONResponse(
            status_code=502,
            content={"detail": "Local model inference failed."},
        )

    @application.exception_handler(ModelOutputError)
    async def model_output_error(
        _request: Request, exc: ModelOutputError
    ) -> JSONResponse:
        logger.warning("Model output failed validation: %s", exc)
        return JSONResponse(
            status_code=502, content={"detail": "Model output failed validation."}
        )

    @application.exception_handler(FileStorageError)
    async def file_storage_error(
        _request: Request, exc: FileStorageError
    ) -> JSONResponse:
        logger.error("PDF storage unavailable: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"detail": "Document file storage operation failed."},
        )

    @application.exception_handler(SQLAlchemyError)
    async def database_error(
        _request: Request, exc: SQLAlchemyError
    ) -> JSONResponse:
        logger.exception("Database request failed.", exc_info=exc)
        return JSONResponse(
            status_code=503, content={"detail": "Database service is unavailable."}
        )

    @application.exception_handler(Exception)
    async def unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception.", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal server error occurred."},
        )

    @application.get("/health", tags=["system"])
    async def root_health_check() -> dict:
        """Sanitized baseline liveness check without internal environment metadata."""
        return {
            "status": "ok",
            "service": config.PROJECT_NAME,
            "version": config.VERSION,
            "horizon": "Horizon 1 Foundation",
        }

    return application


app = create_app()
