"""SRS FR-01: registration, email verification, login with lockout, refresh rotation, logout,
password reset."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import (
    TokenError,
    create_access_token,
    create_email_token,
    decode_token,
    hash_password,
    hash_refresh_token,
    new_refresh_token,
    password_fingerprint,
    verify_password,
)
from app.db.base import get_db
from app.db.models import AuditLog, Consent, Profile, RefreshToken, User, as_utc
from app.schemas.auth import (
    EmailIn,
    LoginIn,
    ProfileOut,
    RegisterIn,
    ResetPasswordIn,
    TokenIn,
    TokenOut,
    UserOut,
)
from app.services.email import EmailService, get_email, reset_email, verification_email

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE = "refresh_token"


def user_out(u: User) -> UserOut:
    p = u.profile
    return UserOut(
        id=u.id,
        email=u.email,
        role=u.role,
        status=u.status,
        email_verified=u.email_verified_at is not None,
        profile=ProfileOut(
            name=p.name if p else None,
            experience_years=p.experience_years if p else None,
            current_role=p.current_role if p else None,
        ),
        created_at=u.created_at,
    )


def _cookie_path(settings: Settings) -> str:
    return f"{settings.api_prefix}/auth"


async def _issue_tokens(s: AsyncSession, user: User, response: Response, settings: Settings) -> TokenOut:
    raw, digest = new_refresh_token()
    s.add(
        RefreshToken(
            user_id=user.id,
            token_hash=digest,
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
        )
    )
    await s.commit()
    response.set_cookie(
        COOKIE,
        raw,
        max_age=settings.refresh_token_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path=_cookie_path(settings),
    )
    return TokenOut(
        access_token=create_access_token(user.id, user.role),
        expires_in=settings.access_token_minutes * 60,
        user=user_out(user),
    )


async def _by_email(s: AsyncSession, email: str) -> User | None:
    stmt = select(User).where(func.lower(User.email) == email.lower(), User.deleted_at.is_(None))
    return (await s.execute(stmt)).scalar_one_or_none()


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterIn,
    request: Request,
    s: AsyncSession = Depends(get_db),
    mailer: EmailService = Depends(get_email),
    settings: Settings = Depends(get_settings),
) -> UserOut:
    email = body.email.lower()
    if await _by_email(s, email):
        raise AppError(409, "email_taken", "An account with this email already exists")

    user = User(email=email, password_hash=hash_password(body.password))
    if not settings.require_email_verification:
        user.email_verified_at = datetime.now(UTC)
    user.profile = Profile(name=body.name)
    s.add(user)
    try:
        await s.flush()
    except IntegrityError as e:  # race with a parallel sign-up
        await s.rollback()
        raise AppError(409, "email_taken", "An account with this email already exists") from e

    for kind, granted in (
        ("terms", body.accept_terms),
        ("recording", body.consent_recording),
        ("marketing", body.consent_marketing),
    ):
        s.add(Consent(user_id=user.id, type=kind, granted=granted))
    s.add(
        AuditLog(
            actor_id=user.id,
            action="register",
            entity="user",
            entity_id=user.id,
            ip=request.client.host if request.client else None,
        )
    )
    await s.commit()

    if settings.require_email_verification:
        await mailer.send(verification_email(email, create_email_token(user.id, "verify_email")))
    return user_out(user)


@router.post("/verify-email")
async def verify_email(body: TokenIn, s: AsyncSession = Depends(get_db)) -> dict:
    try:
        payload = decode_token(body.token, "verify_email")
    except TokenError as e:
        raise AppError(400, "invalid_token", "This link is invalid or has expired") from e
    user = await s.get(User, payload["sub"])
    if user is None:
        raise AppError(400, "invalid_token", "This link is invalid or has expired")
    if user.email_verified_at is None:
        user.email_verified_at = datetime.now(UTC)
        await s.commit()
    return {"status": "verified"}


@router.post("/resend-verification", status_code=status.HTTP_202_ACCEPTED)
async def resend_verification(
    body: EmailIn, s: AsyncSession = Depends(get_db), mailer: EmailService = Depends(get_email)
) -> dict:
    user = await _by_email(s, body.email)
    if user and user.email_verified_at is None:
        await mailer.send(verification_email(user.email, create_email_token(user.id, "verify_email")))
    return {"status": "sent_if_account_exists"}


@router.post("/login", response_model=TokenOut)
async def login(
    body: LoginIn,
    response: Response,
    request: Request,
    s: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenOut:
    user = await _by_email(s, body.email)
    now = datetime.now(UTC)
    bad = AppError(401, "invalid_credentials", "Email or password is incorrect")

    if user is None:
        verify_password(body.password, None)  # same work as a real check
        raise bad

    if user.locked_until and as_utc(user.locked_until) > now:
        raise AppError(
            423,
            "account_locked",
            "Too many failed attempts. Try again in a few minutes.",
            {"locked_until": as_utc(user.locked_until).isoformat()},
        )

    if not verify_password(body.password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= settings.max_failed_logins:
            user.locked_until = now + timedelta(minutes=settings.lockout_minutes)
            user.failed_logins = 0
            s.add(
                AuditLog(
                    actor_id=user.id,
                    action="account_locked",
                    entity="user",
                    entity_id=user.id,
                    ip=request.client.host if request.client else None,
                )
            )
        await s.commit()
        raise bad

    if user.status != "active":
        raise AppError(403, "account_blocked", "This account is blocked. Contact support.")
    if settings.require_email_verification and user.email_verified_at is None:
        raise AppError(403, "email_not_verified", "Please verify your email before logging in")

    user.failed_logins = 0
    user.locked_until = None
    user.last_login_at = now
    return await _issue_tokens(s, user, response, settings)


@router.post("/refresh", response_model=TokenOut)
async def refresh(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    s: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenOut:
    expired = AppError(401, "invalid_refresh", "Session expired. Please log in again.")
    if not refresh_token:
        raise expired
    row = (
        await s.execute(
            select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(refresh_token))
        )
    ).scalar_one_or_none()
    if row is None:
        raise expired

    now = datetime.now(UTC)
    if row.revoked_at is not None:
        # A rotated token was replayed: treat as theft and end every session of this user.
        await s.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == row.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        s.add(
            AuditLog(
                actor_id=row.user_id, action="refresh_reuse_detected", entity="user", entity_id=row.user_id
            )
        )
        await s.commit()
        raise expired
    if as_utc(row.expires_at) <= now:
        raise expired

    user = await s.get(User, row.user_id)
    if user is None or user.status != "active" or user.deleted_at is not None:
        raise expired
    row.revoked_at = now
    return await _issue_tokens(s, user, response, settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    s: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    if refresh_token:
        await s.execute(
            update(RefreshToken)
            .where(
                RefreshToken.token_hash == hash_refresh_token(refresh_token),
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        await s.commit()
    response.delete_cookie(COOKIE, path=_cookie_path(settings))
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    body: EmailIn, s: AsyncSession = Depends(get_db), mailer: EmailService = Depends(get_email)
) -> dict:
    user = await _by_email(s, body.email)
    if user and user.status == "active":
        token = create_email_token(user.id, "reset_password", user.password_hash)
        await mailer.send(reset_email(user.email, token))
    return {"status": "sent_if_account_exists"}


@router.post("/reset-password")
async def reset_password(body: ResetPasswordIn, s: AsyncSession = Depends(get_db)) -> dict:
    invalid = AppError(400, "invalid_token", "This link is invalid or has expired")
    try:
        payload = decode_token(body.token, "reset_password")
    except TokenError as e:
        raise invalid from e
    user = await s.get(User, payload["sub"])
    if user is None or payload.get("pwf") != password_fingerprint(user.password_hash):
        raise invalid
    user.password_hash = hash_password(body.password)
    user.failed_logins = 0
    user.locked_until = None
    # log out everywhere
    await s.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    s.add(AuditLog(actor_id=user.id, action="password_reset", entity="user", entity_id=user.id))
    await s.commit()
    return {"status": "password_updated"}
