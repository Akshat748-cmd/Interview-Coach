import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware

from app.api import admin, answers, auth, jobs, me, sessions
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.db import base as db

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    Path(settings.storage_dir).mkdir(parents=True, exist_ok=True)
    db.configure(settings.database_url)
    if settings.environment in {"local", "test"} and settings.database_url.startswith("sqlite"):
        await db.init_models()  # dev convenience; other environments run `alembic upgrade head`
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.2.0",
        lifespan=lifespan,
        docs_url=f"{settings.api_prefix}/docs",
        openapi_url=f"{settings.api_prefix}/openapi.json",
    )
    install_error_handlers(app)
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.jwt_secret,
        session_cookie="oauth_state",
        max_age=600,
        path=f"{settings.api_prefix}/auth",
        same_site="lax",
        https_only=settings.cookie_secure,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get(f"{settings.api_prefix}/health", tags=["meta"])
    async def health() -> dict:
        return {"status": "ok", "environment": settings.environment, "ai_provider": settings.ai_provider}

    for r in (auth.router, me.router, jobs.router, sessions.router, answers.router, admin.router):
        app.include_router(r, prefix=settings.api_prefix)
    return app


app = create_app()
