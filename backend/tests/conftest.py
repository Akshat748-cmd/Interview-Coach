import os
import re

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.db import base as db
from app.main import create_app
from app.services import email as email_service

JAVA_JD = """
We are hiring a Senior Backend Engineer with 5+ years of experience.
You will design and build microservices in Java and Spring Boot, work with
PostgreSQL and Redis, deploy on AWS using Docker and Kubernetes, and write
REST APIs. Experience with Kafka is a plus. You will mentor junior engineers
and collaborate with product managers in an agile team.
"""

PASSWORD = "Str0ngPass!"
BASE_URL = "http://test/api/v1"


@pytest.fixture
def java_jd() -> str:
    return JAVA_JD


@pytest.fixture
async def app(tmp_path, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "test")
    # TEST_DATABASE_URL lets CI run the same suite on PostgreSQL.
    url = os.environ.get("TEST_DATABASE_URL") or f"sqlite+aiosqlite:///{tmp_path}/test.db"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path / "audio"))
    monkeypatch.setenv("AI_PROVIDER", "mock")
    monkeypatch.setenv("REQUIRE_EMAIL_VERIFICATION", "true")
    get_settings.cache_clear()
    email_service.OUTBOX.clear()

    application = create_app()
    db.configure(get_settings().database_url)
    await db.init_models()
    yield application
    await db.drop_models()
    await db.dispose()
    get_settings.cache_clear()


@pytest.fixture
async def api(app):
    """Unauthenticated client."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url=BASE_URL) as c:
        yield c


def last_token(kind: str, to: str) -> str:
    """Pull the token out of the last email of `kind` sent to `to` (ConsoleEmail outbox)."""
    for msg in reversed(email_service.OUTBOX):
        if msg.to == to and msg.kind == kind:
            m = re.search(r"token=([\w\-.]+)", msg.body)
            assert m, msg.body
            return m.group(1)
    raise AssertionError(f"no {kind} email to {to}")


async def register_and_login(app, email: str, password: str = PASSWORD) -> AsyncClient:
    c = AsyncClient(transport=ASGITransport(app=app), base_url=BASE_URL)
    r = await c.post(
        "/auth/register",
        json={
            "email": email,
            "password": password,
            "name": "Test",
            "accept_terms": True,
            "consent_recording": True,
        },
    )
    assert r.status_code == 201, r.text
    r = await c.post("/auth/verify-email", json={"token": last_token("verify_email", email)})
    assert r.status_code == 200, r.text
    r = await c.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c


@pytest.fixture
async def client(app):
    """Logged-in candidate."""
    c = await register_and_login(app, "candidate@example.com")
    yield c
    await c.aclose()
