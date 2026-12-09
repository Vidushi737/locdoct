"""Centralized error types and exception handlers producing a uniform error envelope."""

import logging
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import get_current_request_id

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Base domain/application error mapped to a structured JSON error envelope."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: Any | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


class NotFoundError(AppError):
    def __init__(self, code: str = "NOT_FOUND", message: str = "Resource not found.") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_404_NOT_FOUND)


class ConflictError(AppError):
    def __init__(self, code: str = "CONFLICT", message: str = "Resource conflict.") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_409_CONFLICT)


class UnauthorizedError(AppError):
    def __init__(
        self, code: str = "UNAUTHORIZED", message: str = "Authentication required."
    ) -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_401_UNAUTHORIZED)


class ForbiddenError(AppError):
    def __init__(self, code: str = "FORBIDDEN", message: str = "Permission denied.") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_403_FORBIDDEN)


class BadRequestError(AppError):
    def __init__(self, code: str = "BAD_REQUEST", message: str = "Invalid request.") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_400_BAD_REQUEST)


class UnprocessableEntityError(AppError):
    def __init__(
        self,
        code: str = "UNPROCESSABLE_ENTITY",
        message: str = "Business rule validation failed.",
        details: Any | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            details=details,
        )


class TooManyRequestsError(AppError):
    def __init__(
        self,
        code: str = "RATE_LIMITED",
        message: str = "Too many requests. Please try again later.",
    ) -> None:
        super().__init__(
            code=code, message=message, status_code=status.HTTP_429_TOO_MANY_REQUESTS
        )


class AccountLockedError(AppError):
    def __init__(
        self,
        code: str = "ACCOUNT_LOCKED",
        message: str = "Too many failed login attempts. Please try again later.",
    ) -> None:
        super().__init__(
            code=code, message=message, status_code=status.HTTP_423_LOCKED
        )


class PayloadTooLargeError(AppError):
    def __init__(
        self,
        code: str = "FILE_TOO_LARGE",
        message: str = "Uploaded file exceeds maximum allowed size.",
    ) -> None:
        super().__init__(code=code, message=message, status_code=413)


class UnsupportedMediaTypeError(AppError):
    def __init__(
        self,
        code: str = "UNSUPPORTED_MEDIA_TYPE",
        message: str = "Unsupported or invalid file format.",
    ) -> None:
        super().__init__(code=code, message=message, status_code=415)


class ServiceUnavailableError(AppError):
    def __init__(
        self, code: str = "SERVICE_UNAVAILABLE", message: str = "Service unavailable."
    ) -> None:
        super().__init__(
            code=code, message=message, status_code=status.HTTP_503_SERVICE_UNAVAILABLE
        )


def error_envelope(
    code: str,
    message: str,
    request_id: str | None = None,
    details: Any | None = None,
) -> dict[str, Any]:
    """Build the standardized LOCDOCT error payload."""
    rid = request_id or get_current_request_id()
    body: dict[str, Any] = {
        "error": {
            "code": code,
            "message": message,
            "request_id": rid,
        }
    }
    if details is not None:
        body["error"]["details"] = details
    return body


def _resolve_request_id(request: Request) -> str:
    return getattr(request.state, "request_id", None) or get_current_request_id()


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global exception handlers to the FastAPI application."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        rid = _resolve_request_id(request)
        return JSONResponse(
            status_code=exc.status_code,
            content=error_envelope(exc.code, exc.message, rid, exc.details),
            headers={"X-Request-ID": rid},
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        rid = _resolve_request_id(request)
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content=error_envelope(
                "VALIDATION_ERROR",
                "Request validation failed.",
                rid,
                details=jsonable_encoder(exc.errors(), custom_encoder={Exception: str}),
            ),
            headers={"X-Request-ID": rid},
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        rid = _resolve_request_id(request)
        code_map = {
            400: "BAD_REQUEST",
            401: "UNAUTHORIZED",
            403: "FORBIDDEN",
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
            409: "CONFLICT",
            429: "RATE_LIMITED",
            503: "SERVICE_UNAVAILABLE",
        }
        code = code_map.get(exc.status_code, f"HTTP_{exc.status_code}")
        message = str(exc.detail) if exc.detail else "HTTP error."
        return JSONResponse(
            status_code=exc.status_code,
            content=error_envelope(code, message, rid),
            headers={"X-Request-ID": rid},
        )

    @app.exception_handler(Exception)
    async def handle_unhandled_exception(request: Request, exc: Exception) -> JSONResponse:
        rid = _resolve_request_id(request)
        logger.exception("Unhandled exception while processing request", exc_info=exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=error_envelope(
                "INTERNAL_SERVER_ERROR",
                "An unexpected error occurred.",
                rid,
            ),
            headers={"X-Request-ID": rid},
        )
