from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Interview Coach API"
    database_url: str = "sqlite+aiosqlite:///./interview_coach.db"
    storage_dir: str = "./storage/audio"

    # "mock" for local dev and tests. Plug a real provider in app/services/ai_client.py later.
    ai_provider: str = "mock"
    ai_api_key: str | None = None

    min_jd_words: int = 20
    questions_per_session: int = 10
    max_audio_mb: int = 10
    allowed_audio_types: tuple[str, ...] = (
        "audio/webm",
        "audio/ogg",
        "audio/mp4",
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav",
    )

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
