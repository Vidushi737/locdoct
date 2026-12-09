"""HTTP router for authentication and session lifecycle."""

import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.deps import get_current_user, get_db, get_redis, get_settings_dep
from app.core.errors import UnauthorizedError
from app.core.rate_limit import (
    FORGOT_PASSWORD_RATE_LIMIT,
    LOGIN_RATE_LIMIT,
    REGISTER_RATE_LIMIT,
    RESEND_VERIFY_RATE_LIMIT,
    enforce_rate_limit,
    get_client_ip,
)
from app.core.security import UserRole, decode_access_token
from app.modules.auth.models import User
from app.modules.auth.schemas import (
    AuthResponse,
    DoctorRegisterRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    NeonExchangeRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
    VerifyEmailRequest,
)
from app.modules.auth.service import (
    AuthResult,
    AuthTokenDispatcher,
    LoggingTokenDispatcher,
    authenticate_user,
    exchange_neon_auth_session,
    logout_all_sessions,
    logout_current_session,
    register_user,
    request_password_reset,
    resend_verification_email,
    reset_password_with_token,
    rotate_refresh_session,
    verify_email_with_token,
)

router = APIRouter(prefix="/auth", tags=["auth"])
_optional_bearer = HTTPBearer(auto_error=False)


def _get_dispatcher(request: Request) -> AuthTokenDispatcher:
    dispatcher = getattr(request.app.state, "auth_token_dispatcher", None)
    return dispatcher if dispatcher is not None else LoggingTokenDispatcher()


def _set_refresh_cookie(response: Response, refresh_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path=f"{settings.api_v1_prefix}/auth",
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_v1_prefix}/auth",
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


def _require_csrf_header(request: Request) -> None:
    # Cookie-based endpoints require X-Requested-With to block cross-site form submits.
    if request.headers.get("X-Requested-With", "").lower() != "xmlhttprequest":
        raise UnauthorizedError(
            code="CSRF_HEADER_REQUIRED",
            message="Missing required X-Requested-With header.",
        )


def _to_auth_response(result: AuthResult) -> AuthResponse:
    return AuthResponse(
        access_token=result.access_token,
        expires_in=result.expires_in,
        user=UserOut.model_validate(result.user),
    )


@router.post("/register/patient", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_patient(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    client_ip = get_client_ip(request)
    await enforce_rate_limit(redis_client, REGISTER_RATE_LIMIT, client_ip)
    result = await register_user(
        db,
        payload=payload,
        role=UserRole.PATIENT,
        settings=settings,
        dispatcher=_get_dispatcher(request),
        ip_address=client_ip,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, result.refresh_token, settings)
    return _to_auth_response(result)


@router.post("/register/doctor", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_doctor(
    payload: DoctorRegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    client_ip = get_client_ip(request)
    await enforce_rate_limit(redis_client, REGISTER_RATE_LIMIT, client_ip)
    result = await register_user(
        db,
        payload=payload,
        role=UserRole.DOCTOR,
        settings=settings,
        dispatcher=_get_dispatcher(request),
        ip_address=client_ip,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, result.refresh_token, settings)
    return _to_auth_response(result)


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    client_ip = get_client_ip(request)
    await enforce_rate_limit(redis_client, LOGIN_RATE_LIMIT, client_ip)
    result = await authenticate_user(
        db,
        payload=payload,
        settings=settings,
        redis_client=redis_client,
        ip_address=client_ip,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, result.refresh_token, settings)
    return _to_auth_response(result)


@router.post("/neon/exchange", response_model=AuthResponse)
async def neon_exchange(
    payload: NeonExchangeRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    client_ip = get_client_ip(request)
    await enforce_rate_limit(redis_client, LOGIN_RATE_LIMIT, client_ip)
    result = await exchange_neon_auth_session(
        db,
        payload=payload,
        settings=settings,
        ip_address=client_ip,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, result.refresh_token, settings)
    return _to_auth_response(result)


@router.post("/refresh", response_model=AuthResponse)
async def refresh_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    _require_csrf_header(request)
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    try:
        result = await rotate_refresh_session(
            db,
            raw_refresh_token=raw_refresh,
            settings=settings,
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
        )
    except UnauthorizedError:
        _clear_refresh_cookie(response, settings)
        raise
    _set_refresh_cookie(response, result.refresh_token, settings)
    return _to_auth_response(result)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> Response:
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    if raw_refresh:
        _require_csrf_header(request)

    session_id: uuid.UUID | None = None
    actor_user_id: uuid.UUID | None = None
    if credentials is not None and credentials.scheme.lower() == "bearer":
        try:
            claims = decode_access_token(credentials.credentials, settings)
            session_id = claims.session_id
            actor_user_id = claims.user_id
        except UnauthorizedError:
            pass

    await logout_current_session(
        db,
        raw_refresh_token=raw_refresh,
        session_id_from_jwt=session_id,
        actor_user_id=actor_user_id,
        ip_address=get_client_ip(request),
    )
    _clear_refresh_cookie(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
async def logout_all(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> Response:
    await logout_all_sessions(
        db,
        user=current_user,
        ip_address=get_client_ip(request),
    )
    _clear_refresh_cookie(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> MessageResponse:
    client_ip = get_client_ip(request)
    await enforce_rate_limit(redis_client, FORGOT_PASSWORD_RATE_LIMIT, client_ip)
    await request_password_reset(
        db,
        email=payload.email,
        settings=settings,
        dispatcher=_get_dispatcher(request),
        ip_address=client_ip,
    )
    return MessageResponse(
        message="If an account matches that email, password reset instructions have been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    await reset_password_with_token(
        db,
        token=payload.token,
        new_password=payload.new_password,
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Your password has been reset successfully.")


@router.post("/verify-email", response_model=MessageResponse)
async def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    await verify_email_with_token(
        db,
        token=payload.token,
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Email verified successfully.")


@router.post(
    "/verify-email/resend",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def resend_verification(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    redis_client: Redis | None = Depends(get_redis),
    settings: Settings = Depends(get_settings_dep),
) -> MessageResponse:
    await enforce_rate_limit(
        redis_client,
        RESEND_VERIFY_RATE_LIMIT,
        f"{current_user.id}:{get_client_ip(request)}",
    )
    await resend_verification_email(
        db,
        user=current_user,
        settings=settings,
        dispatcher=_get_dispatcher(request),
    )
    return MessageResponse(message="Verification instructions have been dispatched.")


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)
