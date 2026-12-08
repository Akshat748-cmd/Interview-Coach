from collections import defaultdict

from app.db.models import Answer, InterviewSession
from app.schemas import AreaScore, ReportOut

STRONG_AT, WEAK_BELOW = 7, 5

TYPE_LABELS = {
    "behavioural": "Behavioural answers (STAR)",
    "situational": "Situational judgement",
}


def _area(answer: Answer) -> str:
    q = answer.question
    if q.skill:
        return q.skill
    return TYPE_LABELS.get(q.type, q.type)


def latest_done_answers(session: InterviewSession) -> list[Answer]:
    out = []
    for q in session.questions:
        done = [a for a in q.answers if a.status == "done" and a.score is not None]
        if done:
            out.append(max(done, key=lambda a: a.created_at))
    return out


def build_report(session: InterviewSession) -> ReportOut:
    answers = latest_done_answers(session)
    by_area: dict[str, list[int]] = defaultdict(list)
    for a in answers:
        by_area[_area(a)].append(a.score or 0)

    areas = [AreaScore(area=k, avg_score=round(sum(v) / len(v), 1)) for k, v in by_area.items()]
    strong = sorted([a for a in areas if a.avg_score >= STRONG_AT], key=lambda a: -a.avg_score)
    weak = sorted([a for a in areas if a.avg_score < WEAK_BELOW], key=lambda a: a.avg_score)

    readiness = round(10 * sum(a.score or 0 for a in answers) / len(answers), 1) if answers else None

    plan = [
        f"Day {i}: Revise {w.area}, then re-record the answer and aim for 7+/10."
        for i, w in enumerate(weak[:5], start=1)
    ]
    if not plan:
        plan = ["Retake this mock interview with a new JD to keep practising."]
    plan.append(f"Day {len(plan) + 1}: Full mock interview again and compare your score.")

    return ReportOut(
        session_id=session.id,
        answered=len(answers),
        total_questions=len(session.questions),
        readiness_score=readiness,
        strong_areas=strong,
        weak_areas=weak,
        practice_plan=plan,
    )
