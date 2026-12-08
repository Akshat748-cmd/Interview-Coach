from pydantic import ValidationError

from app.schemas import ParsedJD
from app.services.ai_client import AIClient


class JDTooShortError(ValueError):
    pass


class JDParseError(RuntimeError):
    pass


async def parse_jd(jd_text: str, *, ai: AIClient, min_words: int) -> ParsedJD:
    words = (jd_text or "").split()
    if len(words) < min_words:
        raise JDTooShortError(f"JD too short: got {len(words)} words, need at least {min_words}.")
    raw = await ai.parse_jd(jd_text.strip())
    try:
        return ParsedJD.model_validate(raw)
    except ValidationError as e:
        raise JDParseError(f"AI returned an invalid JD structure: {e}") from e
