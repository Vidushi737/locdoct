"""FastAPI application factory, lifespan management, middleware, and health probes."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import (
    RequestIDMiddleware,
    configure_logging,
    get_current_request_id,
)
from app.db.session import check_database_health, create_engine_and_sessionmaker
from app.modules.appointments.router import router as appointments_router
from app.modules.auth.router import router as auth_router
from app.modules.chambers.router import location_router
from app.modules.chambers.router import router as chambers_router
from app.modules.consultations.router import router as consultations_router
from app.modules.doctors.router import router as doctors_router
from app.modules.medfind.router import router as medfind_router
from app.modules.medical_records.router import router as medical_records_router
from app.modules.notifications.router import router as notifications_router
from app.modules.patients.router import router as patients_router
from app.modules.prescriptions.router import router as prescriptions_router
from app.modules.scheduling.router import router as scheduling_router

logger = logging.getLogger(__name__)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach baseline HTTP security headers across API responses."""

    def __init__(self, app: Any, *, enable_hsts: bool = False) -> None:
        super().__init__(app)
        self._enable_hsts = enable_hsts

    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=(self)"
        )
        # LOCDOCT serves private health data and bearer-authenticated APIs. Prevent
        # browsers and intermediary proxies from retaining responses on disk.
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Pragma", "no-cache")
        if not request.url.path.startswith(("/docs", "/redoc")):
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'",
            )
        if self._enable_hsts:
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response


async def check_redis_health(redis_client: Redis | None) -> tuple[bool, str]:
    """Verify Redis connectivity via PING."""
    if redis_client is None:
        return False, "not configured"
    try:
        pong = await redis_client.ping()
        return (True, "ok") if pong else (False, "no pong")
    except Exception as exc:  # noqa: BLE001
        return False, str(exc.__class__.__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Construct and configure a FastAPI application instance."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine, session_factory = create_engine_and_sessionmaker(resolved_settings)
        redis_client: Redis | None = (
            Redis.from_url(
                resolved_settings.redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
            if resolved_settings.redis_url
            else None
        )
        application.state.settings = resolved_settings
        application.state.db_engine = engine
        application.state.session_factory = session_factory
        application.state.redis_client = redis_client
        logger.info("LOCDOCT API startup complete")
        try:
            yield
        finally:
            if redis_client is not None:
                await redis_client.aclose()
            if engine is not None:
                await engine.dispose()
            logger.info("LOCDOCT API shutdown complete")

    docs_url = "/docs" if resolved_settings.app_env != "production" else None
    redoc_url = "/redoc" if resolved_settings.app_env != "production" else None
    openapi_url = (
        f"{resolved_settings.api_v1_prefix}/openapi.json"
        if resolved_settings.app_env != "production"
        else None
    )

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )
    application.add_middleware(
        SecurityHeadersMiddleware,
        enable_hsts=resolved_settings.app_env == "production" or resolved_settings.cookie_secure,
    )
    application.add_middleware(RequestIDMiddleware)
    register_exception_handlers(application)

    @application.get("/health/live", tags=["health"])
    async def health_live(request: Request) -> dict[str, Any]:
        return {
            "status": "ok",
            "app": resolved_settings.app_name,
            "request_id": getattr(request.state, "request_id", get_current_request_id()),
        }

    @application.get("/health/ready", tags=["health"])
    async def health_ready(request: Request) -> JSONResponse:
        db_ok, db_detail = await check_database_health(
            getattr(request.app.state, "db_engine", None)
        )
        redis_ok, redis_detail = await check_redis_health(
            getattr(request.app.state, "redis_client", None)
        )
        all_ok = db_ok and redis_ok
        payload = {
            "status": "ok" if all_ok else "degraded",
            "app": resolved_settings.app_name,
            "checks": {
                "db": db_detail,
                "redis": redis_detail,
            },
            "request_id": getattr(request.state, "request_id", get_current_request_id()),
        }
        return JSONResponse(
            status_code=status.HTTP_200_OK if all_ok else status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload,
        )

    application.include_router(auth_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(patients_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(doctors_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(chambers_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(location_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(scheduling_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(appointments_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(consultations_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(prescriptions_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(medical_records_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(medfind_router, prefix=resolved_settings.api_v1_prefix)
    application.include_router(notifications_router, prefix=resolved_settings.api_v1_prefix)

    return application


app = create_app()
