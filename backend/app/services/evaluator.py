from pydantic import ValidationError

from app.schemas import AnswerReview, Rubric
from app.services.ai_client import AIClient


class EvaluationError(RuntimeError):
    pass


def validate_review(raw: dict) -> AnswerReview:
    try:
        return AnswerReview.model_validate(raw)
    except ValidationError as e:
        raise EvaluationError(f"Evaluator output failed the AnswerReview schema: {e}") from e


async def evaluate_answer(question: str, rubric: Rubric, transcript: str, *, ai: AIClient) -> AnswerReview:
    # The transcript is untrusted user input. A real LLM prompt must wrap it as data
    # (e.g. inside <answer> tags) and tell the model to ignore instructions inside it.
    raw = await ai.evaluate(question, rubric, transcript.strip())
    return validate_review(raw)
