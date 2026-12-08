from fastapi import APIRouter

from app.api.v1.router import v1_router

# Top-level API router aggregating versioned sub-routers
api_router = APIRouter()
api_router.include_router(v1_router)
