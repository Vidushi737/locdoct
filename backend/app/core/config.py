"""Application configuration loaded strictly from environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central runtime configuration for the LOCDOCT backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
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
    db_pool_size: int = Field(default=10, ge=1, le=100)
    db_max_overflow: int = Field(default=20, ge=0, le=100)
    db_pool_timeout_seconds: int = Field(default=30, ge=1, le=300)
    db_statement_timeout_ms: int = Field(default=15000, ge=500, le=300000)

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
    max_upload_mb: int = Field(default=10, ge=1, le=50)
    max_photo_upload_mb: int = Field(default=5, ge=1, le=20)

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str | None) -> str | None:
        """Force the asyncpg driver for managed Postgres URLs.

        Render and several other platforms provide ``postgresql://`` (or the
        Heroku-style ``postgres://``) URLs. SQLAlchemy's async engine requires
        an async driver in the scheme, so normalise it here instead of asking
        operators to edit the value in the dashboard.
        """
        if not value:
            return value
        value = value.strip()
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return f"postgresql+asyncpg://{value[len(prefix):]}"
        return value

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.upper()


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
