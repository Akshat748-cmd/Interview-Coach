"""Redis fixed-window rate limiter with fail-open resilience (ADR-008)."""

from __future__ import annotations

import json
import logging
import time
from functools import lru_cache

from fastapi import Depends, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.api.deps import current_user
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.models import User

log = logging.getLogger(__name__)


@lru_cache
def _client_for_url(redis_url: str) -> Redis:
    return Redis.from_url(
        redis_url,
        decode_responses=True,
        socket_connect_timeout=0.5,
        socket_timeout=0.5,
    )


def get_redis() -> Redis:
    return _client_for_url(get_settings().redis_url)


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        first = fwd.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


async def _json_email(request: Request) -> str | None:
    try:
        raw = await request.body()
        if not raw:
            return None
        data = json.loads(raw)
        email = data.get("email") if isinstance(data, dict) else None
        return str(email).strip().lower() if email else None
    except Exception:
        return None


async def enforce_rate_limit(
    bucket: str,
    identifier: str,
    *,
    limit: int,
    window_seconds: int,
) -> None:
    now = int(time.time())
    window_id = now // window_seconds
    key = f"rl:{bucket}:{identifier}:{window_id}"
    try:
        client = get_redis()
        pipe = client.pipeline()
        pipe.incr(key)
        pipe.expire(key, window_seconds, nx=True)
        count, _ = await pipe.execute()
    except (RedisError, OSError, TimeoutError) as exc:
        log.warning("Rate limiter unavailable for bucket=%s (%s); failing open", bucket, type(exc).__name__)
        return

    if int(count) > limit:
        retry_after = max(1, window_seconds - (now % window_seconds))
        raise AppError(
            429,
            "rate_limited",
            "Too many requests. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )


async def limit_login(request: Request) -> None:
    await enforce_rate_limit("login_ip", _client_ip(request), limit=5, window_seconds=60)
    email = await _json_email(request)
    if email:
        await enforce_rate_limit("login_email", email, limit=10, window_seconds=60)


async def limit_register(request: Request) -> None:
    await enforce_rate_limit("register_ip", _client_ip(request), limit=5, window_seconds=3600)


async def limit_forgot_password(request: Request) -> None:
    email = await _json_email(request)
    ident = email or _client_ip(request)
    await enforce_rate_limit("forgot_pw", ident, limit=3, window_seconds=3600)


async def limit_session_create(user: User = Depends(current_user)) -> None:
    await enforce_rate_limit("session_create", user.id, limit=10, window_seconds=3600)


async def limit_answer_submit(user: User = Depends(current_user)) -> None:
    await enforce_rate_limit("answer_submit", user.id, limit=30, window_seconds=3600)
