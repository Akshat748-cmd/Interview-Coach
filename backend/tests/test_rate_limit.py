"""Redis fixed-window rate limiter tests using fakeredis."""

import fakeredis.aioredis
import pytest
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core import rate_limit
from tests.conftest import PASSWORD, last_token


@pytest.fixture
async def fake_redis(monkeypatch):
    r = fakeredis.aioredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(rate_limit, "get_redis", lambda: r)
    yield r
    await r.aclose()


async def test_login_rate_limited_per_ip_after_5_attempts(api, fake_redis):
    for i in range(5):
        r = await api.post(
            "/auth/login",
            json={"email": f"user{i}@example.com", "password": PASSWORD},
        )
        assert r.status_code == 401

    blocked = await api.post(
        "/auth/login",
        json={"email": "user99@example.com", "password": PASSWORD},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert int(blocked.headers["Retry-After"]) >= 1


async def test_login_rate_limited_per_email_after_10_attempts(api, fake_redis):
    for i in range(10):
        r = await api.post(
            "/auth/login",
            headers={"X-Forwarded-For": f"10.0.0.{i + 1}"},
            json={"email": "target@example.com", "password": PASSWORD},
        )
        assert r.status_code == 401

    blocked = await api.post(
        "/auth/login",
        headers={"X-Forwarded-For": "10.0.0.99"},
        json={"email": "TARGET@example.com", "password": PASSWORD},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"


async def test_register_and_forgot_password_rate_limits(api, fake_redis):
    for i in range(5):
        r = await api.post(
            "/auth/register",
            json={
                "email": f"reg{i}@example.com",
                "password": PASSWORD,
                "accept_terms": True,
            },
        )
        assert r.status_code == 201

    reg_blocked = await api.post(
        "/auth/register",
        json={"email": "reg99@example.com", "password": PASSWORD, "accept_terms": True},
    )
    assert reg_blocked.status_code == 429
    assert reg_blocked.json()["error"]["code"] == "rate_limited"

    for _ in range(3):
        fp = await api.post("/auth/forgot-password", json={"email": "fp@example.com"})
        assert fp.status_code == 202

    fp_blocked = await api.post("/auth/forgot-password", json={"email": "fp@example.com"})
    assert fp_blocked.status_code == 429
    assert "Retry-After" in fp_blocked.headers


async def test_session_and_answer_rate_limits(client, java_jd, fake_redis):
    # First create a session and submit 30 answers (limit 30/hour)
    s_res = await client.post("/sessions", json={"jd_text": java_jd})
    assert s_res.status_code == 201
    q_id = s_res.json()["questions"][0]["id"]

    for _ in range(30):
        a = await client.post("/answers", data={"question_id": q_id, "transcript": "Python FastAPI answer"})
        assert a.status_code == 202

    a_blocked = await client.post("/answers", data={"question_id": q_id, "transcript": "Over limit"})
    assert a_blocked.status_code == 429
    assert a_blocked.json()["error"]["code"] == "rate_limited"

    # Create 9 more sessions (total 10/hour), then 11th is rate limited
    for _ in range(9):
        r = await client.post("/sessions", json={"jd_text": java_jd})
        assert r.status_code == 201

    s_blocked = await client.post("/sessions", json={"jd_text": java_jd})
    assert s_blocked.status_code == 429
    assert s_blocked.json()["error"]["code"] == "rate_limited"


async def test_redis_unreachable_fails_open(app, api, monkeypatch):
    class BrokenRedis:
        def pipeline(self):
            raise RedisConnectionError("redis down")

    monkeypatch.setattr(rate_limit, "get_redis", lambda: BrokenRedis())
    await api.post(
        "/auth/register",
        json={"email": "failopen@example.com", "password": PASSWORD, "accept_terms": True},
    )
    await api.post("/auth/verify-email", json={"token": last_token("verify_email", "failopen@example.com")})

    r = await api.post("/auth/login", json={"email": "failopen@example.com", "password": PASSWORD})
    assert r.status_code == 200
