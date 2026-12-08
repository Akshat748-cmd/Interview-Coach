from app.services.ai_client import AIClient


async def get_transcript(*, audio_path: str | None, client_transcript: str | None, ai: AIClient) -> str:
    """Server-side STT first; fall back to the browser's live transcript.

    With MockAI, server STT returns "" so the browser transcript (Web Speech API)
    or a typed answer is what gets evaluated.
    """
    text = ""
    if audio_path:
        text = (await ai.transcribe(audio_path)).strip()
    if not text and client_transcript:
        text = client_transcript.strip()
    return text
