"""API integration tests for CSV and REST data ingestion endpoints."""

import io
import json
from unittest.mock import MagicMock, patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.data_source import DataSource


def _create_source(
    db: Session,
    name: str,
    source_type: str,
    is_active: bool = True,
) -> DataSource:
    source = DataSource(name=name, source_type=source_type, is_active=is_active)
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def _mock_httpx_stream(
    status_code: int = 200,
    content: bytes = b"",
    is_redirect: bool = False,
    is_error: bool = False,
) -> MagicMock:
    response = MagicMock(spec=httpx.Response)
    response.status_code = status_code
    response.is_redirect = is_redirect
    response.is_error = is_error or (status_code >= 400)
    response.iter_bytes.return_value = [content]

    mock_stream = MagicMock()
    mock_stream.__enter__.return_value = response
    return mock_stream


# ============================================================================
# CSV Ingestion Endpoint Tests
# ============================================================================


def test_ingest_csv_endpoint_success(client: TestClient, db_session: Session) -> None:
    source = _create_source(db_session, "Suppliers CSV", "csv")
    csv_bytes = (
        b"supplier_id,name,rating\nS1,Alpha Logistics,4.8\nS2,Beta Freight,4.2\n"
    )

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("suppliers.csv", io.BytesIO(csv_bytes), "text/csv")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["source_id"] == source.id
    assert data["source_name"] == "Suppliers CSV"
    assert data["source_type"] == "csv"
    assert data["records_count"] == 2
    assert len(data["records"]) == 2
    assert data["records"][0] == {
        "supplier_id": "S1",
        "name": "Alpha Logistics",
        "rating": "4.8",
    }
    assert data["metadata"]["columns"] == ["supplier_id", "name", "rating"]


def test_ingest_csv_endpoint_custom_delimiter(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Inventory TSV", "csv")
    tsv_bytes = b"item_id\tqty\tprice\n101\t50\t12.5\n102\t20\t99.9\n"

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        params={"delimiter": "\t"},
        files={
            "file": (
                "inventory.tsv",
                io.BytesIO(tsv_bytes),
                "text/tab-separated-values",
            )
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["records_count"] == 2
    assert data["records"][0]["item_id"] == "101"
    assert data["metadata"]["delimiter"] == "\t"


def test_ingest_csv_endpoint_source_not_found(client: TestClient) -> None:
    csv_bytes = b"id,val\n1,A\n"
    response = client.post(
        "/api/v1/sources/9999/ingest/csv",
        files={"file": ("test.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_ingest_csv_endpoint_source_inactive(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Inactive CSV", "csv", is_active=False)
    csv_bytes = b"id,val\n1,A\n"

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("test.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert response.status_code == 400
    assert "inactive" in response.json()["detail"].lower()


def test_ingest_csv_endpoint_source_type_mismatch(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "REST Source", "rest")
    csv_bytes = b"id,val\n1,A\n"

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("test.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert response.status_code == 400
    assert "expected 'csv'" in response.json()["detail"].lower()


def test_ingest_csv_endpoint_validation_errors(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Bad CSV", "csv")

    # Empty file -> 422
    res_empty = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("empty.csv", io.BytesIO(b""), "text/csv")},
    )
    assert res_empty.status_code == 422

    # Ragged rows -> 422
    res_ragged = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("ragged.csv", io.BytesIO(b"a,b,c\n1,2\n"), "text/csv")},
    )
    assert res_ragged.status_code == 422


def test_ingest_csv_endpoint_oversized_returns_413(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Small CSV", "csv")
    custom_settings = Settings(ingest_max_csv_size_bytes=50)

    with patch("app.adapters.csv_adapter.get_settings", return_value=custom_settings):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/csv",
            files={
                "file": (
                    "huge.csv",
                    io.BytesIO(b"id,name\n1," + b"A" * 100 + b"\n"),
                    "text/csv",
                )
            },
        )
    assert response.status_code == 413
    assert "maximum upload size" in response.json()["detail"].lower()


# ============================================================================
# REST Ingestion Endpoint Tests
# ============================================================================


def test_ingest_rest_endpoint_rejects_legacy_url_field(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "REST Legacy", "rest")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"url": "https://api.example.com/data"},
    )
    assert response.status_code == 422


def test_ingest_rest_endpoint_missing_endpoint_url_returns_422(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "REST Missing", "rest")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"method": "GET"},
    )
    assert response.status_code == 422


def test_ingest_rest_endpoint_empty_endpoint_url_returns_422(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "REST Empty", "rest")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"endpoint_url": ""},
    )
    assert response.status_code == 422


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_ingest_rest_endpoint_success(
    mock_dns: MagicMock, client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "ERP Orders API", "rest")
    payload = {"data": [{"order_id": "ORD-01", "total": 250.0}]}
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={
                "endpoint_url": "https://erp.example.com/api/v1/orders",
                "method": "GET",
                "headers": {"Authorization": "Bearer token-123"},
            },
        )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["source_id"] == source.id
    assert data["source_type"] == "rest"
    assert data["records_count"] == 1
    assert data["records"][0]["order_id"] == "ORD-01"
    assert data["metadata"]["headers"]["Authorization"] == "***REDACTED***"


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_ingest_rest_endpoint_with_data_key(
    mock_dns: MagicMock, client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Custom API", "rest_api")
    payload = {"shipments": [{"tracking_no": "TRK999", "status": "In Transit"}]}
    mock_stream = _mock_httpx_stream(content=json.dumps(payload).encode())

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={
                "endpoint_url": "https://logistics.example.com/shipments",
                "method": "POST",
                "data_key": "shipments",
                "body": {"region": "NA"},
            },
        )

    assert response.status_code == 200
    data = response.json()
    assert data["records_count"] == 1
    assert data["records"][0]["tracking_no"] == "TRK999"
    assert data["metadata"]["envelope_key"] == "shipments"


def test_ingest_rest_endpoint_source_not_found(client: TestClient) -> None:
    response = client.post(
        "/api/v1/sources/9999/ingest/rest",
        json={"endpoint_url": "https://api.example.com/data"},
    )
    assert response.status_code == 404


def test_ingest_rest_endpoint_source_inactive(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Inactive REST", "rest", is_active=False)
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"endpoint_url": "https://api.example.com/data"},
    )
    assert response.status_code == 400
    assert "inactive" in response.json()["detail"].lower()


def test_ingest_rest_endpoint_source_type_mismatch(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "CSV Source", "csv")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"endpoint_url": "https://api.example.com/data"},
    )
    assert response.status_code == 400
    assert "expected 'rest'" in response.json()["detail"].lower()


def test_ingest_rest_endpoint_ssrf_protection_rejects_loopback(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "SSRF Target", "rest")

    with patch(
        "socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("127.0.0.1", 443))],
    ):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={"endpoint_url": "https://localhost:8080/admin"},
        )

    assert response.status_code == 400
    assert "ssrf protection" in response.json()["detail"].lower()


def test_ingest_rest_endpoint_ssrf_protection_rejects_credentials(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "SSRF Target", "rest")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"endpoint_url": "https://admin:pass123@api.example.com/data"},
    )
    assert response.status_code == 400
    assert "embedded credentials" in response.json()["detail"].lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_ingest_rest_endpoint_upstream_error_maps_to_502(
    mock_dns: MagicMock, client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Error Target", "rest")
    mock_stream = _mock_httpx_stream(status_code=500, is_error=True)

    with patch.object(httpx.Client, "stream", return_value=mock_stream):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={"endpoint_url": "https://api.example.com/error"},
        )

    assert response.status_code == 502
    assert "error status 500" in response.json()["detail"].lower()


@patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))])
def test_ingest_rest_endpoint_upstream_timeout_maps_to_504(
    mock_dns: MagicMock, client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Timeout Target", "rest")

    with patch.object(
        httpx.Client,
        "stream",
        side_effect=httpx.TimeoutException("Upstream timed out"),
    ):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={"endpoint_url": "https://api.example.com/timeout"},
        )

    assert response.status_code == 504
    assert "timed out" in response.json()["detail"].lower()


def test_ingest_rest_endpoint_malformed_url_returns_400(
    client: TestClient, db_session: Session
) -> None:
    source = _create_source(db_session, "Malformed URL Target", "rest")
    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/rest",
        json={"endpoint_url": "https://api.example.com:70000/orders"},
    )
    assert response.status_code == 400
    assert "malformed endpoint url" in response.json()["detail"].lower()
