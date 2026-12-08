from collections.abc import Generator
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def create_db_engine(database_url: str | None = None, **kwargs: Any) -> Engine:
    """Creates a new SQLAlchemy Engine without establishing connections immediately.

    Args:
        database_url: Optional connection URL. Defaults to settings.database_url.
        **kwargs: Additional parameters forwarded to create_engine.

    Raises:
        RuntimeError: If database_url is not configured.
    """
    settings = get_settings()
    url = database_url if database_url is not None else settings.database_url

    if not url:
        raise RuntimeError(
            "DATABASE_URL is not configured. "
            "Please provide a valid connection string in the environment or .env file."
        )

    engine_kwargs: dict[str, Any] = {
        "future": True,
    }

    if url.startswith("sqlite"):
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    else:
        engine_kwargs.update(
            {
                "pool_size": settings.db_pool_size,
                "max_overflow": settings.db_max_overflow,
                "pool_timeout": settings.db_pool_timeout,
                "pool_pre_ping": settings.db_pool_pre_ping,
            }
        )

    engine_kwargs.update(kwargs)
    return create_engine(url, **engine_kwargs)


def get_engine() -> Engine:
    """Returns the managed application database engine singleton lazily."""
    global _engine
    if _engine is None:
        _engine = create_db_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Returns the managed application sessionmaker singleton."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )
    return _session_factory


def dispose_engine() -> None:
    """Disposes the managed engine connection pool and resets global state."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
        _engine = None
    _session_factory = None


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a transactional SQLAlchemy Session per request.

    Session Lifecycle:
    1. Obtains a new Session instance from the sessionmaker.
    2. Yields the session to the caller (endpoint, dependency, or service).
    3. Cleanup: Guarantees session.close() is called in a finally block when
       the HTTP request concludes, returning the connection to the pool.

    Transactional Responsibility:
    - This dependency does NOT automatically commit transactions.
    - Explicit commits, rollbacks, and transaction boundaries remain the
      responsibility of the calling service or repository layer.

    Raises:
        HTTPException(503): If DATABASE_URL is not configured when a session
            is requested.
    """
    try:
        factory = get_session_factory()
    except RuntimeError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "status": "unhealthy",
                "database": "unavailable",
                "timestamp": datetime.now(UTC).isoformat(),
            },
        ) from None

    session = factory()
    try:
        yield session
    finally:
        session.close()
