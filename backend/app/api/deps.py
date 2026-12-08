from collections.abc import Callable

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import TokenError, decode_token
from app.db.base import get_db
from app.db.models import Consent, Role, User

_bearer = HTTPBearer(auto_error=False)


async def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    s: AsyncSession = Depends(get_db),
) -> User:
    if creds is None:
        raise AppError(401, "not_authenticated", "Login required", None)
    try:
        payload = decode_token(creds.credentials, "access")
    except TokenError as e:
        raise AppError(401, "invalid_token", "Session expired. Please log in again.") from e
    user = await s.get(User, payload["sub"])
    if user is None or user.deleted_at is not None:
        raise AppError(401, "invalid_token", "Session expired. Please log in again.")
    if user.status != "active":
        raise AppError(403, "account_blocked", "This account is blocked. Contact support.")
    return user


async def require_terms_consent(
    user: User = Depends(current_user),
    s: AsyncSession = Depends(get_db),
) -> User:
    stmt = (
        select(Consent.id)
        .where(Consent.user_id == user.id, Consent.type == "terms", Consent.granted.is_(True))
        .limit(1)
    )
    if (await s.execute(stmt)).scalar_one_or_none() is None:
        raise AppError(
            403,
            "consent_required",
            "Please accept the Terms and Privacy Policy to continue.",
        )
    return user


def require_role(*roles: Role) -> Callable:
    allowed = {r.value for r in roles}

    async def _dep(user: User = Depends(current_user)) -> User:
        if user.role not in allowed:
            raise AppError(403, "forbidden", "You don't have access to this resource")
        return user

    return _dep
