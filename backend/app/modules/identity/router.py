from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.email import dispatch_email_background
from app.core.email_templates import password_changed_email, registration_welcome_email
from app.db.session import get_db_session
from app.modules.identity.auth_config import (
    REFRESH_COOKIE_MAX_AGE_SECONDS,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    AuthenticationSettings,
    normalize_request_origin,
)
from app.modules.identity.dependencies import (
    get_authentication_settings,
    get_current_user,
)
from app.modules.identity.exceptions import InvalidCredentialsError, OriginNotAllowedError
from app.modules.identity.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    CurrentUserResponse,
    LoginRequest,
    LoginResponse,
    ProfileUpdateRequest,
    RegisteredUserResponse,
    RegistrationRequest,
)
from app.modules.identity.service import (
    IssuedSession,
    change_user_password,
    login_user,
    logout_session,
    refresh_session,
    register_user,
    update_user_profile,
)

router = APIRouter(prefix="/api/v1/auth", tags=["authentication"])


@router.post(
    "/register",
    response_model=RegisteredUserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    request: RegistrationRequest,
    background_tasks: BackgroundTasks,
    session: Annotated[Session, Depends(get_db_session)],
) -> RegisteredUserResponse:
    created = register_user(request, session)
    dispatch_email_background(
        background_tasks,
        recipient=created.email,
        email=registration_welcome_email(full_name=created.full_name),
    )
    return created


@router.post("/login", response_model=LoginResponse)
def login(
    request_body: LoginRequest,
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_db_session)],
    settings: Annotated[AuthenticationSettings, Depends(get_authentication_settings)],
) -> LoginResponse:
    _validate_cookie_origin(request, settings)

    issued = login_user(request_body, session, settings.access_tokens)
    _set_refresh_cookie(response, issued, settings)
    return LoginResponse(access_token=issued.access_token)


@router.post("/refresh", response_model=LoginResponse)
def refresh(
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_db_session)],
    settings: Annotated[AuthenticationSettings, Depends(get_authentication_settings)],
) -> LoginResponse:
    _validate_cookie_origin(request, settings)
    encoded_refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if encoded_refresh_token is None:
        raise InvalidCredentialsError()
    issued = refresh_session(encoded_refresh_token, session, settings.access_tokens)
    _set_refresh_cookie(response, issued, settings)
    return LoginResponse(access_token=issued.access_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    session: Annotated[Session, Depends(get_db_session)],
    settings: Annotated[AuthenticationSettings, Depends(get_authentication_settings)],
) -> Response:
    _validate_cookie_origin(request, settings)
    logout_session(request.cookies.get(REFRESH_COOKIE_NAME), session)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )
    return response


def _validate_cookie_origin(request: Request, settings: AuthenticationSettings) -> None:
    try:
        normalized_origin = normalize_request_origin(request.headers.get("origin", ""))
    except ValueError as exc:
        raise OriginNotAllowedError() from exc
    if normalized_origin not in settings.allowed_origins:
        raise OriginNotAllowedError()


def _set_refresh_cookie(
    response: Response,
    issued: IssuedSession,
    settings: AuthenticationSettings,
) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=issued.refresh_token.reveal(),
        max_age=REFRESH_COOKIE_MAX_AGE_SECONDS,
        path=REFRESH_COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )


@router.get("/me", response_model=CurrentUserResponse)
def me(
    current_user: Annotated[CurrentUserResponse, Depends(get_current_user)],
) -> CurrentUserResponse:
    return current_user


@router.patch("/me", response_model=CurrentUserResponse)
def update_me(
    request_body: ProfileUpdateRequest,
    current_user: Annotated[CurrentUserResponse, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db_session)],
) -> CurrentUserResponse:
    return update_user_profile(current_user.id, request_body, session)


@router.post("/change-password", response_model=ChangePasswordResponse)
def change_password(
    request_body: ChangePasswordRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    current_user: Annotated[CurrentUserResponse, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db_session)],
    settings: Annotated[AuthenticationSettings, Depends(get_authentication_settings)],
) -> ChangePasswordResponse:
    _validate_cookie_origin(request, settings)
    issued = change_user_password(
        current_user.id,
        request_body,
        session,
        settings.access_tokens,
    )
    _set_refresh_cookie(response, issued, settings)
    dispatch_email_background(
        background_tasks,
        recipient=current_user.email,
        email=password_changed_email(full_name=current_user.full_name),
    )
    return ChangePasswordResponse(access_token=issued.access_token)
