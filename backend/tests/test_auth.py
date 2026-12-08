"""SRS FR-01 Registration & login. Test cases TC-01, TC-02, TC-03, TC-23, TC-24 (05 QA tab)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.db import base as db
from app.db.models import Consent, Role, User
from tests.conftest import PASSWORD, last_token, register_and_login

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

    # replaying the old (rotated) token revokes the whole family
    c.cookies.clear()
    c.cookies.set("refresh_token", old)
    assert (await c.post("/auth/refresh")).status_code == 401
    c.cookies.clear()
    c.cookies.set("refresh_token", new)
    assert (await c.post("/auth/refresh")).status_code == 401
    await c.aclose()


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
