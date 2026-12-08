from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.data_source import (
    DataSourceCreate,
    DataSourceResponse,
    DataSourceUpdate,
)
from app.services.data_source import DataSourceService

router = APIRouter()


def get_source_service(
    db: Annotated[Session, Depends(get_db)],
) -> DataSourceService:
    """Injects DataSourceService backed by the request database session."""
    return DataSourceService(db)


@router.post(
    "/sources",
    response_model=DataSourceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Data Source",
    description="Registers a new data source entity. Defaults is_active to true.",
)
def create_source(
    data: DataSourceCreate,
    service: Annotated[DataSourceService, Depends(get_source_service)],
) -> DataSourceResponse:
    return service.create_source(data)


@router.get(
    "/sources",
    response_model=list[DataSourceResponse],
    status_code=status.HTTP_200_OK,
    summary="List Data Sources",
    description="Retrieves a paginated list of data sources.",
)
def list_sources(
    service: Annotated[DataSourceService, Depends(get_source_service)],
    skip: Annotated[int, Query(ge=0, description="Records to skip")] = 0,
    limit: Annotated[
        int, Query(ge=1, le=100, description="Max records to return")
    ] = 100,
    is_active: Annotated[
        bool | None, Query(description="Filter by active status")
    ] = None,
) -> list[DataSourceResponse]:
    return service.list_sources(skip=skip, limit=limit, is_active=is_active)


@router.get(
    "/sources/{source_id}",
    response_model=DataSourceResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Data Source by ID",
    description="Fetches a specific data source by its primary key ID.",
)
def get_source(
    source_id: Annotated[int, Path(ge=1, description="Data source ID")],
    service: Annotated[DataSourceService, Depends(get_source_service)],
) -> DataSourceResponse:
    return service.get_source(source_id)


@router.patch(
    "/sources/{source_id}",
    response_model=DataSourceResponse,
    status_code=status.HTTP_200_OK,
    summary="Partially Update Data Source",
    description="Partially updates an existing data source.",
)
def update_source(
    source_id: Annotated[int, Path(ge=1, description="Data source ID")],
    data: DataSourceUpdate,
    service: Annotated[DataSourceService, Depends(get_source_service)],
) -> DataSourceResponse:
    return service.update_source(source_id, data)


@router.patch(
    "/sources/{source_id}/activate",
    response_model=DataSourceResponse,
    status_code=status.HTTP_200_OK,
    summary="Activate Data Source",
    description="Sets the data source operational status to active.",
)
def activate_source(
    source_id: Annotated[int, Path(ge=1, description="Data source ID")],
    service: Annotated[DataSourceService, Depends(get_source_service)],
) -> DataSourceResponse:
    return service.set_active_status(source_id, is_active=True)


@router.patch(
    "/sources/{source_id}/deactivate",
    response_model=DataSourceResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate Data Source",
    description="Sets the data source operational status to inactive.",
)
def deactivate_source(
    source_id: Annotated[int, Path(ge=1, description="Data source ID")],
    service: Annotated[DataSourceService, Depends(get_source_service)],
) -> DataSourceResponse:
    return service.set_active_status(source_id, is_active=False)
