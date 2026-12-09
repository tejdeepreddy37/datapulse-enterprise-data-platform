"""Isolated PostgreSQL integration tests.

These tests run only when DATAPULSE_TEST_DATABASE_URL is configured and
point strictly to a dedicated test database (database name ending with '_test').
Existing SQLite unit tests in other modules remain untouched.
"""

import io
import os
import subprocess
from collections.abc import Generator
from urllib.parse import urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import app

TEST_PG_URL = os.getenv("DATAPULSE_TEST_DATABASE_URL", "").strip()

pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not TEST_PG_URL,
        reason="DATAPULSE_TEST_DATABASE_URL is not set; skipping PostgreSQL tests.",
    ),
]


def _validate_isolated_test_db_url(url: str) -> str:
    """Refuses to run against non-PostgreSQL or non-test databases."""
    parsed = urlparse(url)
    if not parsed.scheme.startswith("postgresql"):
        raise RuntimeError(
            "DATAPULSE_TEST_DATABASE_URL must use a postgresql scheme."
        )
    db_name = parsed.path.lstrip("/")
    if not db_name.endswith("_test") or db_name == "datapulse":
        raise RuntimeError(
            f"Refusing to run integration tests against '{db_name}'. "
            "Database name must end with '_test'."
        )
    return url


@pytest.fixture(scope="module")
def pg_engine() -> Generator[Engine, None, None]:
    """Runs Alembic migrations against the isolated PostgreSQL test database."""
    url = _validate_isolated_test_db_url(TEST_PG_URL)

    env = os.environ.copy()
    env["DATABASE_URL"] = url
    env.setdefault("SECRET_KEY", "test-only-ephemeral-signing-key-not-for-prod")

    # Reset schema cleanly in the isolated test DB, then run all migrations
    engine = create_engine(url, future=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))

    result = subprocess.run(
        ["alembic", "upgrade", "head"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        engine.dispose()
        raise RuntimeError(f"alembic upgrade head failed: {result.stderr}")

    try:
        yield engine
    finally:
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
        engine.dispose()


@pytest.fixture
def pg_session(pg_engine: Engine) -> Generator[Session, None, None]:
    """Provides a PostgreSQL session with table cleanup after each test."""
    factory = sessionmaker(
        bind=pg_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    session = factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def pg_client(pg_session: Session) -> Generator[TestClient, None, None]:
    """TestClient wired to the isolated PostgreSQL test session."""

    def override_get_db() -> Generator[Session, None, None]:
        yield pg_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app=app, base_url="http://testserver") as client:
        yield client
    app.dependency_overrides.clear()


def test_postgres_alembic_migrations_and_schema(pg_engine: Engine) -> None:
    """Verify Alembic migrations provision all expected PostgreSQL tables."""
    tables = set(inspect(pg_engine).get_table_names())
    expected = {
        "alembic_version",
        "users",
        "data_sources",
        "ingestion_batches",
        "bronze_records",
        "data_quality_runs",
        "silver_records",
        "rejected_records",
        "gold_watermarks",
        "gold_processing_runs",
        "gold_inventory_items",
        "gold_sales_summary",
        "gold_sales_contributions",
        "gold_supplier_performance",
    }
    assert expected.issubset(tables)


def test_postgres_auth_register_login_and_me(pg_client: TestClient) -> None:
    """Verify user registration, login, duplicate conflict, and /me on PostgreSQL."""
    reg_payload = {
        "email": "pg_auditor@datapulse.io",
        "password": "StrongPgPassword123!",
        "full_name": "PostgreSQL Integration Auditor",
        "role": "analyst",
    }
    reg_resp = pg_client.post("/api/v1/auth/register", json=reg_payload)
    assert reg_resp.status_code == 201
    token = reg_resp.json()["access_token"]
    assert token

    dup_resp = pg_client.post("/api/v1/auth/register", json=reg_payload)
    assert dup_resp.status_code == 409

    me_resp = pg_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "pg_auditor@datapulse.io"

    bad_login = pg_client.post(
        "/api/v1/auth/login",
        json={"email": "pg_auditor@datapulse.io", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401


def test_postgres_end_to_end_medallion_and_incremental(pg_client: TestClient) -> None:
    """Verify CSV -> Bronze -> Quality (E=V+R) -> Silver/Rejected -> Gold."""
    source_payload = {
        "name": "PG Integration CSV Source",
        "source_type": "csv",
        "validation_config": {
            "version": 1,
            "fields": {
                "sku": {"type": "string", "required": True, "min_length": 3},
                "product_name": {"type": "string", "required": True},
                "quantity": {"type": "integer", "required": True, "min": 1},
                "unit_price": {"type": "number", "required": True, "min": 0.01},
                "warehouse": {
                    "type": "string",
                    "required": True,
                    "allowed_values": ["WH-NORTH", "WH-SOUTH"],
                },
            },
        },
    }
    src_resp = pg_client.post("/api/v1/sources", json=source_payload)
    assert src_resp.status_code == 201
    source_id = src_resp.json()["id"]

    csv_body = (
        "sku,product_name,quantity,unit_price,warehouse\n"
        "PG-SKU-1,Sensor Alpha,10,25.50,WH-NORTH\n"
        "PG-SKU-2,Valve Beta,5,100.00,WH-SOUTH\n"
        "PG-SKU-3,Pump Gamma,2,300.00,WH-NORTH\n"
        "PG-SKU-ERR,Bad Qty,-5,10.00,WH-NORTH\n"
    )
    ingest_resp = pg_client.post(
        f"/api/v1/sources/{source_id}/ingest/csv",
        files={"file": ("pg_test.csv", io.BytesIO(csv_body.encode()), "text/csv")},
        data={"delimiter": ","},
    )
    assert ingest_resp.status_code == 200
    batch_id = ingest_resp.json()["batch_id"]
    assert ingest_resp.json()["records_stored"] == 4

    # Quality processing
    q_resp = pg_client.post(f"/api/v1/batches/{batch_id}/process")
    assert q_resp.status_code == 200
    q_data = q_resp.json()
    assert q_data["records_examined"] == 4
    assert q_data["records_valid"] == 3
    assert q_data["records_rejected"] == 1
    assert (
        q_data["records_examined"]
        == q_data["records_valid"] + q_data["records_rejected"]
    )

    silver_resp = pg_client.get(f"/api/v1/batches/{batch_id}/silver-records")
    assert silver_resp.status_code == 200
    assert len(silver_resp.json()) == 3

    rej_resp = pg_client.get(f"/api/v1/batches/{batch_id}/rejected-records")
    assert rej_resp.status_code == 200
    assert len(rej_resp.json()) == 1
    assert rej_resp.json()[0]["rejection_reasons"][0]["error_code"] == (
        "MIN_VALUE_VIOLATION"
    )

    # Gold incremental processing + idempotency
    gold_1 = pg_client.post(f"/api/v1/sources/{source_id}/gold/process")
    assert gold_1.status_code == 200
    g1_data = gold_1.json()
    assert g1_data["records_considered"] == 3
    assert g1_data["records_inserted"] == 3
    assert g1_data["watermark_after"] > g1_data["watermark_before"]

    gold_2 = pg_client.post(f"/api/v1/sources/{source_id}/gold/process")
    assert gold_2.status_code == 200
    g2_data = gold_2.json()
    assert g2_data["records_considered"] == 0
    assert g2_data["watermark_after"] == g1_data["watermark_after"]

    inv_resp = pg_client.get("/api/v1/gold/inventory")
    assert inv_resp.status_code == 200
    skus = {item["sku"] for item in inv_resp.json()["items"]}
    assert {"PG-SKU-1", "PG-SKU-2", "PG-SKU-3"}.issubset(skus)

    # Verify authenticated quality-runs and persisted lineage on PostgreSQL
    login_resp = pg_client.post(
        "/api/v1/auth/login",
        json={
            "email": "pg_auditor@datapulse.io",
            "password": "StrongPgPassword123!",
        },
    )
    assert login_resp.status_code == 200
    auth_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    runs_resp = pg_client.get(
        f"/api/v1/quality-runs?batch_id={batch_id}", headers=auth_headers
    )
    assert runs_resp.status_code == 200
    assert len(runs_resp.json()) == 1

    lin_resp = pg_client.get(
        f"/api/v1/batches/{batch_id}/lineage", headers=auth_headers
    )
    assert lin_resp.status_code == 200
    lin_data = lin_resp.json()
    assert lin_data["total_records"] == 4
    assert lin_data["records"][0]["promoted_to_gold"] is True
    assert lin_data["records"][3]["outcome"] == "quarantined"
