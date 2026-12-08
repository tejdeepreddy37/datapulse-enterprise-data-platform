from collections.abc import Generator
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.main import app

settings = get_settings()
BASE_URL = f"{settings.api_v1_prefix}/sources"


# --- Creation Tests ---


def test_create_data_source_success(client: TestClient) -> None:
    """POST /sources creates a new data source defaulting to active."""
    payload = {
        "name": "SAP ERP Logistics",
        "source_type": "postgresql",
    }
    response = client.post(BASE_URL, json=payload)
    assert response.status_code == 201

    data = response.json()
    assert data["id"] is not None
    assert data["id"] > 0
    assert data["name"] == "SAP ERP Logistics"
    assert data["source_type"] == "postgresql"
    assert data["is_active"] is True
    assert "created_at" in data


def test_create_data_source_duplicate_names_allowed(client: TestClient) -> None:
    """Duplicate data source names are allowed per design specification."""
    payload = {"name": "Kafka Telemetry Stream", "source_type": "kafka"}
    res1 = client.post(BASE_URL, json=payload)
    res2 = client.post(BASE_URL, json=payload)

    assert res1.status_code == 201
    assert res2.status_code == 201
    assert res1.json()["id"] != res2.json()["id"]
    assert res1.json()["name"] == res2.json()["name"]


def test_create_data_source_validation_errors(client: TestClient) -> None:
    """POST /sources rejects missing, empty, or whitespace-only inputs with HTTP 422."""
    # Missing required field
    res_missing = client.post(BASE_URL, json={"name": "Only Name"})
    assert res_missing.status_code == 422

    # Empty string name
    res_empty = client.post(BASE_URL, json={"name": "", "source_type": "api"})
    assert res_empty.status_code == 422

    # Whitespace-only name
    res_whitespace = client.post(BASE_URL, json={"name": "   ", "source_type": "api"})
    assert res_whitespace.status_code == 422

    # Whitespace-only source_type
    res_ws_type = client.post(
        BASE_URL, json={"name": "Valid Name", "source_type": "   "}
    )
    assert res_ws_type.status_code == 422


def test_create_data_source_trims_whitespace(client: TestClient) -> None:
    """POST /sources strips leading and trailing whitespace from input strings."""
    payload = {
        "name": "  Trimmed Source Name  ",
        "source_type": "  rest_api  ",
    }
    response = client.post(BASE_URL, json=payload)
    assert response.status_code == 201

    data = response.json()
    assert data["name"] == "Trimmed Source Name"
    assert data["source_type"] == "rest_api"


# --- Retrieval & Listing Tests ---


def test_get_source_by_id_success(client: TestClient) -> None:
    """GET /sources/{source_id} retrieves an existing data source."""
    create_res = client.post(
        BASE_URL, json={"name": "Source Alpha", "source_type": "s3_bucket"}
    )
    source_id = create_res.json()["id"]

    response = client.get(f"{BASE_URL}/{source_id}")
    assert response.status_code == 200

    data = response.json()
    assert data["id"] == source_id
    assert data["name"] == "Source Alpha"
    assert data["source_type"] == "s3_bucket"


def test_get_source_by_id_not_found(client: TestClient) -> None:
    """GET /sources/{source_id} returns HTTP 404 for a nonexistent ID."""
    response = client.get(f"{BASE_URL}/999999")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_list_sources_pagination(client: TestClient) -> None:
    """GET /sources returns paginated data sources respecting skip and limit."""
    for i in range(5):
        client.post(
            BASE_URL,
            json={"name": f"Source {i}", "source_type": "mock_protocol"},
        )

    # First page: limit 2
    res_page1 = client.get(f"{BASE_URL}?skip=0&limit=2")
    assert res_page1.status_code == 200
    data_page1 = res_page1.json()
    assert len(data_page1) == 2

    # Second page: skip 2, limit 2
    res_page2 = client.get(f"{BASE_URL}?skip=2&limit=2")
    assert res_page2.status_code == 200
    data_page2 = res_page2.json()
    assert len(data_page2) == 2

    # Verify no overlap between page 1 and page 2
    ids_page1 = {item["id"] for item in data_page1}
    ids_page2 = {item["id"] for item in data_page2}
    assert ids_page1.isdisjoint(ids_page2)


def test_list_sources_active_filtering(client: TestClient) -> None:
    """GET /sources filters correctly by is_active query parameter."""
    res_active = client.post(
        BASE_URL, json={"name": "Active One", "source_type": "rest"}
    )
    active_id = res_active.json()["id"]

    res_inactive = client.post(
        BASE_URL, json={"name": "To Deactivate", "source_type": "rest"}
    )
    inactive_id = res_inactive.json()["id"]
    client.patch(f"{BASE_URL}/{inactive_id}/deactivate")

    # Filter active only
    res_filter_active = client.get(f"{BASE_URL}?is_active=true")
    assert res_filter_active.status_code == 200
    active_ids = [item["id"] for item in res_filter_active.json()]
    assert active_id in active_ids
    assert inactive_id not in active_ids

    # Filter inactive only
    res_filter_inactive = client.get(f"{BASE_URL}?is_active=false")
    assert res_filter_inactive.status_code == 200
    inactive_ids = [item["id"] for item in res_filter_inactive.json()]
    assert inactive_id in inactive_ids
    assert active_id not in inactive_ids


# --- Partial Update Tests ---


def test_partial_update_name_only(client: TestClient) -> None:
    """PATCH /sources/{id} updates only the name, preserving other fields."""
    create_res = client.post(
        BASE_URL, json={"name": "Original Name", "source_type": "database"}
    )
    source_id = create_res.json()["id"]

    patch_res = client.patch(f"{BASE_URL}/{source_id}", json={"name": "Renamed Source"})
    assert patch_res.status_code == 200

    data = patch_res.json()
    assert data["id"] == source_id
    assert data["name"] == "Renamed Source"
    assert data["source_type"] == "database"
    assert data["is_active"] is True


def test_partial_update_source_type_only(client: TestClient) -> None:
    """PATCH /sources/{id} updates only the source_type, preserving other fields."""
    create_res = client.post(
        BASE_URL, json={"name": "Static Name", "source_type": "old_type"}
    )
    source_id = create_res.json()["id"]

    patch_res = client.patch(
        f"{BASE_URL}/{source_id}", json={"source_type": "new_type"}
    )
    assert patch_res.status_code == 200

    data = patch_res.json()
    assert data["id"] == source_id
    assert data["name"] == "Static Name"
    assert data["source_type"] == "new_type"


def test_partial_update_empty_payload_rejected(client: TestClient) -> None:
    """PATCH /sources/{id} rejects an empty payload ({}) with HTTP 422."""
    create_res = client.post(
        BASE_URL, json={"name": "Source X", "source_type": "stream"}
    )
    source_id = create_res.json()["id"]

    patch_res = client.patch(f"{BASE_URL}/{source_id}", json={})
    assert patch_res.status_code == 422


def test_partial_update_explicit_null_rejected(client: TestClient) -> None:
    """PATCH /sources/{id} rejects explicit null values with HTTP 422."""
    create_res = client.post(
        BASE_URL, json={"name": "Supplier Endpoint", "source_type": "rest"}
    )
    source_id = create_res.json()["id"]

    # {"name": null}
    res_null_name = client.patch(f"{BASE_URL}/{source_id}", json={"name": None})
    assert res_null_name.status_code == 422

    # {"source_type": null}
    res_null_type = client.patch(f"{BASE_URL}/{source_id}", json={"source_type": None})
    assert res_null_type.status_code == 422

    # {"name": "Valid Name", "source_type": null}
    res_mixed_null = client.patch(
        f"{BASE_URL}/{source_id}",
        json={"name": "Valid Name", "source_type": None},
    )
    assert res_mixed_null.status_code == 422


def test_partial_update_not_found(client: TestClient) -> None:
    """PATCH /sources/{id} returns HTTP 404 for nonexistent source."""
    response = client.patch(f"{BASE_URL}/999999", json={"name": "New"})
    assert response.status_code == 404


# --- Activation & Deactivation Tests ---


def test_activate_and_deactivate_lifecycle(client: TestClient) -> None:
    """PATCH /sources/{id}/activate and /deactivate manage operational status."""
    create_res = client.post(
        BASE_URL, json={"name": "Toggle Source", "source_type": "mqtt"}
    )
    source_id = create_res.json()["id"]
    assert create_res.json()["is_active"] is True

    # Deactivate
    deact_res = client.patch(f"{BASE_URL}/{source_id}/deactivate")
    assert deact_res.status_code == 200
    assert deact_res.json()["is_active"] is False

    # Activate
    act_res = client.patch(f"{BASE_URL}/{source_id}/activate")
    assert act_res.status_code == 200
    assert act_res.json()["is_active"] is True

    # Repeated activation is idempotent
    repeat_res = client.patch(f"{BASE_URL}/{source_id}/activate")
    assert repeat_res.status_code == 200
    assert repeat_res.json()["is_active"] is True


def test_activate_deactivate_not_found(client: TestClient) -> None:
    """PATCH activate and deactivate return HTTP 404 for nonexistent source."""
    res_act = client.patch(f"{BASE_URL}/999999/activate")
    assert res_act.status_code == 404

    res_deact = client.patch(f"{BASE_URL}/999999/deactivate")
    assert res_deact.status_code == 404


# --- Error Handling & Rollback Tests ---


def test_database_failure_returns_sanitized_500(client: TestClient) -> None:
    """Database failures trigger rollback, assert rollback, and restore overrides."""
    original_overrides = dict(app.dependency_overrides)
    mock_session = MagicMock(spec=Session)
    mock_session.commit.side_effect = OperationalError(
        "statement timeout on node; conn_str=postgres://user:pass@db:5432",
        params=None,
        orig=Exception(),
    )

    def failing_get_db() -> Generator[Session, None, None]:
        yield mock_session

    try:
        app.dependency_overrides[get_db] = failing_get_db
        with TestClient(app=app, base_url="http://testserver") as test_client:
            response = test_client.post(
                BASE_URL, json={"name": "Fail Source", "source_type": "any"}
            )
            assert response.status_code == 500
            data = response.json()
            assert "detail" in data
            assert (
                data["detail"] == "An error occurred while processing the data source."
            )

            # Explicitly assert rollback was called on simulated failure
            mock_session.rollback.assert_called_once()

            # Verify no internal database or credentials leak
            assert "conn_str" not in response.text
            assert "postgres://" not in response.text
            assert "Traceback" not in response.text
    finally:
        # Restore original dependency overrides cleanly
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)


# --- Regression Tests for Health Endpoints ---


def test_health_endpoints_regression_unaffected(client: TestClient) -> None:
    """Existing liveness and readiness endpoints remain functional."""
    # Root liveness
    res_root = client.get("/health")
    assert res_root.status_code == 200
    assert res_root.json()["status"] == "healthy"

    # Versioned liveness
    res_v1_health = client.get(f"{settings.api_v1_prefix}/health")
    assert res_v1_health.status_code == 200
    assert res_v1_health.json()["status"] == "healthy"

    # Database readiness
    res_db_health = client.get(f"{settings.api_v1_prefix}/health/database")
    assert res_db_health.status_code == 200
    assert res_db_health.json()["database"] == "connected"


# --- Validation Config Lifecycle Tests ---


def test_source_validation_config_patch_lifecycle(client: TestClient) -> None:
    """validation_config is persisted on create, updated on PATCH, preserved when

    omitted, and cleared when set to null explicitly.
    """
    initial_config = {
        "version": 1,
        "fields": {
            "sku": {"type": "string", "required": True, "nullable": False},
        },
    }

    # 1. Create with validation_config
    create_res = client.post(
        BASE_URL,
        json={
            "name": "Configured Source",
            "source_type": "csv",
            "validation_config": initial_config,
        },
    )
    assert create_res.status_code == 201
    source_id = create_res.json()["id"]
    assert create_res.json()["validation_config"]["version"] == 1
    assert "sku" in create_res.json()["validation_config"]["fields"]

    # 2. PATCH name only: validation_config must be preserved
    patch_name_res = client.patch(
        f"{BASE_URL}/{source_id}",
        json={"name": "Renamed Source"},
    )
    assert patch_name_res.status_code == 200
    assert patch_name_res.json()["name"] == "Renamed Source"
    assert patch_name_res.json()["validation_config"] is not None
    assert patch_name_res.json()["validation_config"]["version"] == 1

    # 3. PATCH update validation_config
    updated_config = {
        "version": 1,
        "fields": {
            "sku": {"type": "string", "required": True, "nullable": False},
            "quantity": {"type": "integer", "min": 0},
        },
    }
    patch_cfg_res = client.patch(
        f"{BASE_URL}/{source_id}",
        json={"validation_config": updated_config},
    )
    assert patch_cfg_res.status_code == 200
    assert "quantity" in patch_cfg_res.json()["validation_config"]["fields"]

    # 4. PATCH validation_config to null: clears config
    patch_clear_res = client.patch(
        f"{BASE_URL}/{source_id}",
        json={"validation_config": None},
    )
    assert patch_clear_res.status_code == 200
    assert patch_clear_res.json()["validation_config"] is None

    # Verify retrieval reflects cleared state
    get_res = client.get(f"{BASE_URL}/{source_id}")
    assert get_res.status_code == 200
    assert get_res.json()["validation_config"] is None


def test_source_validation_config_invalid_payload_rejected(
    client: TestClient,
) -> None:
    """Invalid validation_config schemas are rejected with HTTP 422."""
    # Invalid version (ge=1)
    res_bad_ver = client.post(
        BASE_URL,
        json={
            "name": "Bad Ver",
            "source_type": "csv",
            "validation_config": {"version": 0, "fields": {}},
        },
    )
    assert res_bad_ver.status_code == 422

    # Invalid field type
    res_bad_type = client.post(
        BASE_URL,
        json={
            "name": "Bad Type",
            "source_type": "csv",
            "validation_config": {
                "version": 1,
                "fields": {"qty": {"type": "unknown_type"}},
            },
        },
    )
    assert res_bad_type.status_code == 422

    # Invalid rule: min > max
    res_bad_rule = client.post(
        BASE_URL,
        json={
            "name": "Bad Rule",
            "source_type": "csv",
            "validation_config": {
                "version": 1,
                "fields": {"qty": {"type": "integer", "min": 100, "max": 10}},
            },
        },
    )
    assert res_bad_rule.status_code == 422
