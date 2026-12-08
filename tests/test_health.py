from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.core.config import get_settings


def test_health_check_status_code(client: TestClient) -> None:
    """Health check endpoint should return HTTP 200."""
    response = client.get("/health")
    assert response.status_code == 200


def test_health_check_payload_schema(client: TestClient) -> None:
    """Health check endpoint should return all expected fields with valid data types."""
    response = client.get("/health")
    assert response.status_code == 200

    data = response.json()
    assert "status" in data
    assert "environment" in data
    assert "version" in data
    assert "timestamp" in data

    assert data["status"] == "healthy"
    assert isinstance(data["environment"], str)
    assert isinstance(data["version"], str)
    assert isinstance(data["timestamp"], str)


def test_health_check_environment_and_version(client: TestClient) -> None:
    """Health check endpoint should reflect the configured environment and version."""
    settings = get_settings()
    response = client.get("/health")
    assert response.status_code == 200

    data = response.json()
    assert data["environment"] == settings.app_env
    assert data["version"] == settings.app_version


def test_health_check_timestamp_format(client: TestClient) -> None:
    """Timestamp should be an ISO 8601 string representing UTC time with zero offset."""
    response = client.get("/health")
    assert response.status_code == 200

    data = response.json()
    raw_timestamp = data["timestamp"]

    # Verify string representation explicitly designates UTC ('Z' or '+00:00')
    assert raw_timestamp.endswith("Z") or raw_timestamp.endswith("+00:00")

    # Parse ISO format datetime
    parsed_dt = datetime.fromisoformat(raw_timestamp)

    # Verify timezone exists and has an exact 0-second UTC offset
    assert parsed_dt.tzinfo is not None
    assert parsed_dt.utcoffset() == timedelta(0)

    # Verify the timestamp is synchronized with the current UTC time (within 60 seconds)
    now_utc = datetime.now(UTC)
    diff = abs((now_utc - parsed_dt).total_seconds())
    assert diff < 60


def test_versioned_health_endpoint(client: TestClient) -> None:
    """Health check should be accessible via the configured versioned route."""
    settings = get_settings()
    response = client.get(f"{settings.api_v1_prefix}/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"
