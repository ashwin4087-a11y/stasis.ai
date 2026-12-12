import logging
from collections.abc import Generator
from functools import lru_cache
from urllib.parse import urlsplit

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings
from app.core.errors import BackendConfigurationError

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy models in app/db/models/."""
    pass


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    try:
        database_url = settings.get_active_database_url()
    except ValueError as exc:
        raise BackendConfigurationError("DATABASE_URL is invalid.") from exc
    if not database_url:
        raise BackendConfigurationError("DATABASE_URL is not configured.")
    scheme = urlsplit(database_url).scheme.lower()
    engine_kwargs: dict[str, object] = {"pool_pre_ping": True, "future": True}
    if scheme == "postgresql" or scheme.startswith("postgresql+"):
        engine_kwargs["connect_args"] = {
            "connect_timeout": settings.DB_CONNECT_TIMEOUT_SECONDS
        }
    try:
        return create_engine(database_url, **engine_kwargs)
    except ArgumentError as exc:
        raise BackendConfigurationError("DATABASE_URL is invalid.") from exc


@lru_cache(maxsize=1)
def get_session_factory():
    return sessionmaker(
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        bind=get_engine(),
    )


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency providing a transactional database session."""
    db = get_session_factory()()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def release_read_session(db: Session | None) -> None:
    """Close a real SQLAlchemy session immediately after read queries complete."""
    if isinstance(db, Session):
        db.close()


def dispose_engine() -> None:
    """Dispose cached engine connections on application shutdown."""
    get_session_factory.cache_clear()
    if get_engine.cache_info().currsize > 0:
        get_engine().dispose()
        get_engine.cache_clear()


def verify_postgres_connection() -> dict:
    """Verifies PostgreSQL connectivity and pgvector extension readiness without disclosing host/version metadata."""
    try:
        database_url = settings.get_active_database_url()
    except ValueError:
        logger.error("PostgreSQL connection probe failed due to invalid DATABASE_URL.")
        return {"connected": False, "vector_extension_available": False}
    if not database_url:
        return {"connected": False, "vector_extension_available": False}
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1;")).scalar()
            vector_available = bool(
                conn.execute(
                    text(
                        "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')"
                    )
                ).scalar()
            )
            return {
                "connected": True,
                "vector_extension_available": vector_available,
            }
    except (SQLAlchemyError, BackendConfigurationError):
        logger.error("PostgreSQL connection probe failed.")
        return {"connected": False, "vector_extension_available": False}
