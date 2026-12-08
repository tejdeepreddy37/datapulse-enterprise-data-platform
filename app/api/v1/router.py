from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth,
    batches,
    gold,
    health,
    ingestion,
    quality,
    sources,
)

v1_router = APIRouter()
v1_router.include_router(health.router, tags=["Health"])
v1_router.include_router(auth.router)
v1_router.include_router(sources.router, tags=["Data Sources"])
v1_router.include_router(ingestion.router, tags=["Ingestion"])
v1_router.include_router(batches.router)
v1_router.include_router(quality.router)
v1_router.include_router(gold.router)
