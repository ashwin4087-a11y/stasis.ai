import logging
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings
from app.core.errors import BackendConfigurationError

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy models in app/db/models/."""
    pass


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    if not settings.DATABASE_URL:
        raise BackendConfigurationError("DATABASE_URL is not configured.")
    return create_engine(settings.DATABASE_URL, pool_pre_ping=True, future=True)


@lru_cache(maxsize=1)
def get_session_factory():
    return sessionmaker(autocommit=False, autoflush=False, bind=get_engine())


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency providing a transactional database session."""
    db = get_session_factory()()
    try:
        yield db
    finally:
        db.close()


def verify_postgres_connection() -> dict:
    """Verifies PostgreSQL connectivity and pgvector extension readiness."""
    if not settings.DATABASE_URL:
        return {"connected": False, "error": "DATABASE_URL is not configured."}
    try:
        with get_engine().connect() as conn:
            version = conn.execute(text("SELECT version();")).scalar()
            vector_available = bool(
                conn.execute(
                    text(
                        "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')"
                    )
                ).scalar()
            )
            return {
                "connected": True,
                "postgres_version": version,
                "vector_extension_available": vector_available,
            }
    except (SQLAlchemyError, BackendConfigurationError):
        logger.exception("PostgreSQL connection probe failed.")
        return {"connected": False, "error": "PostgreSQL connection failed."}
