"""Factory for resolving and instantiating data source adapters."""

from fastapi import HTTPException, status

from app.adapters.base import BaseSourceAdapter
from app.adapters.csv_adapter import CsvSourceAdapter
from app.adapters.rest_adapter import RestApiSourceAdapter
from app.models.data_source import DataSource


class AdapterFactory:
    """Registry and factory for source connector adapters."""

    _REGISTRY: dict[str, type[BaseSourceAdapter]] = {
        "csv": CsvSourceAdapter,
        "rest": RestApiSourceAdapter,
        "rest_api": RestApiSourceAdapter,
        "api": RestApiSourceAdapter,
    }

    @classmethod
    def get_adapter(cls, source: DataSource) -> BaseSourceAdapter:
        """Resolve and instantiate the adapter for the given DataSource.

        Raises HTTP 400 if the source_type has no mapped connector adapter.
        """
        normalized_type = source.source_type.strip().lower()
        adapter_cls = cls._REGISTRY.get(normalized_type)
        if not adapter_cls:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported source type '{source.source_type}'. "
                    "Supported types: csv, rest."
                ),
            )
        return adapter_cls(source=source)
