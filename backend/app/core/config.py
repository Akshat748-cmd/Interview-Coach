from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-only-change-me-dev-only-change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Interview Coach API"
    environment: str = "local"  # local | dev | staging | production
    api_prefix: str = "/api/v1"
    frontend_url: str = "http://localhost:5173"

    database_url: str = "sqlite+aiosqlite:///./interview_coach.db"
    redis_url: str = "redis://localhost:6379/0"
    storage_dir: str = "./storage/audio"

    # --- Auth (SRS FR-01, SDD section 7) ---
    jwt_secret: str = DEV_SECRET
    # Key rotation: first key signs, every key verifies. Falls back to [jwt_secret].
    jwt_secrets: list[str] | None = None
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    session_max_days: int = 30  # absolute lifetime from the original login
    refresh_reuse_grace_seconds: int = 30  # parallel tabs refreshing with the same token
    email_token_hours: int = 24
    require_email_verification: bool = True
    max_failed_logins: int = 5
    lockout_minutes: int = 15
    cookie_secure: bool = False  # True behind HTTPS (staging / production)

    # --- OIDC SSO (Google / LinkedIn) ---
    google_client_id: str | None = None
    google_client_secret: str | None = None
    linkedin_client_id: str | None = None
    linkedin_client_secret: str | None = None
    oauth_redirect_base: str = "http://localhost:8000"

    # --- Bot protection (Cloudflare Turnstile) ---
    turnstile_secret_key: str | None = None

    # --- AI (SDD section 5). "mock" for local dev and tests. ---
    ai_provider: str = "mock"
    ai_api_key: str | None = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    openai_stt_model: str = "gpt-4o-mini-transcribe"

    # --- Interview rules (SRS FR-02 .. FR-05) ---
    min_jd_words: int = 20
    max_jd_words: int = 5000
    max_jd_extract_mb: int = 5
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

    @property
    def signing_keys(self) -> list[str]:
        return list(self.jwt_secrets) if self.jwt_secrets else [self.jwt_secret]

    @property
    def allowed_origins(self) -> set[str]:
        return {o.rstrip("/") for o in [*self.cors_origins, self.frontend_url]}

    @model_validator(mode="after")
    def _no_dev_secret_outside_local(self) -> "Settings":
        keys = self.signing_keys
        if self.environment not in {"local", "test"} and DEV_SECRET in keys:
            raise ValueError("JWT_SECRET(S) must be set outside local development")
        if any(len(k) < 32 for k in keys):
            raise ValueError("Every JWT secret must be at least 32 characters")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
