"""SRS FR-01 Registration & login. Test cases TC-01, TC-02, TC-03, TC-23, TC-24 (05 QA tab)."""

from datetime import UTC, datetime, timedelta

import jwt as pyjwt
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.security import create_access_token, decode_token, hash_refresh_token
from app.db import base as db
from app.db.models import AuditLog, Consent, RefreshToken, Role, User
from app.main import create_app
from tests.conftest import BASE_URL, PASSWORD, last_token, register_and_login

NEW = {
    "email": "priya@example.com",
    "password": PASSWORD,
    "name": "Priya",
    "accept_terms": True,
    "consent_recording": True,
}


# ---------- TC-01 registration + verification ----------


async def test_tc01_register_sends_verification_email(api):
    r = await api.post("/auth/register", json=NEW)
    assert r.status_code == 201
    body = r.json()
    assert body["email"] == "priya@example.com"
    assert body["email_verified"] is False
    assert "password" not in r.text
    assert last_token("verify_email", "priya@example.com")


async def test_tc01_consents_are_recorded(api):
    await api.post("/auth/register", json=NEW)
    async with db.sessionmaker()() as s:
        types = set((await s.execute(select(Consent.type))).scalars())
    assert {"terms", "recording"} <= types


async def test_tc01_login_blocked_until_email_verified(api):
    await api.post("/auth/register", json=NEW)
    r = await api.post("/auth/login", json={"email": NEW["email"], "password": PASSWORD})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "email_not_verified"


async def test_tc01_verify_then_login(api):
    await api.post("/auth/register", json=NEW)
    r = await api.post("/auth/verify-email", json={"token": last_token("verify_email", NEW["email"])})
    assert r.status_code == 200
    r = await api.post("/auth/login", json={"email": "PRIYA@example.com", "password": PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["role"] == "candidate"
    assert "refresh_token" in r.cookies


async def test_tc01_bad_verification_token(api):
    r = await api.post("/auth/verify-email", json={"token": "nope"})
    assert r.status_code == 400


async def test_tc01_weak_password_rejected(api):
    r = await api.post("/auth/register", json={**NEW, "password": "short"})
    assert r.status_code == 422
    r = await api.post("/auth/register", json={**NEW, "password": "longbutnodigits"})
    assert r.status_code == 422


async def test_tc01_terms_must_be_accepted(api):
    r = await api.post("/auth/register", json={**NEW, "accept_terms": False})
    assert r.status_code == 422


async def test_tc01_invalid_email(api):
    r = await api.post("/auth/register", json={**NEW, "email": "not-an-email"})
    assert r.status_code == 422


# ---------- TC-02 duplicate email ----------


async def test_tc02_duplicate_email_conflict(api):
    await api.post("/auth/register", json=NEW)
    r = await api.post("/auth/register", json={**NEW, "email": "Priya@Example.com"})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "email_taken"


# ---------- TC-03 lockout ----------


async def test_tc03_five_wrong_passwords_lock_account(app, api):
    c = await register_and_login(app, "lock@example.com")
    await c.aclose()
    for _ in range(5):
        r = await api.post("/auth/login", json={"email": "lock@example.com", "password": "Wrong1234"})
        assert r.status_code == 401
    r = await api.post("/auth/login", json={"email": "lock@example.com", "password": PASSWORD})
    assert r.status_code == 423
    assert r.json()["error"]["code"] == "account_locked"


async def test_tc03_lock_expires(app, api):
    c = await register_and_login(app, "lock2@example.com")
    await c.aclose()
    for _ in range(5):
        await api.post("/auth/login", json={"email": "lock2@example.com", "password": "Wrong1234"})
    async with db.sessionmaker()() as s:
        await s.execute(
            update(User)
            .where(User.email == "lock2@example.com")
            .values(locked_until=datetime.now(UTC) - timedelta(minutes=1))
        )
        await s.commit()
    r = await api.post("/auth/login", json={"email": "lock2@example.com", "password": PASSWORD})
    assert r.status_code == 200


async def test_unknown_email_and_wrong_password_look_the_same(app, api):
    c = await register_and_login(app, "same@example.com")
    await c.aclose()
    a = await api.post("/auth/login", json={"email": "nobody@example.com", "password": PASSWORD})
    b = await api.post("/auth/login", json={"email": "same@example.com", "password": "Wrong1234"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


# ---------- tokens ----------


async def test_me_requires_token(api):
    r = await api.get("/me")
    assert r.status_code == 401


async def test_garbage_token_rejected(api):
    r = await api.get("/me", headers={"Authorization": "Bearer abc.def.ghi"})
    assert r.status_code == 401


async def test_refresh_rotates_and_detects_reuse(app):
    c = await register_and_login(app, "rot@example.com")
    old = c.cookies.get("refresh_token")

    r = await c.post("/auth/refresh")
    assert r.status_code == 200
    assert r.json()["access_token"]
    new = c.cookies.get("refresh_token")
    assert new and new != old

    # Move past the 30s grace window, then replaying old revokes the whole family
    async with db.sessionmaker()() as s:
        await s.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == hash_refresh_token(old))
            .values(rotated_at=datetime.now(UTC) - timedelta(seconds=35))
        )
        await s.commit()

    c.cookies.clear()
    c.cookies.set("refresh_token", old)
    assert (await c.post("/auth/refresh")).status_code == 401
    c.cookies.clear()
    c.cookies.set("refresh_token", new)
    assert (await c.post("/auth/refresh")).status_code == 401
    await c.aclose()


async def test_concurrent_refresh_within_grace_window_succeeds(app):
    c = await register_and_login(app, "grace@example.com")
    old = c.cookies.get("refresh_token")

    r1 = await c.post("/auth/refresh")
    assert r1.status_code == 200
    tok1 = r1.cookies.get("refresh_token")
    assert tok1 and tok1 != old

    # Second concurrent request using the same `old` token within 30s grace window
    c.cookies.clear()
    c.cookies.set("refresh_token", old)
    r2 = await c.post("/auth/refresh")
    assert r2.status_code == 200
    assert r2.json()["access_token"]
    tok2 = r2.cookies.get("refresh_token")
    assert tok2

    # Exactly one active token remains in the family and it works
    async with db.sessionmaker()() as s:
        active = (
            (await s.execute(select(RefreshToken).where(RefreshToken.revoked_at.is_(None)))).scalars().all()
        )
        assert len(active) == 1

    c.cookies.clear()
    c.cookies.set("refresh_token", tok2)
    r3 = await c.post("/auth/refresh")
    assert r3.status_code == 200
    await c.aclose()


async def test_logout_revoked_token_never_accepted_even_within_grace(app):
    c = await register_and_login(app, "outgrace@example.com")
    old = c.cookies.get("refresh_token")
    r1 = await c.post("/auth/refresh")
    assert r1.status_code == 200

    # Logout revokes the current token
    assert (await c.post("/auth/logout")).status_code == 204

    # Replaying the rotated token right away must still fail because family is dead
    c.cookies.clear()
    c.cookies.set("refresh_token", old)
    assert (await c.post("/auth/refresh")).status_code == 401
    await c.aclose()


async def test_refresh_replay_after_grace_window_logs_reuse(app):
    c = await register_and_login(app, "aftergrace@example.com")
    old = c.cookies.get("refresh_token")
    await c.post("/auth/refresh")

    async with db.sessionmaker()() as s:
        await s.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == hash_refresh_token(old))
            .values(rotated_at=datetime.now(UTC) - timedelta(seconds=31))
        )
        await s.commit()

    c.cookies.clear()
    c.cookies.set("refresh_token", old)
    assert (await c.post("/auth/refresh")).status_code == 401

    async with db.sessionmaker()() as s:
        actions = set((await s.execute(select(AuditLog.action))).scalars())
        assert "refresh_reuse_detected" in actions
    await c.aclose()


async def test_absolute_session_lifetime_expires(app):
    c = await register_and_login(app, "maxlife@example.com")
    # Simulate original login 31 days ago (beyond default SESSION_MAX_DAYS=30)
    async with db.sessionmaker()() as s:
        await s.execute(
            update(RefreshToken).values(session_started_at=datetime.now(UTC) - timedelta(days=31))
        )
        await s.commit()

    r = await c.post("/auth/refresh")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "session_expired"
    await c.aclose()


async def test_csrf_origin_check_on_refresh_and_logout(app, monkeypatch):
    c = await register_and_login(app, "csrf@example.com")

    # Foreign Origin rejected in any environment
    bad_orig = await c.post("/auth/refresh", headers={"Origin": "https://evil.example"})
    assert bad_orig.status_code == 403
    assert bad_orig.json()["error"]["code"] == "bad_origin"

    # Foreign Referer when Origin absent rejected
    bad_ref = await c.post("/auth/logout", headers={"Referer": "https://evil.example/page"})
    assert bad_ref.status_code == 403
    assert bad_ref.json()["error"]["code"] == "bad_origin"

    # Allowed Origin succeeds
    ok_orig = await c.post("/auth/refresh", headers={"Origin": "http://localhost:5173"})
    assert ok_orig.status_code == 200

    # Allowed Referer when Origin absent succeeds
    ok_ref = await c.post("/auth/refresh", headers={"Referer": "http://localhost:5173/app"})
    assert ok_ref.status_code == 200

    # Missing Origin & Referer rejected in production
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("JWT_SECRET", "prod-secret-at-least-32-characters-long")
    get_settings.cache_clear()
    prod_app = create_app()
    async with AsyncClient(transport=ASGITransport(app=prod_app), base_url=BASE_URL) as pc:
        pc.cookies.update(c.cookies)
        missing = await pc.post("/auth/refresh")
        assert missing.status_code == 403
        assert missing.json()["error"]["code"] == "bad_origin"

        allowed = await pc.post("/auth/refresh", headers={"Origin": "http://localhost:5173"})
        assert allowed.status_code == 200
    await c.aclose()


async def test_jwt_key_rotation_kid_and_previous_key_verifies(monkeypatch):
    old_key = "old-jwt-secret-key-at-least-32-chars"
    new_key = "new-jwt-secret-key-at-least-32-chars"

    monkeypatch.setenv("JWT_SECRETS", f'["{old_key}"]')
    get_settings.cache_clear()
    old_token = create_access_token("user-123", "candidate")
    old_header = pyjwt.get_unverified_header(old_token)
    assert old_header.get("kid")

    # Rotate: new_key is first (signs new tokens), old_key remains in list (still verifies)
    monkeypatch.setenv("JWT_SECRETS", f'["{new_key}", "{old_key}"]')
    get_settings.cache_clear()

    decoded_old = decode_token(old_token, "access")
    assert decoded_old["sub"] == "user-123"

    new_token = create_access_token("user-123", "candidate")
    new_header = pyjwt.get_unverified_header(new_token)
    assert new_header.get("kid") != old_header.get("kid")
    # Verify new_token was signed with new_key specifically
    assert pyjwt.decode(new_token, new_key, algorithms=["HS256"])["sub"] == "user-123"
    get_settings.cache_clear()


async def test_logout_revokes_refresh_token(app):
    c = await register_and_login(app, "out@example.com")
    token = c.cookies.get("refresh_token")
    r = await c.post("/auth/logout")
    assert r.status_code == 204
    c.cookies.clear()
    c.cookies.set("refresh_token", token)
    assert (await c.post("/auth/refresh")).status_code == 401
    await c.aclose()


async def test_password_reset_flow(app, api):
    c = await register_and_login(app, "reset@example.com")
    await c.aclose()
    r = await api.post("/auth/forgot-password", json={"email": "reset@example.com"})
    assert r.status_code == 202
    # unknown email gets the same answer (no account enumeration)
    r2 = await api.post("/auth/forgot-password", json={"email": "ghost@example.com"})
    assert r2.status_code == 202
    token = last_token("reset_password", "reset@example.com")
    r = await api.post("/auth/reset-password", json={"token": token, "password": "NewPass123"})
    assert r.status_code == 200
    assert (
        await api.post("/auth/login", json={"email": "reset@example.com", "password": PASSWORD})
    ).status_code == 401
    assert (
        await api.post("/auth/login", json={"email": "reset@example.com", "password": "NewPass123"})
    ).status_code == 200


# ---------- profile ----------


async def test_me_and_update_profile(client):
    r = await client.get("/me")
    assert r.status_code == 200
    assert r.json()["email"] == "candidate@example.com"

    r = await client.patch("/me", json={"name": "Rahul", "experience_years": 3, "current_role": "SDE 1"})
    assert r.status_code == 200
    assert r.json()["profile"]["name"] == "Rahul"
    assert r.json()["profile"]["experience_years"] == 3


# ---------- TC-23 RBAC, TC-24 IDOR ----------


async def test_tc23_candidate_cannot_call_admin(client):
    r = await client.get("/admin/users")
    assert r.status_code == 403


async def test_tc23_admin_can_list_users(app, client):
    admin = await register_and_login(app, "admin@example.com")
    async with db.sessionmaker()() as s:
        await s.execute(update(User).where(User.email == "admin@example.com").values(role=Role.admin.value))
        await s.commit()
    r = await admin.get("/admin/users")
    assert r.status_code == 200
    emails = {u["email"] for u in r.json()["items"]}
    assert {"candidate@example.com", "admin@example.com"} <= emails
    assert all("password_hash" not in u for u in r.json()["items"])
    await admin.aclose()


async def test_tc24_user_cannot_read_another_users_session(app, client, java_jd):
    sid = (await client.post("/sessions", json={"jd_text": java_jd})).json()["id"]
    other = await register_and_login(app, "other@example.com")
    assert (await other.get(f"/sessions/{sid}")).status_code == 404
    assert (await other.get(f"/sessions/{sid}/report")).status_code == 404
    await other.aclose()


async def test_blocked_user_cannot_use_token(app, client):
    async with db.sessionmaker()() as s:
        await s.execute(update(User).where(User.email == "candidate@example.com").values(status="blocked"))
        await s.commit()
    r = await client.get("/me")
    assert r.status_code == 403
