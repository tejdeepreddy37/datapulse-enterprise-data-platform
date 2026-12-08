from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.api.v1.endpoints import health
from app.core.config import get_settings
from app.db.session import dispose_engine


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Manages application lifecycle resources."""
    yield
    dispose_engine()


def create_application() -> FastAPI:
    """Application factory for DataPulse FastAPI backend."""
    settings = get_settings()

    is_production = settings.app_env.lower() == "production"
    enable_docs = settings.debug or not is_production

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Enterprise Data Integration, Data Quality, and "
            "Supply Chain Intelligence Platform"
        ),
        docs_url="/docs" if enable_docs else None,
        redoc_url="/redoc" if enable_docs else None,
        lifespan=lifespan,
    )

    # Configure CORS with explicitly defined origins from environment settings
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["*"],
        )

    # Root liveness health-check directly available at /health for orchestrators/probes
    app.get(
        "/health",
        response_model=health.HealthResponse,
        tags=["Health"],
        summary="Application Liveness Health Check",
    )(health.get_health)

    # Versioned API routes mounted under the configured prefix (e.g., /api/v1)
    app.include_router(api_router, prefix=settings.api_v1_prefix)

    return app


app = create_application()
