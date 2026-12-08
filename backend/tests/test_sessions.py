"""T3 (question generation) + T5 (no illegal questions) + T15 (report)."""

from collections import Counter

from app.services.question_gen import BANNED_TOPICS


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
