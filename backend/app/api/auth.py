"""SRS FR-01: registration, email verification, login with lockout, refresh rotation, logout,
password reset, Turnstile bot protection, and OIDC SSO."""

import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

from authlib.integrations.base_client import OAuthError
from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import limit_forgot_password, limit_login, limit_register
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
from app.db.models import AuditLog, Consent, OAuthAccount, Profile, RefreshToken, User, as_utc
from app.schemas.auth import (
    EmailIn,
    ForgotPasswordIn,
    LoginIn,
    ProfileOut,
    RegisterIn,
    ResetPasswordIn,
    TokenIn,
    TokenOut,
    UserOut,
)
from app.services.email import EmailService, get_email, reset_email, verification_email
from app.services.oauth import callback_url, enabled_providers, get_oauth_client
from app.services.turnstile import verify_turnstile

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE = "refresh_token"


def user_out(u: User) -> UserOut:
    p = u.profile
    consents = getattr(u, "consents", []) or []
    terms_accepted = any(c.type == "terms" and c.granted for c in consents)
    return UserOut(
        id=u.id,
        email=u.email,
        role=u.role,
        status=u.status,
        email_verified=u.email_verified_at is not None,
        terms_accepted=terms_accepted,
        profile=ProfileOut(
            name=p.name if p else None,
            experience_years=p.experience_years if p else None,
            current_role=p.current_role if p else None,
        ),
        created_at=u.created_at,
    )


def _cookie_path(settings: Settings) -> str:
    return f"{settings.api_prefix}/auth"


def _client_ip(request: Request) -> str | None:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        first = fwd.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else None


async def _issue_tokens(
    s: AsyncSession,
    user: User,
    response: Response,
    settings: Settings,
    *,
    family_id: str | None = None,
    session_started_at: datetime | None = None,
) -> TokenOut:
    """Create a refresh token (new login, or the next one in an existing family) and set the cookie."""
    tok, _ = await _new_refresh_token(s, user, response, settings, family_id, session_started_at)
    await s.commit()
    return tok


async def _new_refresh_token(
    s: AsyncSession,
    user: User,
    response: Response,
    settings: Settings,
    family_id: str | None,
    session_started_at: datetime | None,
) -> tuple[TokenOut, RefreshToken]:
    now = datetime.now(UTC)
    started = as_utc(session_started_at) or now
    # Never outlive the absolute session lifetime (SESSION_MAX_DAYS from the original login).
    expires = min(
        now + timedelta(days=settings.refresh_token_days), started + timedelta(days=settings.session_max_days)
    )
    raw, digest = new_refresh_token()
    row = RefreshToken(user_id=user.id, token_hash=digest, session_started_at=started, expires_at=expires)
    if family_id:
        row.family_id = family_id
    s.add(row)
    await s.flush()
    response.set_cookie(
        COOKIE,
        raw,
        max_age=max(0, int((expires - now).total_seconds())),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path=_cookie_path(settings),
    )
    tok = TokenOut(
        access_token=create_access_token(user.id, user.role),
        expires_in=settings.access_token_minutes * 60,
        user=user_out(user),
    )
    return tok, row


def require_trusted_origin(request: Request, settings: Settings = Depends(get_settings)) -> None:
    """CSRF defence for cookie-authenticated endpoints (SameSite=Lax is the first layer)."""
    origin = request.headers.get("origin")
    if not origin:
        referer = request.headers.get("referer")
        if referer:
            parts = urlsplit(referer)
            origin = f"{parts.scheme}://{parts.netloc}" if parts.scheme and parts.netloc else "invalid"
    if origin is None:
        if settings.environment in {"local", "test"}:
            return  # curl, tests, server-to-server in development
        raise AppError(403, "bad_origin", "Request origin is not allowed")
    if origin.rstrip("/") not in settings.allowed_origins:
        raise AppError(403, "bad_origin", "Request origin is not allowed")


async def _by_email(s: AsyncSession, email: str) -> User | None:
    stmt = select(User).where(func.lower(User.email) == email.lower(), User.deleted_at.is_(None))
    return (await s.execute(stmt)).scalar_one_or_none()


@router.get("/providers")
async def oauth_providers(settings: Settings = Depends(get_settings)) -> dict[str, bool]:
    return enabled_providers(settings)


@router.get("/{provider}/start")
async def oauth_start(
    provider: str,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    client = get_oauth_client(provider, settings)
    if client is None:
        raise AppError(404, "feature_disabled", f"{provider.title()} sign-in is not enabled.")
    return await client.authorize_redirect(request, callback_url(provider, settings))


@router.get("/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    s: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    client = get_oauth_client(provider, settings)
    if client is None:
        raise AppError(404, "feature_disabled", f"{provider.title()} sign-in is not enabled.")

    try:
        token = await client.authorize_access_token(request)
    except OAuthError as exc:
        raise AppError(400, "oauth_failed", "Single sign-on verification failed.") from exc
    except Exception as exc:
        raise AppError(400, "oauth_failed", "Single sign-on verification failed.") from exc

    userinfo = token.get("userinfo")
    if not token.get("id_token") or not isinstance(userinfo, dict) or not userinfo.get("sub"):
        raise AppError(400, "oauth_failed", "Missing verified identity claims from provider.")

    sub = str(userinfo["sub"])
    email = str(userinfo.get("email") or "").strip().lower() or None
    email_verified = bool(userinfo.get("email_verified"))
    name = str(userinfo.get("name") or "").strip() or None
    ip = _client_ip(request)
    frontend = settings.frontend_url.rstrip("/")

    existing_link = (
        await s.execute(
            select(OAuthAccount).where(
                OAuthAccount.provider == provider,
                OAuthAccount.provider_user_id == sub,
            )
        )
    ).scalar_one_or_none()

    target_path = "/auth/callback"
    now = datetime.now(UTC)

    if existing_link is not None:
        user = await s.get(User, existing_link.user_id)
        if user is None or user.deleted_at is not None or user.status != "active":
            return RedirectResponse(f"{frontend}/login?error=account_blocked", status_code=302)
        user.last_login_at = now
        s.add(
            AuditLog(
                actor_id=user.id,
                action="sso_login",
                entity="user",
                entity_id=user.id,
                after={"provider": provider},
                ip=ip,
            )
        )
        if not any(c.type == "terms" and c.granted for c in (user.consents or [])):
            target_path = "/welcome/consent"
    else:
        if not email or not email_verified:
            return RedirectResponse(f"{frontend}/login?error=email_unverified_at_provider", status_code=302)

        user = await _by_email(s, email)
        if user is not None:
            if user.status != "active":
                return RedirectResponse(f"{frontend}/login?error=account_blocked", status_code=302)
            s.add(
                OAuthAccount(
                    user_id=user.id,
                    provider=provider,
                    provider_user_id=sub,
                    email=email,
                )
            )
            if user.email_verified_at is None:
                user.email_verified_at = now
            user.last_login_at = now
            s.add(
                AuditLog(
                    actor_id=user.id,
                    action="sso_account_linked",
                    entity="user",
                    entity_id=user.id,
                    after={"provider": provider},
                    ip=ip,
                )
            )
            if not any(c.type == "terms" and c.granted for c in (user.consents or [])):
                target_path = "/welcome/consent"
        else:
            user = User(
                email=email,
                password_hash=hash_password(secrets.token_urlsafe(32)),
                email_verified_at=now,
                last_login_at=now,
                consents=[],
            )
            user.profile = Profile(name=name)
            s.add(user)
            await s.flush()
            s.add(
                OAuthAccount(
                    user_id=user.id,
                    provider=provider,
                    provider_user_id=sub,
                    email=email,
                )
            )
            s.add(
                AuditLog(
                    actor_id=user.id,
                    action="sso_signup",
                    entity="user",
                    entity_id=user.id,
                    after={"provider": provider},
                    ip=ip,
                )
            )
            target_path = "/welcome/consent"

    redirect = RedirectResponse(f"{frontend}{target_path}", status_code=302)
    await _issue_tokens(s, user, redirect, settings)
    return redirect


@router.post(
    "/register",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_register)],
)
async def register(
    body: RegisterIn,
    request: Request,
    s: AsyncSession = Depends(get_db),
    mailer: EmailService = Depends(get_email),
    settings: Settings = Depends(get_settings),
) -> UserOut:
    await verify_turnstile(body.captcha_token, _client_ip(request), secret=settings.turnstile_secret_key)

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
            ip=_client_ip(request),
        )
    )
    await s.commit()
    await s.refresh(user, attribute_names=["consents"])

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


@router.post("/login", response_model=TokenOut, dependencies=[Depends(limit_login)])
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
                    ip=_client_ip(request),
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


@router.post("/refresh", response_model=TokenOut, dependencies=[Depends(require_trusted_origin)])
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

    # Absolute lifetime: a session ends SESSION_MAX_DAYS after the original login, however active.
    if now - as_utc(row.session_started_at) > timedelta(days=settings.session_max_days):
        await _revoke_family(s, row.family_id, "session_expired", now)
        await s.commit()
        raise AppError(401, "session_expired", "Your session has ended. Please log in again.")

    if row.revoked_at is not None:
        in_grace = (
            row.revoke_reason == "rotated"
            and row.rotated_at is not None
            and now - as_utc(row.rotated_at) <= timedelta(seconds=settings.refresh_reuse_grace_seconds)
        )
        if in_grace:
            # Another tab refreshed with this token a moment ago. If the family is still alive
            # (not logged out / reset), hand out the next token instead of treating it as theft.
            current = (
                (
                    await s.execute(
                        select(RefreshToken).where(
                            RefreshToken.family_id == row.family_id, RefreshToken.revoked_at.is_(None)
                        )
                    )
                )
                .scalars()
                .all()
            )
            if not current:
                raise expired
            user = await _active_user(s, row.user_id)
            if user is None:
                raise expired
            return await _rotate(s, current, user, response, settings, now)

        # Replay outside the grace window (or of a token ended by logout/reset): treat as theft
        # and end every session of this user.
        await s.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == row.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now, revoke_reason="reuse_detected")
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
    user = await _active_user(s, row.user_id)
    if user is None:
        raise expired
    return await _rotate(s, [row], user, response, settings, now)


async def _active_user(s: AsyncSession, user_id: str) -> User | None:
    user = await s.get(User, user_id)
    if user is None or user.status != "active" or user.deleted_at is not None:
        return None
    return user


async def _rotate(
    s: AsyncSession,
    rows: list[RefreshToken],
    user: User,
    response: Response,
    settings: Settings,
    now: datetime,
) -> TokenOut:
    first = rows[0]
    tok, new = await _new_refresh_token(
        s, user, response, settings, first.family_id, first.session_started_at
    )
    for r in rows:
        r.revoked_at = now
        r.revoke_reason = "rotated"
        r.rotated_at = now
        r.replaced_by_id = new.id
    await s.commit()
    return tok


async def _revoke_family(s: AsyncSession, family_id: str, reason: str, now: datetime) -> None:
    await s.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now, revoke_reason=reason)
    )


@router.post(
    "/logout", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_trusted_origin)]
)
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    s: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    if refresh_token:
        row = (
            await s.execute(
                select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(refresh_token))
            )
        ).scalar_one_or_none()
        if row is not None:
            # End this login on every tab: the whole family, so a just-rotated token can't revive it.
            await _revoke_family(s, row.family_id, "logout", datetime.now(UTC))
            await s.commit()
    response.delete_cookie(COOKIE, path=_cookie_path(settings))
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post(
    "/forgot-password",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(limit_forgot_password)],
)
async def forgot_password(
    body: ForgotPasswordIn,
    request: Request,
    s: AsyncSession = Depends(get_db),
    mailer: EmailService = Depends(get_email),
    settings: Settings = Depends(get_settings),
) -> dict:
    await verify_turnstile(body.captcha_token, _client_ip(request), secret=settings.turnstile_secret_key)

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
        .values(revoked_at=datetime.now(UTC), revoke_reason="password_reset")
    )
    s.add(AuditLog(actor_id=user.id, action="password_reset", entity="user", entity_id=user.id))
    await s.commit()
    return {"status": "password_updated"}
