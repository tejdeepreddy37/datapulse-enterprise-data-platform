from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central application settings managed via environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "DataPulse"
    app_env: str = "development"
    app_version: str = "0.1.0"
    debug: bool = False
    host: str = "0.0.0.0"
    port: int = 8000
    api_v1_prefix: str = "/api/v1"

    # CORS origins: configured as a list of strings
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://localhost:4200",
        "http://localhost:8000",
    ]

    # Database configuration (PostgreSQL with psycopg3)
    # Expected format: postgresql+psycopg://user:password@host:port/dbname
    database_url: str | None = None

    # Authentication & Security
    # Required for JWT signing/verification; must be provided via environment or .env
    secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440  # 24 hours

    # Connection pooling parameters
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_timeout: int = 30
    db_pool_pre_ping: bool = True

    # Ingestion limits and security
    ingest_max_csv_size_bytes: int = 10 * 1024 * 1024  # 10 MB
    ingest_max_rest_response_bytes: int = 10 * 1024 * 1024  # 10 MB
    ingest_max_records: int = 10_000
    ingest_timeout_seconds: float = 15.0
    allow_insecure_http: bool = False
    outbound_domain_allowlist: list[str] = []

    @field_validator("secret_key")
    @classmethod
    def validate_secret_key(cls, v: str) -> str:
        stripped = v.strip()
        if len(stripped) < 16:
            raise ValueError(
                "SECRET_KEY must be at least 16 characters long."
            )
        return stripped

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | list[str]) -> list[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v

    @field_validator("outbound_domain_allowlist", mode="before")
    @classmethod
    def assemble_outbound_domain_allowlist(cls, v: str | list[str]) -> list[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [domain.strip().lower() for domain in v.split(",") if domain.strip()]
        if isinstance(v, list):
            return [str(domain).strip().lower() for domain in v if str(domain).strip()]
        return v


@lru_cache
def get_settings() -> Settings:
    """Cached factory returning an immutable application Settings singleton."""
    return Settings()
