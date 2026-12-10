from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.client import AIClient, get_ai
from app.api.deps import require_terms_consent
from app.core.config import Settings, get_settings
from app.core.rate_limit import limit_session_create
from app.db.base import get_db
from app.db.models import InterviewSession, Job, Question, User
from app.schemas import (
    AnswerOut,
    ParsedJD,
    QuestionOut,
    ReportOut,
    SessionCreate,
    SessionOut,
    SessionPage,
    SessionSummary,
)
from app.services.jd_parser import JDParseError, JDTooShortError, parse_jd
from app.services.question_gen import QuestionGenerationError, generate_questions
from app.services.report import build_report

router = APIRouter(prefix="/sessions", tags=["sessions"])


def _session_out(sess: InterviewSession) -> SessionOut:
    return SessionOut(
        id=sess.id,
        status=sess.status,
        job_title=sess.job.title,
        company=sess.job.company,
        parsed_jd=ParsedJD.model_validate(sess.job.parsed),
        questions=[
            QuestionOut(id=q.id, order=q.order, type=q.type, skill=q.skill, text=q.text)
            for q in sess.questions
        ],
    )


async def _load(s: AsyncSession, session_id: str) -> InterviewSession | None:
    stmt = (
        select(InterviewSession)
        .where(InterviewSession.id == session_id)
        .options(
            selectinload(InterviewSession.job),
            selectinload(InterviewSession.questions).selectinload(Question.answers),
        )
        .execution_options(populate_existing=True)
    )
    return (await s.execute(stmt)).scalar_one_or_none()


async def _get_owned(s: AsyncSession, session_id: str, user: User) -> InterviewSession:
    sess = await _load(s, session_id)
    if sess is None or sess.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    return sess


@router.post(
    "",
    response_model=SessionOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_session_create)],
)
async def create_session(
    body: SessionCreate,
    s: AsyncSession = Depends(get_db),
    user: User = Depends(require_terms_consent),
    ai: AIClient = Depends(get_ai),
    settings: Settings = Depends(get_settings),
) -> SessionOut:
    try:
        parsed = await parse_jd(body.jd_text, ai=ai, min_words=settings.min_jd_words)
        generated = await generate_questions(parsed, ai=ai, n=settings.questions_per_session)
    except JDTooShortError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e
    except (JDParseError, QuestionGenerationError) as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from e

    job = Job(
        created_by=user.id,
        title=body.title or parsed.role,
        company=body.company,
        jd_text=body.jd_text.strip(),
        parsed=parsed.model_dump(mode="json"),
    )
    s.add(job)
    await s.flush()

    sess = InterviewSession(user_id=user.id, job_id=job.id)
    s.add(sess)
    await s.flush()

    for i, q in enumerate(generated, start=1):
        s.add(
            Question(
                session_id=sess.id,
                order=i,
                type=q.type.value,
                skill=q.skill,
                text=q.text,
                rubric=q.rubric.model_dump(mode="json"),
            )
        )
    await s.commit()

    return _session_out(await _load(s, sess.id))


@router.get("", response_model=SessionPage)
async def list_sessions(
    page: int = Query(default=1, ge=1),
    size: int = Query(default=10, ge=1, le=50),
    s: AsyncSession = Depends(get_db),
    user: User = Depends(require_terms_consent),
) -> SessionPage:
    """The caller's interviews, newest first (Dashboard and History)."""
    base = select(InterviewSession).where(InterviewSession.user_id == user.id)
    total = (await s.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    rows = (
        await s.execute(
            base.options(
                selectinload(InterviewSession.job),
                selectinload(InterviewSession.questions).selectinload(Question.answers),
            )
            .order_by(InterviewSession.started_at.desc(), InterviewSession.id)
            .offset((page - 1) * size)
            .limit(size)
        )
    ).scalars()
    items = [
        SessionSummary(
            id=sess.id,
            status=sess.status,
            job_title=sess.job.title,
            company=sess.job.company,
            started_at=sess.started_at,
            answered=sum(1 for q in sess.questions if any(a.status == "done" for a in q.answers)),
            total_questions=len(sess.questions),
            readiness_score=sess.readiness_score,
        )
        for sess in rows
    ]
    return SessionPage(items=items, page=page, size=size, total=total)


@router.get("/{session_id}", response_model=SessionOut)
async def get_session(
    session_id: str, s: AsyncSession = Depends(get_db), user: User = Depends(require_terms_consent)
) -> SessionOut:
    return _session_out(await _get_owned(s, session_id, user))


@router.get("/{session_id}/questions", response_model=list[QuestionOut])
async def get_questions(
    session_id: str, s: AsyncSession = Depends(get_db), user: User = Depends(require_terms_consent)
) -> list[QuestionOut]:
    return _session_out(await _get_owned(s, session_id, user)).questions


@router.get("/{session_id}/answers", response_model=list[AnswerOut])
async def list_answers(
    session_id: str, s: AsyncSession = Depends(get_db), user: User = Depends(require_terms_consent)
) -> list[AnswerOut]:
    from app.api.answers import answer_out

    sess = await _get_owned(s, session_id, user)
    return [answer_out(a) for q in sess.questions for a in q.answers]


@router.get("/{session_id}/report", response_model=ReportOut)
async def get_report(
    session_id: str, s: AsyncSession = Depends(get_db), user: User = Depends(require_terms_consent)
) -> ReportOut:
    sess = await _get_owned(s, session_id, user)
    report = build_report(sess)
    sess.readiness_score = report.readiness_score
    if report.answered == report.total_questions:
        sess.status = "completed"
    await s.commit()
    return report
