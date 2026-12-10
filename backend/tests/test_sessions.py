"""T3 (question generation) + T5 (no illegal questions) + T15 (report)."""

from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.db import base as db
from app.db.models import InterviewSession
from app.services.question_gen import BANNED_TOPICS
from tests.conftest import register_and_login


async def test_t3_session_has_8_to_12_questions_with_rubric(client, java_jd):
    res = await client.post("/sessions", json={"jd_text": java_jd, "title": "Senior Backend"})
    assert res.status_code == 201
    body = res.json()

    questions = body["questions"]
    assert 8 <= len(questions) <= 12
    assert [q["order"] for q in questions] == list(range(1, len(questions) + 1))

    # rubric is stored server-side, never sent to the candidate
    assert all("rubric" not in q for q in questions)


async def test_t3_question_type_mix_follows_config(client, java_jd):
    res = await client.post("/sessions", json={"jd_text": java_jd})
    types = Counter(q["type"] for q in res.json()["questions"])
    # 10 questions -> 40/30/20/10
    assert types == {"technical": 4, "behavioural": 3, "situational": 2, "resume_gap": 1}


async def test_t3_technical_questions_target_jd_skills(client, java_jd):
    res = await client.post("/sessions", json={"jd_text": java_jd})
    body = res.json()
    jd_skills = {s.lower() for s in body["parsed_jd"]["skills"]}
    tech = [q for q in body["questions"] if q["type"] == "technical"]
    assert tech and all(q["skill"].lower() in jd_skills for q in tech)


async def test_t5_no_illegal_or_duplicate_questions(client, java_jd):
    res = await client.post("/sessions", json={"jd_text": java_jd})
    texts = [q["text"].lower() for q in res.json()["questions"]]
    assert len(texts) == len(set(texts))
    for t in texts:
        assert not any(word in t for word in BANNED_TOPICS)


async def test_get_questions_for_session(client, java_jd):
    sid = (await client.post("/sessions", json={"jd_text": java_jd})).json()["id"]
    res = await client.get(f"/sessions/{sid}/questions")
    assert res.status_code == 200
    assert len(res.json()) == 10


async def test_unknown_session_is_404(client):
    res = await client.get("/sessions/nope/questions")
    assert res.status_code == 404


async def test_list_sessions_requires_auth(api):
    res = await api.get("/sessions")
    assert res.status_code == 401


async def test_list_sessions_newest_first_answered_count_and_pagination(app, client, java_jd):
    # Create 3 sessions with distinct timestamps
    s1 = (await client.post("/sessions", json={"jd_text": java_jd, "title": "First Role"})).json()
    s2 = (
        await client.post(
            "/sessions",
            json={"jd_text": java_jd, "title": "Second Role", "company": "Acme"},
        )
    ).json()
    s3 = (await client.post("/sessions", json={"jd_text": java_jd, "title": "Third Role"})).json()

    # Answer Q1 twice (retries should count as 1 answered question) and Q2 once in s2
    await client.post(
        "/answers", data={"question_id": s2["questions"][0]["id"], "transcript": "Java Spring first"}
    )
    await client.post(
        "/answers", data={"question_id": s2["questions"][0]["id"], "transcript": "Java Spring retry"}
    )
    await client.post(
        "/answers", data={"question_id": s2["questions"][1]["id"], "transcript": "Java project trade-off"}
    )

    now = datetime.now(UTC)
    async with db.sessionmaker()() as s:
        await s.execute(
            update(InterviewSession)
            .where(InterviewSession.id == s1["id"])
            .values(started_at=now - timedelta(hours=3))
        )
        await s.execute(
            update(InterviewSession)
            .where(InterviewSession.id == s2["id"])
            .values(started_at=now - timedelta(hours=2))
        )
        await s.execute(
            update(InterviewSession)
            .where(InterviewSession.id == s3["id"])
            .values(started_at=now - timedelta(hours=1))
        )
        await s.commit()

    # Other user's session must never appear
    other = await register_and_login(app, "other-list@example.com")
    await other.post("/sessions", json={"jd_text": java_jd, "title": "Other User Role"})
    await other.aclose()

    page1 = await client.get("/sessions?page=1&size=2")
    assert page1.status_code == 200
    body1 = page1.json()
    assert body1["page"] == 1
    assert body1["size"] == 2
    assert body1["total"] == 3
    assert [item["job_title"] for item in body1["items"]] == ["Third Role", "Second Role"]

    second_summary = body1["items"][1]
    assert second_summary["company"] == "Acme"
    assert second_summary["answered"] == 2
    assert second_summary["total_questions"] == 10

    page2 = await client.get("/sessions?page=2&size=2")
    assert page2.status_code == 200
    body2 = page2.json()
    assert len(body2["items"]) == 1
    assert body2["items"][0]["job_title"] == "First Role"


async def test_t15_report_after_answers(client, java_jd):
    session = (await client.post("/sessions", json={"jd_text": java_jd})).json()
    q1, q2 = session["questions"][0], session["questions"][1]

    strong = (
        "I used Java with Spring Boot in production, designed REST APIs, "
        "handled trade-offs like performance and scalability, and in one project "
        "I built a payments service with tests and monitoring."
    )
    await client.post("/answers", data={"question_id": q1["id"], "transcript": strong})
    await client.post("/answers", data={"question_id": q2["id"], "transcript": "I don't know"})

    res = await client.get(f"/sessions/{session['id']}/report")
    assert res.status_code == 200
    report = res.json()
    assert report["answered"] == 2
    assert report["total_questions"] == 10
    assert 0 <= report["readiness_score"] <= 100
    assert report["weak_areas"], "the 'I don't know' answer should show up as a weak area"
    assert report["practice_plan"]
