from pathlib import Path

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.client import AIClient, get_ai
from app.api.deps import require_terms_consent
from app.core.config import Settings, get_settings
from app.core.rate_limit import limit_answer_submit
from app.db.base import get_db
from app.db.models import Answer, InterviewSession, Question, User
from app.schemas import AnswerOut, AnswerReview
from app.workers.tasks import process_answer

router = APIRouter(prefix="/answers", tags=["answers"])

MIN_AUDIO_BYTES = 1024  # anything smaller is silence / a mis-click
EXT = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
}


def answer_out(a: Answer) -> AnswerOut:
    return AnswerOut(
        id=a.id,
        question_id=a.question_id,
        status=a.status,
        transcript=a.transcript,
        verdict=a.verdict,
        score=a.score,
        review=AnswerReview.model_validate(a.review) if a.review else None,
        error=a.error,
    )


@router.post(
    "",
    response_model=AnswerOut,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(limit_answer_submit)],
)
async def submit_answer(
    background: BackgroundTasks,
    question_id: str = Form(...),
    transcript: str | None = Form(default=None, max_length=10_000),
    duration_sec: float | None = Form(default=None, ge=0),
    audio: UploadFile | None = File(default=None),
    s: AsyncSession = Depends(get_db),
    user: User = Depends(require_terms_consent),
    ai: AIClient = Depends(get_ai),
    settings: Settings = Depends(get_settings),
) -> AnswerOut:
    question = await s.get(Question, question_id)
    if question is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    sess = await s.get(InterviewSession, question.session_id)
    if sess is None or sess.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")

    data: bytes | None = None
    content_type = None
    if audio is not None:
        content_type = (audio.content_type or "").split(";")[0].strip()
        if content_type not in settings.allowed_audio_types:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Unsupported audio type: {content_type}"
            )
        data = await audio.read(settings.max_audio_mb * 1024 * 1024 + 1)
        if len(data) > settings.max_audio_mb * 1024 * 1024:
            raise HTTPException(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, f"Audio over {settings.max_audio_mb} MB"
            )

    has_audio = data is not None and len(data) >= MIN_AUDIO_BYTES
    has_text = bool(transcript and transcript.strip())
    too_short = duration_sec is not None and duration_sec < 2 and not has_text
    if (not has_audio and not has_text) or too_short:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Answer was not recorded (audio empty or too short). Please record again.",
        )

    answer = Answer(
        question_id=question.id,
        user_id=user.id,
        client_transcript=transcript.strip() if has_text else None,
        duration_sec=duration_sec,
    )
    s.add(answer)
    await s.flush()

    if has_audio:
        folder = Path(settings.storage_dir) / question.session_id
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{answer.id}.{EXT.get(content_type, 'bin')}"
        path.write_bytes(data)
        answer.audio_path = str(path)

    await s.commit()
    background.add_task(process_answer, answer.id, ai)
    return answer_out(answer)


@router.get("/{answer_id}", response_model=AnswerOut)
async def get_answer(
    answer_id: str, s: AsyncSession = Depends(get_db), user: User = Depends(require_terms_consent)
) -> AnswerOut:
    answer = await s.get(Answer, answer_id)
    if answer is None or answer.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Answer not found")
    await s.refresh(answer)
    return answer_out(answer)
