"""Background processing for answers: transcript -> evaluation -> save.

Day 1 runs this through FastAPI BackgroundTasks. When load grows, move it to Celery/ARQ;
the function signature stays the same.
"""

import asyncio
import logging

from app.ai.client import AIClient
from app.db import base as db
from app.db.models import Answer
from app.schemas import Rubric
from app.services.evaluator import evaluate_answer
from app.services.stt import get_transcript

log = logging.getLogger(__name__)

MAX_ATTEMPTS = 3


async def process_answer(answer_id: str, ai: AIClient) -> None:
    async with db.sessionmaker()() as s:
        answer = await s.get(Answer, answer_id)
        if answer is None:
            return

        last_error = None
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                transcript = await get_transcript(
                    audio_path=answer.audio_path,
                    client_transcript=answer.client_transcript,
                    ai=ai,
                )
                if not transcript:
                    answer.status = "failed"
                    answer.error = (
                        "Couldn't make out your answer. Please record again, "
                        "speak clearly, or type your answer."
                    )
                    await s.commit()
                    return

                question = answer.question
                review = await evaluate_answer(
                    question.text, Rubric.model_validate(question.rubric), transcript, ai=ai
                )
                answer.transcript = transcript
                answer.verdict = review.verdict.value
                answer.score = review.score
                answer.review = review.model_dump(mode="json")
                answer.status = "done"
                answer.error = None
                await s.commit()
                return
            except Exception as e:
                last_error = e
                log.warning("answer %s attempt %s failed: %s", answer_id, attempt, e)
                await asyncio.sleep(0.2 * attempt)

        # Keep the answer (audio + transcript hint) so it can be re-processed later.
        answer.status = "failed"
        answer.error = f"Review pending: {last_error}"
        await s.commit()
