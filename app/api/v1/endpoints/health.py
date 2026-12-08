import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.database import DatabaseHealthResponse
from app.schemas.health import HealthResponse

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    status_code=status.HTTP_200_OK,
    summary="Application Liveness Health Check",
    description=(
        "Returns application operational status, runtime environment, "
        "semantic version, and current UTC server timestamp."
    ),
)
def get_health(
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse:
    """Application liveness endpoint.

    Independent of external infrastructure (database/broker) to provide
    reliable orchestrator and load-balancer liveness checks.
    """
    return HealthResponse(
        status="healthy",
        environment=settings.app_env,
        version=settings.app_version,
        timestamp=datetime.now(UTC),
    )


@router.get(
    "/health/database",
    response_model=DatabaseHealthResponse,
    status_code=status.HTTP_200_OK,
    summary="Database Readiness Health Check",
    description=(
        "Validates database connectivity by executing a lightweight SELECT 1 query. "
        "Returns HTTP 200 when reachable, or HTTP 503 if unavailable or unconfigured."
    ),
)
def get_database_health(
    db: Annotated[Session, Depends(get_db)],
) -> DatabaseHealthResponse:
    """Database readiness probe.

    Executes a lightweight query (SELECT 1) to verify database connectivity.
    Returns HTTP 200 when healthy, or HTTP 503 if unreachable or unconfigured.
    Sanitizes all error outputs to avoid exposing credentials or internal details.
    """
    try:
        db.execute(text("SELECT 1"))
        return DatabaseHealthResponse(
            status="healthy",
            database="connected",
            timestamp=datetime.now(UTC),
        )
    except Exception as exc:
        logger.error(
            "Database readiness check failed: %s",
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "status": "unhealthy",
                "database": "unavailable",
                "timestamp": datetime.now(UTC).isoformat(),
            },
        ) from None
