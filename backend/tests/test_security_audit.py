"""Phase 10 security headers and route-by-route authorization audit tests."""

import uuid

from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import create_app


def _test_settings() -> Settings:
    return Settings(
        _env_file=None,
        app_name="LOCDOCT",
        app_env="production",
        debug=False,
        jwt_secret_key="test-jwt-secret-key-with-at-least-32-chars-ok",
        cookie_secure=True,
    )


async def test_security_headers_attached_and_prod_docs_disabled() -> None:
    app = create_app(_test_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/live")
        assert resp.status_code == 200
        assert resp.headers["X-Content-Type-Options"] == "nosniff"
        assert resp.headers["X-Frame-Options"] == "DENY"
        assert resp.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert "Strict-Transport-Security" in resp.headers
        assert "Content-Security-Policy" in resp.headers

        # OpenAPI docs are disabled in production
        assert (await client.get("/docs")).status_code == 404
        assert (await client.get("/api/v1/openapi.json")).status_code == 404


async def test_protected_routes_reject_anonymous_requests_with_401() -> None:
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def _dummy_session():
        yield object()

    app = create_app(_test_settings())
    app.state.session_factory = _dummy_session
    sample_id = uuid.uuid4()
    protected_routes = [
        ("GET", "/api/v1/auth/me"),
        ("GET", "/api/v1/patients/me"),
        ("GET", "/api/v1/doctors/me"),
        ("GET", "/api/v1/chambers"),
        ("GET", "/api/v1/appointments"),
        ("POST", f"/api/v1/appointments/{sample_id}/consultation"),
        ("GET", "/api/v1/prescriptions"),
        ("GET", f"/api/v1/prescriptions/{sample_id}/pdf"),
        ("GET", "/api/v1/medical-records"),
        ("GET", f"/api/v1/files/{sample_id}/download"),
        ("GET", "/api/v1/doctor/patients"),
        ("POST", "/api/v1/medfind/enquiries"),
        ("GET", "/api/v1/medfind/enquiries"),
        ("GET", "/api/v1/notifications"),
        ("GET", "/api/v1/notifications/unread-count"),
    ]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for method, path in protected_routes:
            resp = await client.request(method, path)
            assert resp.status_code == 401, (
                f"Expected 401 for {method} {path}, got {resp.status_code}"
            )
