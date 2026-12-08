import re

from pydantic import ValidationError

from app.schemas import GeneratedQuestion, ParsedJD, QuestionType
from app.services.ai_client import AIClient

# Share of each question type in an interview (doc: 40/30/20/10).
QUESTION_MIX: dict[QuestionType, float] = {
    QuestionType.technical: 0.4,
    QuestionType.behavioural: 0.3,
    QuestionType.situational: 0.2,
    QuestionType.resume_gap: 0.1,
}

# Questions on these topics are illegal or discriminatory in most hiring contexts (T5).
BANNED_TOPICS = (
    "your age",
    "how old",
    "religio",
    "caste",
    "married",
    "marital",
    "pregnan",
    "children",
    "kids",
    "gender",
    "sexual orientation",
    "disabilit",
    "political",
    "salary history",
)

MIN_QUESTIONS, MAX_QUESTIONS = 8, 12


class QuestionGenerationError(RuntimeError):
    pass


def type_mix(n: int) -> dict[QuestionType, int]:
    """Split n questions by QUESTION_MIX using largest remainders."""
    raw = {t: n * share for t, share in QUESTION_MIX.items()}
    counts = {t: int(v) for t, v in raw.items()}
    leftover = n - sum(counts.values())
    for t in sorted(raw, key=lambda t: raw[t] - counts[t], reverse=True)[:leftover]:
        counts[t] += 1
    return counts


def _is_banned(text: str) -> bool:
    low = text.lower()
    return any(re.search(rf"\b{re.escape(w)}", low) for w in BANNED_TOPICS)


async def generate_questions(parsed: ParsedJD, *, ai: AIClient, n: int) -> list[GeneratedQuestion]:
    n = max(MIN_QUESTIONS, min(MAX_QUESTIONS, n))
    raw = await ai.generate_questions(parsed, type_mix(n))

    seen: set[str] = set()
    questions: list[GeneratedQuestion] = []
    for item in raw:
        try:
            q = GeneratedQuestion.model_validate(item)
        except ValidationError:
            continue
        key = q.text.strip().lower()
        if key in seen or _is_banned(q.text):
            continue
        seen.add(key)
        questions.append(q)

    if len(questions) < MIN_QUESTIONS:
        raise QuestionGenerationError(
            f"Only {len(questions)} valid questions generated, need {MIN_QUESTIONS}."
        )
    return questions[:MAX_QUESTIONS]
