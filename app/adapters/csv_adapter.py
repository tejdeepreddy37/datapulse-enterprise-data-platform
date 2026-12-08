"""CSV ingestion adapter for delimiter-separated tabular files."""

import csv
import io
import time
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, UploadFile, status

from app.adapters.base import BaseSourceAdapter
from app.core.config import Settings, get_settings
from app.models.data_source import DataSource
from app.schemas.ingestion import IngestionResult


class CsvSourceAdapter(BaseSourceAdapter):
    """Adapter for ingesting and validating uploaded CSV datasets."""

    def __init__(self, source: DataSource, settings: Settings | None = None) -> None:
        super().__init__(source)
        self.settings = settings or get_settings()

    def extract(  # type: ignore[override]
        self,
        file: UploadFile,
        delimiter: str = ",",
        batch_id: uuid.UUID | None = None,
    ) -> IngestionResult:
        """Read, validate, and normalize an uploaded CSV file.

        Enforces size limits, strict UTF-8 decoding, header non-emptiness,
        header uniqueness, consistent row shapes, and record count limits.
        """
        start_time = time.monotonic()

        if not delimiter or len(delimiter) != 1:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="CSV delimiter must be a single character.",
            )

        max_bytes = self.settings.ingest_max_csv_size_bytes
        chunks: list[bytes] = []
        total_bytes = 0

        # Ensure stream is positioned at the start
        seek_failed = False
        try:
            file.file.seek(0)
        except (AttributeError, io.UnsupportedOperation, OSError):
            seek_failed = True

        # Verify stream is at offset 0 to prevent silent incomplete ingestion
        try:
            current_pos = file.file.tell()
            if current_pos != 0:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Cannot verify start position of CSV upload stream.",
                )
        except (AttributeError, io.UnsupportedOperation, OSError) as exc:
            if seek_failed:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Failed to rewind unseekable non-zero CSV stream to start.",
                ) from exc

        # Enforce streaming byte-size ceiling
        while True:
            chunk = file.file.read(65536)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=(
                        f"CSV file exceeds maximum upload size of {max_bytes} bytes."
                    ),
                )
            chunks.append(chunk)

        raw_bytes = b"".join(chunks)

        # Enforce strict UTF-8 decoding
        try:
            content_str = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"CSV file must be valid UTF-8 text: {exc}",
            ) from exc

        if not content_str.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="CSV file is empty.",
            )

        reader = csv.reader(io.StringIO(content_str), delimiter=delimiter)

        # Parse header row
        headers: list[str] | None = None
        skipped_blank_rows = 0

        try:
            for row in reader:
                if not row or all(col.strip() == "" for col in row):
                    skipped_blank_rows += 1
                    continue

                raw_headers = [col.strip() for col in row]
                if not raw_headers or all(h == "" for h in raw_headers):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=(
                            "CSV file must contain a header row with at least one "
                            "non-empty column."
                        ),
                    )
                if any(h == "" for h in raw_headers):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="CSV header row contains empty column names.",
                    )
                if len(raw_headers) != len(set(raw_headers)):
                    duplicates = sorted(
                        {h for h in raw_headers if raw_headers.count(h) > 1}
                    )
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=(
                            f"CSV header contains duplicate column names: {duplicates}."
                        ),
                    )
                headers = raw_headers
                break

            if headers is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="CSV file contains no valid header row.",
                )

            # Parse rows
            records: list[dict[str, Any]] = []
            data_row_index = 0

            for row in reader:
                if not row or all(col.strip() == "" for col in row):
                    skipped_blank_rows += 1
                    continue

                data_row_index += 1
                if len(row) != len(headers):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=(
                            f"CSV row {data_row_index} has {len(row)} columns, "
                            f"expected {len(headers)}."
                        ),
                    )

                records.append(dict(zip(headers, row, strict=True)))
                if len(records) > self.settings.ingest_max_records:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=(
                            f"CSV exceeds maximum record count of "
                            f"{self.settings.ingest_max_records}."
                        ),
                    )
        except csv.Error as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"CSV file parsing failed: {exc}.",
            ) from exc

        duration_ms = round((time.monotonic() - start_time) * 1000, 2)

        effective_batch_id = batch_id or uuid.uuid4()

        return IngestionResult(
            batch_id=effective_batch_id,
            source_id=self.source.id,
            source_name=self.source.name,
            source_type=self.source.source_type,
            status="success",
            records_count=len(records),
            records_stored=0,
            records=records,
            execution_duration_ms=duration_ms,
            bytes_received=total_bytes,
            extracted_at=datetime.now(UTC),
            metadata={
                "delimiter": delimiter,
                "columns": headers,
                "skipped_blank_rows": skipped_blank_rows,
                "filename": file.filename,
            },
        )
