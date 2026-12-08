"""Endpoints for ingesting data from CSV files and external REST APIs."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Path, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.ingestion import IngestionResult, RestApiIngestParams
from app.services.ingestion import IngestionService

router = APIRouter()


def get_ingestion_service(
    db: Annotated[Session, Depends(get_db)],
) -> IngestionService:
    """Injects IngestionService backed by the request database session."""
    return IngestionService(db)


@router.post(
    "/sources/{source_id}/ingest/csv",
    response_model=IngestionResult,
    status_code=status.HTTP_200_OK,
    summary="Ingest CSV Data",
    description=(
        "Uploads and extracts tabular records from a CSV file for a registered, "
        "active CSV data source."
    ),
)
def ingest_csv(
    source_id: Annotated[int, Path(..., description="Data source ID", ge=1)],
    file: Annotated[UploadFile, File(..., description="CSV file to upload")],
    service: Annotated[IngestionService, Depends(get_ingestion_service)],
    delimiter: Annotated[
        str,
        Query(
            description="CSV field delimiter character",
            min_length=1,
            max_length=1,
        ),
    ] = ",",
) -> IngestionResult:
    """Extracts, validates, and normalizes records from an uploaded CSV."""
    return service.ingest_csv(source_id=source_id, file=file, delimiter=delimiter)


@router.post(
    "/sources/{source_id}/ingest/rest",
    response_model=IngestionResult,
    status_code=status.HTTP_200_OK,
    summary="Ingest REST API Data",
    description=(
        "Queries an upstream REST API endpoint and extracts records for a registered, "
        "active REST data source."
    ),
)
def ingest_rest(
    source_id: Annotated[int, Path(..., description="Data source ID", ge=1)],
    params: RestApiIngestParams,
    service: Annotated[IngestionService, Depends(get_ingestion_service)],
) -> IngestionResult:
    """Extracts and normalizes records from an external REST API endpoint."""
    return service.ingest_rest(source_id=source_id, params=params)
