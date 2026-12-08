"""Cloudflare Turnstile bot protection tests."""

import httpx
import respx
from httpx import Response

from app.core.config import get_settings
from tests.conftest import PASSWORD

REGISTER_BODY = {
    "email": "botcheck@example.com",
    "password": PASSWORD,
    "name": "Priya",
    "accept_terms": True,
    "consent_recording": True,
}

VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


async def test_turnstile_skipped_when_secret_unset(api):
    r = await api.post("/auth/register", json=REGISTER_BODY)
    assert r.status_code == 201


async def test_turnstile_valid_token_allows_register_and_forgot_password(api, monkeypatch):
    monkeypatch.setenv("TURNSTILE_SECRET_KEY", "test-turnstile-secret")
    get_settings.cache_clear()

    try:
        with respx.mock(assert_all_mocked=True) as router:
            route = router.post(VERIFY_URL).mock(return_value=Response(200, json={"success": True}))
            r = await api.post("/auth/register", json={**REGISTER_BODY, "captcha_token": "valid-tok"})
            assert r.status_code == 201
            assert route.call_count == 1

            r2 = await api.post(
                "/auth/forgot-password",
                json={"email": REGISTER_BODY["email"], "captcha_token": "valid-tok"},
            )
            assert r2.status_code == 202
            assert route.call_count == 2
    finally:
        get_settings.cache_clear()


async def test_turnstile_invalid_or_missing_token_returns_400(api, monkeypatch):
    monkeypatch.setenv("TURNSTILE_SECRET_KEY", "test-turnstile-secret")
    get_settings.cache_clear()

    try:
        r_missing = await api.post("/auth/register", json=REGISTER_BODY)
        assert r_missing.status_code == 400
        assert r_missing.json()["error"]["code"] == "captcha_failed"

        with respx.mock(assert_all_mocked=True) as router:
            router.post(VERIFY_URL).mock(return_value=Response(200, json={"success": False}))
            r_bad = await api.post("/auth/register", json={**REGISTER_BODY, "captcha_token": "bad-tok"})
            assert r_bad.status_code == 400
            assert r_bad.json()["error"]["code"] == "captcha_failed"

            r_fp = await api.post(
                "/auth/forgot-password",
                json={"email": "a@example.com", "captcha_token": "bad-tok"},
            )
            assert r_fp.status_code == 400
            assert r_fp.json()["error"]["code"] == "captcha_failed"
    finally:
        get_settings.cache_clear()


async def test_turnstile_timeout_returns_503(api, monkeypatch):
    monkeypatch.setenv("TURNSTILE_SECRET_KEY", "test-turnstile-secret")
    get_settings.cache_clear()

    try:
        with respx.mock(assert_all_mocked=True) as router:
            router.post(VERIFY_URL).mock(side_effect=httpx.ReadTimeout("timeout"))
            r = await api.post("/auth/register", json={**REGISTER_BODY, "captcha_token": "any-tok"})
            assert r.status_code == 503
            assert r.json()["error"]["code"] == "captcha_unavailable"
    finally:
        get_settings.cache_clear()
