"""T6/T7 (upload validation) + T13 (answer is saved and reviewed)."""

from pathlib import Path

FAKE_WEBM = b"\x1aE\xdf\xa3" + b"\x00" * 4000  # webm magic bytes + padding


async def _first_question(client, jd):
    session = (await client.post("/sessions", json={"jd_text": jd})).json()
    return session["questions"][0]


async def test_t13_audio_answer_is_saved_and_reviewed(client, java_jd, tmp_path):
    q = await _first_question(client, java_jd)

    res = await client.post(
        "/answers",
        data={
            "question_id": q["id"],
            "transcript": "I built REST APIs in Java with Spring Boot in a project, "
            "and discussed the trade-offs of scalability.",
            "duration_sec": "42",
        },
        files={"audio": ("answer.webm", FAKE_WEBM, "audio/webm")},
    )
    assert res.status_code == 202
    answer_id = res.json()["id"]

    # background task has finished by the time the ASGI call returns
    got = (await client.get(f"/answers/{answer_id}")).json()
    assert got["status"] == "done"
    assert got["transcript"]
    assert got["verdict"] in {"correct", "partial", "incorrect"}
    assert got["review"]["learn_more"]

    saved = list(Path(tmp_path / "audio").rglob("*.webm"))
    assert len(saved) == 1


async def test_t13_text_only_answer_works(client, java_jd):
    q = await _first_question(client, java_jd)
    res = await client.post("/answers", data={"question_id": q["id"], "transcript": "Some answer"})
    assert res.status_code == 202
    got = (await client.get(f"/answers/{res.json()['id']}")).json()
    assert got["status"] == "done"


async def test_t6_rejects_wrong_audio_type(client, java_jd):
    q = await _first_question(client, java_jd)
    res = await client.post(
        "/answers",
        data={"question_id": q["id"]},
        files={"audio": ("evil.exe", b"MZ" + b"\x00" * 3000, "application/octet-stream")},
    )
    assert res.status_code == 415


async def test_t7_rejects_empty_answer(client, java_jd):
    q = await _first_question(client, java_jd)
    res = await client.post(
        "/answers",
        data={"question_id": q["id"]},
        files={"audio": ("a.webm", b"\x1aE", "audio/webm")},
    )
    assert res.status_code == 400
    assert "record" in res.json()["error"]["message"].lower()


async def test_answer_for_unknown_question_is_404(client):
    res = await client.post("/answers", data={"question_id": "nope", "transcript": "hi"})
    assert res.status_code == 404


async def test_t13_answers_listed_for_session(client, java_jd):
    session = (await client.post("/sessions", json={"jd_text": java_jd})).json()
    q = session["questions"][0]
    await client.post("/answers", data={"question_id": q["id"], "transcript": "Java Spring answer"})
    res = await client.get(f"/sessions/{session['id']}/answers")
    assert res.status_code == 200
    assert len(res.json()) == 1
