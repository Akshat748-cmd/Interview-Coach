"""Passwords, JWTs and refresh tokens (SDD section 7)."""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings

_hasher = PasswordHasher()
# Used when the email is unknown so a login takes the same time either way.
_DUMMY_HASH = _hasher.hash("timing-equaliser-not-a-real-password-1")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


class TokenError(Exception):
    pass


def key_id(key: str) -> str:
    """Public, non-reversible id of a signing key (goes in the JWT "kid" header)."""
    return hashlib.sha256(key.encode()).hexdigest()[:12]


def _encode(claims: dict, expires: timedelta) -> str:
    s = get_settings()
    key = s.signing_keys[0]
    now = datetime.now(UTC)
    payload = {**claims, "iat": now, "exp": now + expires, "jti": uuid.uuid4().hex}
    return jwt.encode(payload, key, algorithm=s.jwt_algorithm, headers={"kid": key_id(key)})


def decode_token(token: str, expected_type: str) -> dict:
    s = get_settings()
    try:
        kid = jwt.get_unverified_header(token).get("kid")
    except jwt.PyJWTError as e:
        raise TokenError(str(e)) from e
    keys = s.signing_keys
    if kid is not None:
        keys = [k for k in keys if key_id(k) == kid]
        if not keys:
            raise TokenError("unknown signing key")
    last: Exception | None = None
    for key in keys:  # tokens without "kid" (issued before rotation support) try every key
        try:
            payload = jwt.decode(token, key, algorithms=[s.jwt_algorithm])
            break
        except jwt.InvalidSignatureError as e:
            last = e
        except jwt.PyJWTError as e:
            raise TokenError(str(e)) from e
    else:
        raise TokenError(str(last or "invalid token"))
    if payload.get("type") != expected_type:
        raise TokenError("wrong token type")
    return payload


def create_access_token(user_id: str, role: str) -> str:
    minutes = get_settings().access_token_minutes
    return _encode({"sub": user_id, "role": role, "type": "access"}, timedelta(minutes=minutes))


def create_email_token(user_id: str, purpose: str, password_hash: str | None = None) -> str:
    """Single-purpose signed token for email links (verify_email, reset_password).

    A reset token carries a fingerprint of the current password hash, so it stops
    working as soon as the password is changed (one-time use).
    """
    claims = {"sub": user_id, "type": purpose}
    if password_hash:
        claims["pwf"] = password_fingerprint(password_hash)
    return _encode(claims, timedelta(hours=get_settings().email_token_hours))


def password_fingerprint(password_hash: str) -> str:
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]


def new_refresh_token() -> tuple[str, str]:
    """Returns (raw token for the cookie, sha256 hash for the database)."""
    raw = secrets.token_urlsafe(48)
    return raw, hash_refresh_token(raw)


def hash_refresh_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()
