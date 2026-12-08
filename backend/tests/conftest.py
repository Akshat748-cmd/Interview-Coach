import pytest
from httpx import ASGITransport, AsyncClient

from app import db
from app.config import get_settings
from app.main import create_app

JAVA_JD = """
We are hiring a Senior Backend Engineer with 5+ years of experience.
You will design and build microservices in Java and Spring Boot, work with
PostgreSQL and Redis, deploy on AWS using Docker and Kubernetes, and write
REST APIs. Experience with Kafka is a plus. You will mentor junior engineers
and collaborate with product managers in an agile team.
"""


@pytest.fixture
def java_jd() -> str:
    return JAVA_JD


@pytest.fixture
async def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path / "audio"))
    monkeypatch.setenv("AI_PROVIDER", "mock")
    get_settings.cache_clear()

    app = create_app()
    db.configure(get_settings().database_url)
    await db.init_models()

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"X-User-Id": "test-user"},
    ) as c:
        yield c

    await db.drop_models()
    get_settings.cache_clear()
