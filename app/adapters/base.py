"""Base adapter definition for DataPulse source ingestion connectors."""

from abc import ABC, abstractmethod
from typing import Any

from app.models.data_source import DataSource
from app.schemas.ingestion import IngestionResult


class BaseSourceAdapter(ABC):
    """Abstract base class for all data ingestion adapters."""

    def __init__(self, source: DataSource) -> None:
        self.source = source

    @abstractmethod
    def extract(self, *args: Any, **kwargs: Any) -> IngestionResult:
        """Extract and normalize data from the target source."""
        pass
