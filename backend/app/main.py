from contextlib import asynccontextmanager
import logging
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings, _BACKEND_DIR, settings
from app.core.database import dispose_engine
from app.core.errors import (
    BackendConfigurationError,
    FileStorageError,
    ModelOutputError,
    ModelProviderError,
)
from app.core.evaluator import EvaluatorRuntimeState, EvaluatorSecurityMiddleware
from app.core.logging import setup_logging
from app.api.v1.router import api_router
from app.api.v1.routes import auth as evaluator_auth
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
    if (
        not config.is_development
        and not config.STASIS_EVALUATOR_MODE
        and not config.get_api_token()
    ):
        raise BackendConfigurationError(
            "STASIS_API_TOKEN must be configured outside development."
        )
    if config.STASIS_EVALUATOR_MODE:
        try:
            config._validate_evaluator_settings()
        except ValueError as exc:
            raise BackendConfigurationError(str(exc)) from exc
    if not config.is_development:
        if not config.STASIS_EVALUATOR_MODE and any(
            _is_insecure_production_origin(origin) for origin in config.ALLOWED_ORIGINS
        ):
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


def _resolve_evaluator_dist_dir(config: Settings) -> Path:
    raw = Path(config.STASIS_EVALUATOR_DIST_DIR)
    return raw.resolve() if raw.is_absolute() else (_BACKEND_DIR / raw).resolve()


def _safe_dist_file(base_dir: Path, relative_path: str) -> Path | None:
    if "\x00" in relative_path or "\\" in relative_path:
        return None
    candidate = (base_dir / relative_path).resolve()
    if not candidate.is_relative_to(base_dir) or not candidate.is_file():
        return None
    return candidate


def create_app(config: Settings = settings) -> FastAPI:
    is_dev = config.is_development and not config.STASIS_EVALUATOR_MODE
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
    if config.STASIS_EVALUATOR_MODE:
        application.state.evaluator = EvaluatorRuntimeState.from_settings(config)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[] if config.STASIS_EVALUATOR_MODE else config.ALLOWED_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "X-Stasis-Api-Key",
            "Accept",
            "X-Requested-With",
        ],
    )
    if config.STASIS_EVALUATOR_MODE:
        application.add_middleware(EvaluatorSecurityMiddleware)
        application.include_router(
            evaluator_auth.router, prefix="/api/auth", tags=["auth"]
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
        if config.STASIS_EVALUATOR_MODE:
            return {"status": "ok"}
        return {
            "status": "ok",
            "service": config.PROJECT_NAME,
            "version": config.VERSION,
            "horizon": "Horizon 1 Foundation",
        }

    if config.STASIS_EVALUATOR_MODE:
        dist_dir = _resolve_evaluator_dist_dir(config)

        @application.get("/", include_in_schema=False)
        @application.get("/login", include_in_schema=False)
        async def serve_evaluator_spa():
            index_file = _safe_dist_file(dist_dir, "index.html")
            if index_file is None:
                raise HTTPException(
                    status_code=503,
                    detail="Built frontend assets are unavailable.",
                )
            return FileResponse(index_file, media_type="text/html")

        @application.get("/assets/{asset_path:path}", include_in_schema=False)
        async def serve_evaluator_asset(asset_path: str):
            assets_root = (dist_dir / "assets").resolve()
            asset_file = _safe_dist_file(assets_root, asset_path)
            if asset_file is None:
                raise HTTPException(status_code=404, detail="Not Found")
            return FileResponse(asset_file)

        @application.get("/src/assets/{asset_path:path}", include_in_schema=False)
        async def serve_evaluator_src_asset(asset_path: str):
            src_assets_root = (dist_dir / "src" / "assets").resolve()
            asset_file = _safe_dist_file(src_assets_root, asset_path)
            if asset_file is None:
                raise HTTPException(status_code=404, detail="Not Found")
            return FileResponse(asset_file)

    return application


app = create_app()
