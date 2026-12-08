"""Cloudflare Turnstile server-side token verification."""

from __future__ import annotations

import logging

import httpx

from app.core.errors import AppError

log = logging.getLogger(__name__)

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


async def verify_turnstile(
    token: str | None,
    remote_ip: str | None,
    *,
    secret: str | None,
) -> None:
    """Verify a Cloudflare Turnstile token when TURNSTILE_SECRET_KEY is configured."""
    if not secret:
        return
    if not token or not token.strip():
        raise AppError(400, "captcha_failed", "Bot verification failed. Please try again.")

    payload = {"secret": secret, "response": token.strip()}
    if remote_ip:
        payload["remoteip"] = remote_ip

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.post(TURNSTILE_VERIFY_URL, data=payload)
    except (httpx.TimeoutException, httpx.RequestError) as exc:
        log.warning("Turnstile siteverify unreachable (%s)", type(exc).__name__)
        raise AppError(
            503,
            "captcha_unavailable",
            "Verification service is temporarily unavailable. Please try again.",
        ) from exc

    if res.status_code >= 500:
        raise AppError(
            503,
            "captcha_unavailable",
            "Verification service is temporarily unavailable. Please try again.",
        )

    try:
        data = res.json()
    except ValueError as exc:
        raise AppError(400, "captcha_failed", "Bot verification failed. Please try again.") from exc

    if not isinstance(data, dict) or not data.get("success"):
        raise AppError(400, "captcha_failed", "Bot verification failed. Please try again.")
