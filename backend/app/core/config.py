"""Application configuration loaded strictly from environment variables."""

from functools import lru_cache
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central runtime configuration for the LOCDOCT backend."""

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = Field(default="LOCDOCT")
    app_env: Literal["development", "staging", "production", "test"] = Field(
        default="development"
    )
    debug: bool = Field(default=False)
    log_level: str = Field(default="INFO")
    api_v1_prefix: str = Field(default="/api/v1")

    # Database (configured via env; never hardcoded with credentials)
    database_url: str | None = Field(default=None)
    database_url_unpooled: str | None = Field(default=None)
    db_pool_size: int = Field(default=10, ge=1, le=100)
    db_max_overflow: int = Field(default=20, ge=0, le=100)
    db_pool_timeout_seconds: int = Field(default=30, ge=1, le=300)
    db_statement_timeout_ms: int = Field(default=15000, ge=500, le=300000)

    # Neon Auth (Managed Better Auth; optional when external provider disabled)
    neon_auth_base_url: str | None = Field(default=None)
    neon_auth_jwks_url: str | None = Field(default=None)

    # Redis
    redis_url: str | None = Field(default=None)

    # CORS
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://localhost:3000"]
    )

    # Auth settings (used from Phase 2 onward)
    jwt_secret_key: str | None = Field(default=None)
    jwt_algorithm: str = Field(default="HS256")
    access_token_expire_minutes: int = Field(default=15, ge=1, le=120)
    refresh_token_expire_days: int = Field(default=30, ge=1, le=90)
    cookie_secure: bool = Field(default=False)
    cookie_samesite: Literal["lax", "strict", "none"] = Field(default="lax")
    refresh_cookie_name: str = Field(default="locdoct_refresh_token")
    email_verification_expire_hours: int = Field(default=24, ge=1, le=168)
    password_reset_expire_minutes: int = Field(default=30, ge=5, le=120)

    # Storage
    storage_backend: Literal["local", "s3"] = Field(default="local")
    local_storage_path: str = Field(default="/var/lib/locdoct/storage")
    s3_bucket: str | None = Field(default=None)
    s3_endpoint_url: str | None = Field(default=None)
    s3_region: str = Field(default="us-east-1")
    s3_access_key_id: str | None = Field(default=None)
    s3_secret_access_key: str | None = Field(default=None)
    s3_prefix: str = Field(default="")
    max_upload_mb: int = Field(default=10, ge=1, le=50)
    max_photo_upload_mb: int = Field(default=5, ge=1, le=20)

    # Email / Notifications (optional SMTP in dev/prod)
    smtp_host: str | None = Field(default=None)
    smtp_port: int = Field(default=1025, ge=1, le=65535)
    smtp_username: str | None = Field(default=None)
    smtp_password: str | None = Field(default=None)
    smtp_from_email: str = Field(default="noreply@locdoct.local")
    smtp_use_tls: bool = Field(default=False)

    # Zero-cost open-source geocoding & location (OpenStreetMap + Photon + Overpass)
    photon_base_url: str = Field(default="https://photon.komoot.io")
    photon_timeout_seconds: float = Field(default=6.0, ge=1.0, le=30.0)
    photon_min_interval_seconds: float = Field(default=0.35, ge=0.0, le=10.0)
    photon_cache_ttl_seconds: int = Field(default=86400, ge=0, le=604800)

    overpass_base_url: str = Field(default="https://overpass-api.de/api/interpreter")
    overpass_timeout_seconds: float = Field(default=10.0, ge=1.0, le=30.0)
    overpass_min_interval_seconds: float = Field(default=1.0, ge=0.0, le=15.0)
    overpass_cache_ttl_seconds: int = Field(default=3600, ge=0, le=86400)

    @field_validator("photon_base_url")
    @classmethod
    def normalize_photon_url(cls, value: str) -> str:
        return value.strip().rstrip("/") or "https://photon.komoot.io"

    @field_validator("overpass_base_url")
    @classmethod
    def normalize_overpass_url(cls, value: str) -> str:
        return value.strip().rstrip("/") or "https://overpass-api.de/api/interpreter"

    @field_validator("database_url", "database_url_unpooled")
    @classmethod
    def normalize_database_url(cls, value: str | None) -> str | None:
        """Normalize managed Postgres URLs for SQLAlchemy's asyncpg driver.

        Render and Neon provide ``postgresql://`` (or the Heroku-style
        ``postgres://``) URLs. SQLAlchemy's async engine requires an async
        driver in the scheme, and asyncpg expects ``ssl`` rather than the
        libpq-style ``sslmode``. Neon also appends ``channel_binding``, which
        asyncpg does not implement, so drop it while keeping TLS required.
        """
        if not value:
            return value
        value = value.strip()
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                value = f"postgresql+asyncpg://{value[len(prefix):]}"
                break

        parts = urlsplit(value)
        if not parts.query:
            return value

        query = dict(parse_qsl(parts.query, keep_blank_values=True))
        sslmode = query.pop("sslmode", None)
        query.pop("channel_binding", None)
        if sslmode and "ssl" not in query:
            query["ssl"] = sslmode

        return urlunsplit(parts._replace(query=urlencode(query)))

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.upper()

    @model_validator(mode="after")
    def validate_s3_storage(self) -> "Settings":
        """Fail fast when S3 is selected without the required connection settings."""
        if self.storage_backend != "s3":
            return self

        required = {
            "S3_BUCKET": self.s3_bucket,
            "S3_ENDPOINT_URL": self.s3_endpoint_url,
            "S3_ACCESS_KEY_ID": self.s3_access_key_id,
            "S3_SECRET_ACCESS_KEY": self.s3_secret_access_key,
        }
        missing = [name for name, value in required.items() if not value]
        if missing:
            raise ValueError(
                "STORAGE_BACKEND=s3 requires: " + ", ".join(sorted(missing))
            )
        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
