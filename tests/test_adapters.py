"""Unit tests for CSV and REST API source connectors and AdapterFactory."""

import copy
import csv
import io
import json
import socket
from unittest.mock import MagicMock, patch

import httpx
import pytest
from fastapi import HTTPException, UploadFile
from pydantic import ValidationError

from app.adapters.csv_adapter import CsvSourceAdapter
from app.adapters.factory import AdapterFactory
from app.adapters.rest_adapter import RestApiSourceAdapter
from app.core.config import Settings
from app.models.data_source import DataSource
from app.schemas.ingestion import RestApiIngestParams


@pytest.fixture
def csv_source() -> DataSource:
    """Fixture providing a mock CSV DataSource."""
    return DataSource(id=1, name="Suppliers CSV", source_type="csv", is_active=True)


@pytest.fixture
def rest_source() -> DataSource:
    """Fixture providing a mock REST DataSource."""
    return DataSource(id=2, name="Orders API", source_type="rest", is_active=True)


# ============================================================================
# CSV Adapter Tests
# ============================================================================


def test_csv_standard_comma_separated(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    content = b"supplier_id,name,country\n101,Acme Corp,USA\n102,Globex,UK\n"
    file = UploadFile(file=io.BytesIO(content), filename="suppliers.csv")

    result = adapter.extract(file=file, delimiter=",")

    assert result.status == "success"
    assert result.source_id == 1
    assert result.source_type == "csv"
    assert result.records_count == 2
    assert result.records == [
        {"supplier_id": "101", "name": "Acme Corp", "country": "USA"},
        {"supplier_id": "102", "name": "Globex", "country": "UK"},
    ]
    assert result.metadata["delimiter"] == ","
    assert result.metadata["columns"] == ["supplier_id", "name", "country"]
    assert result.metadata["skipped_blank_rows"] == 0


def test_csv_custom_delimiter(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    content = b"sku|description|price\nA100|Widget|19.99\nB200|Gadget|29.99\n"
    file = UploadFile(file=io.BytesIO(content), filename="inventory.psv")

    result = adapter.extract(file=file, delimiter="|")

    assert result.status == "success"
    assert result.records_count == 2
    assert result.records[0] == {
        "sku": "A100",
        "description": "Widget",
        "price": "19.99",
    }
    assert result.metadata["delimiter"] == "|"


def test_csv_quoted_fields_with_commas_and_newlines(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    content = b'id,notes,value\n1,"Line 1\nLine 2",100\n2,"Contains, comma",200\n'
    file = UploadFile(file=io.BytesIO(content), filename="complex.csv")

    result = adapter.extract(file=file, delimiter=",")

    assert result.records_count == 2
    assert result.records[0]["notes"] == "Line 1\nLine 2"
    assert result.records[1]["notes"] == "Contains, comma"


def test_csv_skips_blank_rows_and_tallies_metadata(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    content = b"\n\nid,name\n\n1,Alice\n   \n2,Bob\n\n"
    file = UploadFile(file=io.BytesIO(content), filename="blanks.csv")

    result = adapter.extract(file=file, delimiter=",")

    assert result.records_count == 2
    assert result.metadata["skipped_blank_rows"] == 5
    assert result.records == [{"id": "1", "name": "Alice"}, {"id": "2", "name": "Bob"}]


def test_csv_empty_file_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(file=io.BytesIO(b"   \n\n  "), filename="empty.csv")

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "empty" in exc_info.value.detail.lower()


def test_csv_missing_header_row_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(file=io.BytesIO(b" \n  \n\t\n"), filename="no_header.csv")

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "empty" in exc_info.value.detail.lower()


def test_csv_empty_header_column_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(
        file=io.BytesIO(b"id,,name\n1,x,Alpha"), filename="bad_header.csv"
    )

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "empty column names" in exc_info.value.detail.lower()


def test_csv_duplicate_headers_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(
        file=io.BytesIO(b"id,name,id\n1,Alpha,10"), filename="dup_headers.csv"
    )

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "duplicate column names" in exc_info.value.detail.lower()


def test_csv_whitespace_normalized_duplicate_headers_rejected(
    csv_source: DataSource,
) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(
        file=io.BytesIO(b"id ,  name , id  \n1,Alpha,10"),
        filename="dup_headers_whitespace.csv",
    )

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "duplicate column names" in exc_info.value.detail.lower()


def test_csv_invalid_delimiter_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(file=io.BytesIO(b"id,name\n1,Alpha"), filename="sample.csv")

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",,")
    assert exc_info.value.status_code == 422
    assert "single character" in exc_info.value.detail.lower()


def test_csv_non_utf8_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(
        file=io.BytesIO(b"id,name\n1,\xff\xfe\xfaInvalid"), filename="latin1.csv"
    )

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "utf-8" in exc_info.value.detail.lower()


def test_csv_ragged_rows_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    file = UploadFile(
        file=io.BytesIO(b"id,name,role\n1,Alice,Engineer\n2,Bob\n"),
        filename="ragged.csv",
    )

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "expected 3" in exc_info.value.detail.lower()


def test_csv_exact_record_boundary_10000_accepted_and_10001_rejected(
    csv_source: DataSource,
) -> None:
    custom_settings = Settings(ingest_max_records=10_000)
    adapter = CsvSourceAdapter(csv_source, settings=custom_settings)

    # 10,000 records should succeed
    rows_10k = "\n".join([f"{i},Item_{i}" for i in range(1, 10001)])
    file_10k = UploadFile(
        file=io.BytesIO(f"id,name\n{rows_10k}\n".encode()),
        filename="ten_thousand.csv",
    )
    result = adapter.extract(file=file_10k, delimiter=",")
    assert result.status == "success"
    assert result.records_count == 10000

    # 10,001 records should raise HTTP 422
    rows_10001 = f"{rows_10k}\n10001,Item_10001"
    file_10001 = UploadFile(
        file=io.BytesIO(f"id,name\n{rows_10001}\n".encode()),
        filename="ten_thousand_one.csv",
    )
    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file_10001, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "maximum record count" in exc_info.value.detail.lower()


def test_csv_exceeds_size_limit_rejected(csv_source: DataSource) -> None:
    custom_settings = Settings(ingest_max_csv_size_bytes=50)
    adapter = CsvSourceAdapter(csv_source, settings=custom_settings)
    oversized = b"id,name\n" + b"1,VeryLongStringToExceedFiftyBytesLimit\n" * 5
    file = UploadFile(file=io.BytesIO(oversized), filename="oversized.csv")

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=file, delimiter=",")
    assert exc_info.value.status_code == 413
    assert "maximum upload size" in exc_info.value.detail.lower()


def test_csv_syntax_error_rejected(csv_source: DataSource) -> None:
    adapter = CsvSourceAdapter(csv_source)
    orig_limit = csv.field_size_limit()
    try:
        csv.field_size_limit(50)
        oversized_field = b"id,name\n1," + b"A" * 100 + b"\n"
        file = UploadFile(file=io.BytesIO(oversized_field), filename="bad_syntax.csv")
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(file=file, delimiter=",")
        assert exc_info.value.status_code == 422
        assert "parsing failed" in exc_info.value.detail.lower()
    finally:
        csv.field_size_limit(orig_limit)


def test_csv_unseekable_non_zero_offset_stream_rejected(
    csv_source: DataSource,
) -> None:
    adapter = CsvSourceAdapter(csv_source)
    mock_file = MagicMock()
    mock_file.seek.side_effect = io.UnsupportedOperation("non-seekable")
    mock_file.tell.return_value = 42

    upload_file = MagicMock(spec=UploadFile)
    upload_file.file = mock_file
    upload_file.filename = "partial.csv"

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=upload_file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "cannot verify start position" in exc_info.value.detail.lower()


def test_csv_seek_failure_with_unsupported_tell_rejected(
    csv_source: DataSource,
) -> None:
    adapter = CsvSourceAdapter(csv_source)
    mock_file = MagicMock()
    mock_file.seek.side_effect = OSError("Illegal seek")
    mock_file.tell.side_effect = OSError("Cannot tell")

    upload_file = MagicMock(spec=UploadFile)
    upload_file.file = mock_file
    upload_file.filename = "illegal_seek.csv"

    with pytest.raises(HTTPException) as exc_info:
        adapter.extract(file=upload_file, delimiter=",")
    assert exc_info.value.status_code == 422
    assert "failed to rewind" in exc_info.value.detail.lower()


def test_csv_unseekable_zero_offset_stream_accepted(
    csv_source: DataSource,
) -> None:
    adapter = CsvSourceAdapter(csv_source)
    content = b"id,name\n1,Alice\n"
    buffer = io.BytesIO(content)

    mock_file = MagicMock()
    mock_file.seek.side_effect = io.UnsupportedOperation("non-seekable")
    mock_file.tell.return_value = 0
    mock_file.read.side_effect = buffer.read

    upload_file = MagicMock(spec=UploadFile)
    upload_file.file = mock_file
    upload_file.filename = "zero_offset_pipe.csv"

    result = adapter.extract(file=upload_file, delimiter=",")
    assert result.status == "success"
    assert result.records_count == 1
    assert result.records[0] == {"id": "1", "name": "Alice"}


# ============================================================================
# REST Adapter Tests
# ============================================================================


def _mock_httpx_stream(
    status_code: int = 200,
    content: bytes = b"",
    is_redirect: bool = False,
    is_error: bool = False,
) -> MagicMock:
    """Helper to mock httpx.Client.stream context manager."""
    response = MagicMock(spec=httpx.Response)
    response.status_code = status_code
    response.is_redirect = is_redirect
    response.is_error = is_error or (status_code >= 400)
    response.iter_bytes.return_value = [content]

    mock_stream = MagicMock()
    mock_stream.__enter__.return_value = response
    return mock_stream


def test_rest_schema_rejects_legacy_url_field() -> None:
    """Verify endpoint_url is required and legacy 'url' is rejected."""
    with pytest.raises(ValidationError):
        RestApiIngestParams.model_validate({"url": "https://api.example.com/data"})

    valid = RestApiIngestParams(endpoint_url="https://api.example.com/data")
    assert valid.endpoint_url == "https://api.example.com/data"


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_top_level_array_success(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    payload = [{"order_id": 101, "total": 99.5}, {"order_id": 102, "total": 149.0}]
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())

    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/orders", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        result = adapter.extract(params)

    assert result.status == "success"
    assert result.records_count == 2
    assert result.records == payload
    assert result.metadata["envelope_key"] is None


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_standard_envelopes(mock_dns: MagicMock, rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)

    for env_key in ["data", "items", "records", "results"]:
        payload = {env_key: [{"item_id": 1, "name": f"Product from {env_key}"}]}
        mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
        params = RestApiIngestParams(
            endpoint_url="https://api.example.com/feed", method="GET"
        )

        with patch.object(httpx.Client, "stream", return_value=mock_stream):
            result = adapter.extract(params)

        assert result.status == "success"
        assert result.records_count == 1
        assert result.records[0]["name"] == f"Product from {env_key}"
        assert result.metadata["envelope_key"] == env_key


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_envelope_precedence_with_invalid_earlier_keys(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    # 'data' is a string (not a list of dicts), but 'items' is valid list of dicts
    payload = {"data": "A non-list string", "items": [{"id": 42, "item": "Success"}]}
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/feed", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        result = adapter.extract(params)

    assert result.status == "success"
    assert result.records_count == 1
    assert result.records[0]["item"] == "Success"
    assert result.metadata["envelope_key"] == "items"


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_explicit_data_key_success(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    payload = {"custom_payload": [{"code": "XYZ", "value": 100}]}
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/custom",
        method="GET",
        data_key="custom_payload",
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        result = adapter.extract(params)

    assert result.status == "success"
    assert result.records_count == 1
    assert result.records[0]["code"] == "XYZ"
    assert result.metadata["envelope_key"] == "custom_payload"


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_explicit_data_key_missing_or_invalid_raises_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    payload = {"data": [{"code": "XYZ"}]}  # Contains 'data', but key is 'nonexistent'
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/custom",
        method="GET",
        data_key="nonexistent",
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "nonexistent" in exc_info.value.detail


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_primitive_response_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(content=b'"just a string"')
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/primitive", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "primitive value" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_non_object_records_in_list_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(content=b'["string1", "string2"]')
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/list", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "non-object" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_invalid_json_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(content=b"<html>500 Internal Error</html>")
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/bad", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "valid json" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_upstream_error_status_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(status_code=500, is_error=True)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/error", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "error status 500" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_upstream_redirect_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(status_code=301, is_redirect=True)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/redirect", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "redirects are disabled" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_exceeds_response_size_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    custom_settings = Settings(ingest_max_rest_response_bytes=100)
    adapter = RestApiSourceAdapter(rest_source, settings=custom_settings)
    mock_stream = _mock_httpx_stream(content=b"x" * 200)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/large", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "exceeded maximum size" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_exceeds_record_count_rejected_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    custom_settings = Settings(ingest_max_records=2)
    adapter = RestApiSourceAdapter(rest_source, settings=custom_settings)
    payload = [{"id": 1}, {"id": 2}, {"id": 3}]
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/many", method="GET"
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "maximum record count" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_timeout_raises_504(mock_dns: MagicMock, rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/timeout", method="GET"
    )

    with patch.object(
        httpx.Client,
        "stream",
        side_effect=httpx.TimeoutException("Read timed out"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 504
    assert "timed out" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_streaming_deadline_detected_before_chunk_request(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    """Verify monotonic deadline exceeded is caught before requesting next chunk."""
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(content=b'[{"id": 1}]')
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/slow", method="GET"
    )

    # 1. start_time = 0.0 (deadline = 15.0)
    # 2. elapsed_after_dns = 1.0 (remaining = 14.0)
    # 3. Checkpoint 3a (before chunk request) = 16.0 (> 15.0)
    monotonic_timeline = [0.0, 1.0, 16.0]

    with patch("time.monotonic", side_effect=monotonic_timeline):
        with patch.object(httpx.Client, "stream", return_value=mock_stream):
            with pytest.raises(HTTPException) as exc_info:
                adapter.extract(params)

    assert exc_info.value.status_code == 504
    assert (
        "overall upstream execution deadline exceeded" in exc_info.value.detail.lower()
    )


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_streaming_deadline_detected_after_chunk_returned(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    """Verify monotonic deadline exceeded is caught immediately after chunk returns."""
    adapter = RestApiSourceAdapter(rest_source)
    mock_stream = _mock_httpx_stream(content=b'[{"id": 1}]')
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/slow", method="GET"
    )

    # 1. start_time = 0.0 (deadline = 15.0)
    # 2. elapsed_after_dns = 1.0 (remaining = 14.0)
    # 3. Checkpoint 3a (before chunk 1 request) = 2.0 (<= 15.0, proceeds)
    # 4. Checkpoint 3b (after chunk 1 returned) = 16.0 (> 15.0)
    monotonic_timeline = [0.0, 1.0, 2.0, 16.0]

    with patch("time.monotonic", side_effect=monotonic_timeline):
        with patch.object(httpx.Client, "stream", return_value=mock_stream):
            with pytest.raises(HTTPException) as exc_info:
                adapter.extract(params)

    assert exc_info.value.status_code == 504
    assert (
        "overall upstream execution deadline exceeded" in exc_info.value.detail.lower()
    )


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_deadline_exceeded_post_dns(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    """Verify post-DNS deadline expiry raises 504 before HTTP request."""
    adapter = RestApiSourceAdapter(rest_source)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/slow-dns", method="GET"
    )

    # 1. start_time = 0.0 (deadline = 15.0)
    # 2. elapsed_after_dns check = 16.0 (remaining = -1.0)
    monotonic_timeline = [0.0, 16.0]

    with patch("time.monotonic", side_effect=monotonic_timeline):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)

    assert exc_info.value.status_code == 504
    assert (
        "overall upstream execution deadline exceeded" in exc_info.value.detail.lower()
    )


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_connection_failure_raises_502(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/refused", method="GET"
    )

    with patch.object(
        httpx.Client,
        "stream",
        side_effect=httpx.ConnectError("Connection refused"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 502
    assert "failed to connect" in exc_info.value.detail.lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_sensitive_headers_and_query_params_redacted(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    payload = [{"id": 1}]
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())
    params = RestApiIngestParams(
        endpoint_url=(
            "https://api.example.com/auth?token=supersecret&public_param=1#fragment"
        ),
        method="GET",
        headers={
            "Authorization": "Bearer secret-token-123",
            "X-API-KEY": "top-secret-key",
            "User-Agent": "DataPulse/0.1.0",
        },
        params={"api_key": "private_val", "page": 1},
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        result = adapter.extract(params)

    # Headers redacted
    assert result.metadata["headers"]["Authorization"] == "***REDACTED***"
    assert result.metadata["headers"]["X-API-KEY"] == "***REDACTED***"
    assert result.metadata["headers"]["User-Agent"] == "DataPulse/0.1.0"

    # Query params in endpoint_url redacted and fragment stripped
    assert "token=***REDACTED***" in result.metadata["endpoint_url"]
    assert "public_param=1" in result.metadata["endpoint_url"]
    assert "#fragment" not in result.metadata["endpoint_url"]

    # params dict redacted
    assert result.metadata["params"]["api_key"] == "***REDACTED***"
    assert result.metadata["params"]["page"] == 1


def test_rest_recursive_redaction_nested_dicts_and_lists() -> None:
    """Verify recursive redaction masks sensitive keys at all nesting levels."""
    nested_params = {
        "region": "APAC",
        "access_token": "top-level-secret",
        "filters": {
            "status": "active",
            "api_key": "nested-secret",
            "conditions": [
                {
                    "authorization": "list-secret",
                    "category": "supplier",
                },
                {
                    "metadata": {
                        "password": "deep-secret",
                    }
                },
            ],
        },
    }

    redacted = RestApiSourceAdapter._redact_dict(nested_params)

    # Non-sensitive keys remain unchanged
    assert redacted["region"] == "APAC"
    assert redacted["filters"]["status"] == "active"
    assert redacted["filters"]["conditions"][0]["category"] == "supplier"

    # Sensitive keys at top-level, nested dict, list of dicts, and deep dicts redacted
    assert redacted["access_token"] == "***REDACTED***"
    assert redacted["filters"]["api_key"] == "***REDACTED***"
    assert redacted["filters"]["conditions"][0]["authorization"] == "***REDACTED***"
    assert (
        redacted["filters"]["conditions"][1]["metadata"]["password"] == "***REDACTED***"
    )


def test_rest_recursive_redaction_immutability() -> None:
    """Verify redaction does not mutate the original input dictionaries or lists."""
    original_input = {
        "user_id": 1001,
        "auth_token": "secret_abc",
        "options": {
            "debug": False,
            "secret_key": "secret_xyz",
            "nested_list": [
                {"role": "admin", "password_hash": "hash_123"},
                "plain_string_item",
                42,
            ],
        },
    }

    input_snapshot = copy.deepcopy(original_input)
    result = RestApiSourceAdapter._redact_dict(original_input)

    # Verify redaction succeeded
    assert result["auth_token"] == "***REDACTED***"
    assert result["options"]["secret_key"] == "***REDACTED***"
    assert result["options"]["nested_list"][0]["password_hash"] == "***REDACTED***"

    # Verify original input is completely untouched
    assert original_input == input_snapshot
    assert original_input["auth_token"] == "secret_abc"
    assert original_input["options"]["secret_key"] == "secret_xyz"
    assert original_input["options"]["nested_list"][0]["password_hash"] == "hash_123"


def test_rest_recursive_redaction_empty_structures() -> None:
    """Verify handling of empty dictionaries and lists."""
    empty_data = {
        "empty_dict": {},
        "empty_list": [],
        "nested": {"nested_empty_list": []},
    }
    redacted = RestApiSourceAdapter._redact_dict(empty_data)
    assert redacted == {
        "empty_dict": {},
        "empty_list": [],
        "nested": {"nested_empty_list": []},
    }


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_rest_recursive_redaction_in_extract_metadata(
    mock_dns: MagicMock, rest_source: DataSource
) -> None:
    """Integration test verifying extract() metadata recursively redacts params."""
    adapter = RestApiSourceAdapter(rest_source)
    payload = [{"id": 1}]
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())

    params = RestApiIngestParams(
        endpoint_url="https://api.example.com/data",
        method="GET",
        params={
            "page": 1,
            "filter": {
                "credential_id": "cred-999",
                "rules": [{"signature": "sig-888", "field": "email"}],
            },
        },
    )

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        result = adapter.extract(params)

    # Verify nested redaction in result metadata
    metadata_params = result.metadata["params"]
    assert metadata_params["page"] == 1
    assert metadata_params["filter"]["credential_id"] == "***REDACTED***"
    assert metadata_params["filter"]["rules"][0]["signature"] == "***REDACTED***"
    assert metadata_params["filter"]["rules"][0]["field"] == "email"


# ============================================================================
# SSRF & Outbound Security Tests
# ============================================================================


def test_rest_ssrf_rejects_embedded_credentials(rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with pytest.raises(HTTPException) as exc_info:
        adapter.validate_target_url("https://user:password@api.example.com/data")
    assert exc_info.value.status_code == 400
    assert "embedded credentials" in exc_info.value.detail.lower()


def test_rest_ssrf_rejects_insecure_http_by_default(rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with pytest.raises(HTTPException) as exc_info:
        adapter.validate_target_url("http://api.example.com/data")
    assert exc_info.value.status_code == 400
    assert "insecure http is disabled" in exc_info.value.detail.lower()


def test_rest_permits_http_when_explicitly_configured(
    rest_source: DataSource,
) -> None:
    custom_settings = Settings(allow_insecure_http=True)
    adapter = RestApiSourceAdapter(rest_source, settings=custom_settings)
    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("93.184.216.34", 80))],
    ):
        # Should execute without raising HTTPException
        adapter.validate_target_url("http://api.example.com/data")


def test_rest_unsupported_method_rejected(rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    params = MagicMock(spec=RestApiIngestParams)
    params.endpoint_url = "https://api.example.com/data"
    params.method = "DELETE"
    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.extract(params)
    assert exc_info.value.status_code == 400
    assert "unsupported http method" in exc_info.value.detail.lower()


# Parametrized tests covering representative non-global IPv4 and IPv6 addresses
@pytest.mark.parametrize(
    "blocked_ip",
    [
        "127.0.0.1",
        "127.0.1.1",
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "198.18.0.1",
        "192.0.2.1",
        "198.51.100.1",
        "203.0.113.1",
        "224.0.0.1",
        "239.255.255.250",
        "240.0.0.1",
        "255.255.255.255",
        "0.0.0.0",
        "::1",
        "::",
        "fc00::1",
        "fd12:3456:789a::1",
        "fe80::1",
        "ff02::1",
        "2001:db8::1",
        "100::1",
        "::ffff:127.0.0.1",
        "::ffff:10.0.0.1",
        "::ffff:169.254.169.254",
    ],
)
def test_rest_ssrf_rejects_non_global_ips(
    blocked_ip: str, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", (blocked_ip, 443))],
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.validate_target_url("https://internal-service.local/data")
        assert exc_info.value.status_code == 400
        assert "ssrf protection" in exc_info.value.detail.lower()


# Parametrized tests for valid public IPv4 and IPv6 addresses (must NOT be rejected)
@pytest.mark.parametrize(
    "public_ip",
    [
        "8.8.8.8",
        "1.1.1.1",
        "93.184.216.34",
        "142.250.190.46",
        "2606:2800:220:1:248:1893:25c8:1946",
        "2001:4860:4860::8888",
        "::ffff:8.8.8.8",
    ],
)
def test_rest_ssrf_permits_valid_public_ips(
    public_ip: str, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", (public_ip, 443))],
    ):
        # Should execute without raising HTTPException
        adapter.validate_target_url("https://valid-public-service.org/data")


# Focused tests ensuring malformed URLs raise controlled HTTP 400
@pytest.mark.parametrize(
    "malformed_url",
    [
        "https://example.com:70000/data",
        "https://example.com:-1/data",
        "https://example.com:0/data",
        "https://example.com:abc/data",
        "https://[invalid-ipv6/data",
        "https://[::1/data",
        "https://:80/data",
        "https:///data",
        "https://",
        "not a valid url",
        "ftp://example.com/data",
    ],
)
def test_rest_malformed_urls_raise_400(
    malformed_url: str, rest_source: DataSource
) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with pytest.raises(HTTPException) as exc_info:
        adapter.validate_target_url(malformed_url)
    assert exc_info.value.status_code == 400


def test_rest_dns_multiple_ips_safe_and_unsafe_rejected(
    rest_source: DataSource,
) -> None:
    """If DNS returns both safe public IP and unsafe loopback IP, reject."""
    adapter = RestApiSourceAdapter(rest_source)
    with patch(
        "socket.getaddrinfo",
        return_value=[
            (2, 1, 6, "", ("93.184.216.34", 443)),  # Safe public IP
            (2, 1, 6, "", ("127.0.0.1", 443)),  # Unsafe loopback IP
        ],
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.validate_target_url("https://dual-homed.example.com/data")
        assert exc_info.value.status_code == 400
        assert "ssrf protection" in exc_info.value.detail.lower()


def test_rest_dns_resolution_failure_raises_502(rest_source: DataSource) -> None:
    adapter = RestApiSourceAdapter(rest_source)
    with patch(
        "socket.getaddrinfo",
        side_effect=socket.gaierror("Name or service not known"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            adapter.validate_target_url("https://nonexistent-host-domain.com/data")
    assert exc_info.value.status_code == 502
    assert "failed to resolve" in exc_info.value.detail.lower()


def test_rest_outbound_domain_allowlist_and_suffix_bypass_prevention(
    rest_source: DataSource,
) -> None:
    settings = Settings(outbound_domain_allowlist=["example.com", "partner.org"])
    adapter = RestApiSourceAdapter(rest_source, settings=settings)

    # Suffix bypass attempts:
    suffix_bypasses = [
        "https://attacker-example.com/data",
        "https://evilexample.com/data",
        "https://example.com.evil.com/data",
        "https://notexample.com/data",
    ]
    for url in suffix_bypasses:
        with pytest.raises(HTTPException) as exc_disallowed:
            adapter.validate_target_url(url)
        assert exc_disallowed.value.status_code == 400
        assert "outbound allowlist" in exc_disallowed.value.detail.lower()

    # Valid allowed domain and subdomain:
    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
    ):
        # Exact match
        adapter.validate_target_url("https://example.com/data")
        # Subdomain match
        adapter.validate_target_url("https://api.example.com/data")
        # Subdomain with partner.org
        adapter.validate_target_url("https://eu.partner.org/feed")


# ============================================================================
# Adapter Factory Tests
# ============================================================================


def test_adapter_factory_resolves_connectors() -> None:
    csv_s = DataSource(id=1, name="C", source_type="csv", is_active=True)
    rest_s = DataSource(id=2, name="R", source_type="rest", is_active=True)
    rest_api_s = DataSource(id=3, name="RA", source_type="rest_api", is_active=True)
    api_s = DataSource(id=4, name="A", source_type="api", is_active=True)

    assert isinstance(AdapterFactory.get_adapter(csv_s), CsvSourceAdapter)
    assert isinstance(AdapterFactory.get_adapter(rest_s), RestApiSourceAdapter)
    assert isinstance(AdapterFactory.get_adapter(rest_api_s), RestApiSourceAdapter)
    assert isinstance(AdapterFactory.get_adapter(api_s), RestApiSourceAdapter)


def test_adapter_factory_unsupported_type_raises_400() -> None:
    unsupported = DataSource(id=5, name="U", source_type="kafka", is_active=True)
    with pytest.raises(HTTPException) as exc_info:
        AdapterFactory.get_adapter(unsupported)
    assert exc_info.value.status_code == 400
    assert "unsupported source type" in exc_info.value.detail.lower()
