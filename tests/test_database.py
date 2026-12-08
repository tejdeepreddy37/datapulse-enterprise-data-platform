from collections.abc import Generator
from datetime import UTC, datetime
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import create_db_engine, get_db
from app.main import app
from app.models.data_source import DataSource


def test_data_source_model_creation(db_session: Session) -> None:
    """DataSource model can be created, persisted, and queried."""
    source = DataSource(
        name="ERP SAP Warehouse",
        source_type="postgresql",
        is_active=True,
    )
    db_session.add(source)
    db_session.commit()
    db_session.refresh(source)

    assert source.id is not None
    assert source.id > 0
    assert source.name == "ERP SAP Warehouse"
    assert source.source_type == "postgresql"
    assert source.is_active is True
    assert source.created_at is not None
    assert isinstance(source.created_at, datetime)
    assert "ERP SAP Warehouse" in repr(source)


def test_data_source_model_default_values(db_session: Session) -> None:
    """DataSource defaults is_active to True when unspecified."""
    source = DataSource(
        name="Telemetry Stream",
        source_type="kafka_topic",
    )
    db_session.add(source)
    db_session.commit()
    db_session.refresh(source)

    assert source.is_active is True


def test_data_source_model_constraints(db_session: Session) -> None:
    """DataSource enforces non-null name constraint."""
    invalid_source = DataSource(
        name=None,  # type: ignore[arg-type]
        source_type="api",
    )
    db_session.add(invalid_source)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_engine_factory_raises_when_unconfigured() -> None:
    """create_db_engine raises a descriptive RuntimeError when database_url is empty."""
    with pytest.raises(RuntimeError, match="DATABASE_URL is not configured"):
        create_db_engine(database_url="")


def test_get_db_session_lifecycle(monkeypatch: pytest.MonkeyPatch) -> None:
    """get_db yields a session and guarantees closure upon completion."""
    mock_session = MagicMock(spec=Session)
    mock_factory = MagicMock(return_value=mock_session)

    monkeypatch.setattr("app.db.session.get_session_factory", lambda: mock_factory)

    gen = get_db()
    session = next(gen)
    assert session is mock_session
    mock_session.close.assert_not_called()

    with pytest.raises(StopIteration):
        next(gen)

    mock_session.close.assert_called_once()


def test_database_readiness_endpoint_success(client: TestClient) -> None:
    """GET /api/v1/health/database returns HTTP 200 when database is reachable."""
    settings = get_settings()
    response = client.get(f"{settings.api_v1_prefix}/health/database")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "healthy"
    assert data["database"] == "connected"
    assert "timestamp" in data

    # Verify timestamp is recent UTC
    parsed_dt = datetime.fromisoformat(data["timestamp"])
    diff = abs((datetime.now(UTC) - parsed_dt).total_seconds())
    assert diff < 60


def test_database_readiness_endpoint_unconfigured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /health/database returns HTTP 503 when DATABASE_URL is not configured."""
    settings = get_settings()
    monkeypatch.setattr(settings, "database_url", "")

    # Client without test db override to test default unconfigured behavior
    app.dependency_overrides.clear()
    with TestClient(app=app, base_url="http://testserver") as unconfigured_client:
        response = unconfigured_client.get(f"{settings.api_v1_prefix}/health/database")
        assert response.status_code == 503
        data = response.json()
        assert "detail" in data
        assert data["detail"]["status"] == "unhealthy"
        assert data["detail"]["database"] == "unavailable"
        # Ensure sensitive details are not leaked
        assert "postgresql" not in response.text
        assert "password" not in response.text
        assert "Traceback" not in response.text


def test_database_readiness_endpoint_connection_failure() -> None:
    """GET /api/v1/health/database returns HTTP 503 when query execution fails."""
    settings = get_settings()

    def failing_get_db() -> Generator[Session, None, None]:
        mock_session = MagicMock(spec=Session)
        mock_session.execute.side_effect = OperationalError(
            "connection refused", params=None, orig=Exception()
        )
        yield mock_session

    app.dependency_overrides[get_db] = failing_get_db
    with TestClient(app=app, base_url="http://testserver") as test_client:
        response = test_client.get(f"{settings.api_v1_prefix}/health/database")
        assert response.status_code == 503
        data = response.json()
        assert data["detail"]["status"] == "unhealthy"
        assert data["detail"]["database"] == "unavailable"
        assert "connection refused" not in response.text
    app.dependency_overrides.clear()


def test_alembic_migrations_execute_head_on_isolated_db(tmp_path) -> None:
    """Alembic migrations upgrade to head successfully on an isolated test database."""
    from pathlib import Path

    from alembic.config import Config
    from sqlalchemy import create_engine, text

    from alembic import command

    db_path = Path(tmp_path) / "test_migration.db"
    url = f"sqlite:///{db_path}"

    alembic_cfg = Config("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", url)

    command.upgrade(alembic_cfg, "head")

    engine = create_engine(url)
    with engine.connect() as conn:
        result = conn.execute(text("SELECT count(*) FROM data_sources"))
        assert result.scalar() == 0
    engine.dispose()
