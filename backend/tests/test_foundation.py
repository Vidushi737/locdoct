"""Phase 1 foundation tests: config, health probes, request-ID, and error envelope."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
from fastapi import APIRouter
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import ConflictError
from app.main import create_app


class _HealthyConn:
    async def execute(self, _stmt: object) -> int:
        return 1


class _HealthyEngine:
    @asynccontextmanager
    async def connect(self) -> AsyncIterator[_HealthyConn]:
        yield _HealthyConn()

    async def dispose(self) -> None:
        return None


class _FailingEngine:
    @asynccontextmanager
    async def connect(self) -> AsyncIterator[_HealthyConn]:
        raise ConnectionRefusedError("db down")
        yield _HealthyConn()  # pragma: no cover

    async def dispose(self) -> None:
        return None


class _HealthyRedis:
    async def ping(self) -> bool:
        return True

    async def aclose(self) -> None:
        return None


class _FailingRedis:
    async def ping(self) -> bool:
        raise ConnectionError("redis down")

    async def aclose(self) -> None:
        return None


def _test_settings() -> Settings:
    return Settings(
        app_name="LOCDOCT",
        app_env="test",
        debug=False,
        log_level="WARNING",
        database_url=None,
        redis_url=None,
    )


def test_settings_loads_defaults_without_hardcoded_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    monkeypatch.setenv("APP_NAME", "LOCDOCT")
    monkeypatch.setenv("DB_POOL_SIZE", "12")
    settings = Settings(_env_file=None)
    assert settings.app_name == "LOCDOCT"
    assert settings.db_pool_size == 12
    assert settings.database_url is None
    assert settings.jwt_secret_key is None


def test_database_url_is_normalized_to_asyncpg() -> None:
    for raw in (
        "postgresql://user:pass@db:5432/locdoct",
        "postgres://user:pass@db:5432/locdoct",
    ):
        settings = Settings(_env_file=None, database_url=raw)
        assert settings.database_url == "postgresql+asyncpg://user:pass@db:5432/locdoct"


def test_asyncpg_database_url_is_left_unchanged() -> None:
    url = "postgresql+asyncpg://user:pass@db:5432/locdoct"
    assert Settings(_env_file=None, database_url=url).database_url == url


def test_neon_database_url_is_normalized_for_asyncpg() -> None:
    settings = Settings(
        _env_file=None,
        database_url=(
            "postgresql://user:pass@ep-example.ap-southeast-1.aws.neon.tech/neondb"
            "?sslmode=require&channel_binding=require"
        ),
    )
    assert settings.database_url == (
        "postgresql+asyncpg://user:pass@ep-example.ap-southeast-1.aws.neon.tech/neondb"
        "?ssl=require"
    )


def test_s3_storage_requires_complete_configuration() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, storage_backend="s3")


async def test_health_live_returns_ok_and_request_id() -> None:
    app = create_app(_test_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/live", headers={"X-Request-ID": "req-phase1-check"})

    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "req-phase1-check"
    body = resp.json()
    assert body["status"] == "ok"
    assert body["app"] == "LOCDOCT"
    assert body["request_id"] == "req-phase1-check"


async def test_security_headers_prevent_caching_private_api_responses() -> None:
    app = create_app(_test_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/live")

    assert resp.headers["Cache-Control"] == "no-store"
    assert resp.headers["Pragma"] == "no-cache"
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Content-Security-Policy"] == "default-src 'none'; frame-ancestors 'none'"


async def test_health_ready_returns_503_when_dependencies_unconfigured_or_down() -> None:
    app = create_app(_test_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/ready")
        assert resp.status_code == 503
        body = resp.json()
        assert body["status"] == "degraded"
        assert body["checks"]["db"] == "not configured"
        assert body["checks"]["redis"] == "not configured"

        # Simulate DB down + Redis up -> still 503
        app.state.db_engine = _FailingEngine()
        app.state.redis_client = _HealthyRedis()
        resp_db_down = await client.get("/health/ready")
        assert resp_db_down.status_code == 503
        assert resp_db_down.json()["checks"]["db"] == "ConnectionRefusedError"
        assert resp_db_down.json()["checks"]["redis"] == "ok"

        # Simulate DB up + Redis down -> 503
        app.state.db_engine = _HealthyEngine()
        app.state.redis_client = _FailingRedis()
        resp_redis_down = await client.get("/health/ready")
        assert resp_redis_down.status_code == 503
        assert resp_redis_down.json()["checks"]["db"] == "ok"
        assert resp_redis_down.json()["checks"]["redis"] == "ConnectionError"


async def test_health_ready_returns_200_when_db_and_redis_healthy() -> None:
    app = create_app(_test_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        app.state.db_engine = _HealthyEngine()
        app.state.redis_client = _HealthyRedis()
        resp = await client.get("/health/ready")

    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["checks"] == {"db": "ok", "redis": "ok"}


async def test_error_envelope_shape_for_domain_and_http_errors() -> None:
    app = create_app(_test_settings())
    test_router = APIRouter()

    @test_router.get("/boom")
    async def trigger_conflict() -> None:
        raise ConflictError(
            code="APPOINTMENT_SLOT_TAKEN",
            message="The selected appointment slot is no longer available.",
        )

    app.include_router(test_router)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        conflict_resp = await client.get("/boom", headers={"X-Request-ID": "trace-409"})
        not_found_resp = await client.get("/does-not-exist")

    assert conflict_resp.status_code == 409
    assert conflict_resp.headers["X-Request-ID"] == "trace-409"
    assert conflict_resp.json() == {
        "error": {
            "code": "APPOINTMENT_SLOT_TAKEN",
            "message": "The selected appointment slot is no longer available.",
            "request_id": "trace-409",
        }
    }

    assert not_found_resp.status_code == 404
    nf_body = not_found_resp.json()
    assert nf_body["error"]["code"] == "NOT_FOUND"
    assert nf_body["error"]["request_id"] == not_found_resp.headers["X-Request-ID"]


def test_neon_database_urls_normalized_and_pooler_skips_startup_options() -> None:
    from app.db.session import create_engine_and_sessionmaker

    settings = Settings(
        _env_file=None,
        database_url=(
            "postgresql://user:pass@ep-demo-pooler.c-5.ap-southeast-1.aws.neon.tech/"
            "neondb?channel_binding=require&sslmode=require"
        ),
        database_url_unpooled=(
            "postgresql://user:pass@ep-demo.c-5.ap-southeast-1.aws.neon.tech/"
            "neondb?channel_binding=require&sslmode=require"
        ),
    )

    assert settings.database_url is not None
    assert settings.database_url.startswith("postgresql+asyncpg://")
    assert "ssl=require" in settings.database_url
    assert "channel_binding" not in settings.database_url
    assert settings.database_url_unpooled is not None
    assert settings.database_url_unpooled.startswith("postgresql+asyncpg://")
    assert "-pooler." not in settings.database_url_unpooled

    engine, _ = create_engine_and_sessionmaker(settings)
    assert engine is not None


def test_verify_neon_auth_token_eddsa_jwks(monkeypatch: pytest.MonkeyPatch) -> None:
    import json
    from datetime import UTC, datetime, timedelta

    import jwt
    from cryptography.hazmat.primitives.asymmetric import ed25519
    from jwt.algorithms import OKPAlgorithm

    from app.core.errors import UnauthorizedError
    from app.core.security import verify_neon_auth_token

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "test-eddsa-key"
    public_jwk["use"] = "sig"
    public_jwk["alg"] = "EdDSA"

    class _FakeJWKClient:
        def get_signing_key_from_jwt(self, _token: str) -> object:
            return jwt.PyJWK.from_dict(public_jwk)

    monkeypatch.setattr(
        "app.core.security._get_neon_jwk_client",
        lambda _url: _FakeJWKClient(),
    )

    settings = Settings(
        _env_file=None,
        neon_auth_jwks_url="https://auth.example.neon.tech/.well-known/jwks.json",
    )
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": "neon-user-123",
            "email": "Patient.Neon@Example.com",
            "email_verified": True,
            "name": "Neon Patient",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "test-eddsa-key"},
    )

    claims = verify_neon_auth_token(token, settings)
    assert claims.sub == "neon-user-123"
    assert claims.email == "patient.neon@example.com"
    assert claims.email_verified is True
    assert claims.name == "Neon Patient"

    bad_token = jwt.encode(
        {
            "sub": "neon-user-123",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "test-eddsa-key"},
    )
    with pytest.raises(UnauthorizedError):
        verify_neon_auth_token(bad_token, settings)
