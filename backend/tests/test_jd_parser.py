"""T1 + T2: JD parsing."""

import pytest

from app.ai.client import MockAI
from app.services.jd_parser import JDTooShortError, parse_jd


async def test_t1_java_jd_extracts_skills_and_seniority(java_jd):
    parsed = await parse_jd(java_jd, ai=MockAI(), min_words=20)

    skills = {s.lower() for s in parsed.skills}
    assert "java" in skills
    assert "spring" in skills
    assert parsed.seniority.value == "senior"


async def test_t2_short_jd_is_rejected():
    with pytest.raises(JDTooShortError):
        await parse_jd("Need a Python dev", ai=MockAI(), min_words=20)


async def test_t2_empty_jd_is_rejected():
    with pytest.raises(JDTooShortError):
        await parse_jd("   ", ai=MockAI(), min_words=20)


async def test_t2_short_jd_returns_400_from_api(client):
    res = await client.post("/sessions", json={"jd_text": "Need a Python dev"})
    assert res.status_code == 400
    assert "JD too short" in res.json()["error"]["message"]
