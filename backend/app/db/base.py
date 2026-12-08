from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


_engine = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def configure(database_url: str) -> None:
    """(Re)create the engine. Called on app startup and by tests."""
    global _engine, _sessionmaker
    _engine = create_async_engine(database_url, future=True)
    _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)


def sessionmaker() -> async_sessionmaker[AsyncSession]:
    if _sessionmaker is None:
        raise RuntimeError("Database not configured. Call db.configure() first.")
    return _sessionmaker


async def init_models() -> None:
    # MVP: create tables directly. Switch to Alembic migrations before Postgres goes live.
    from app.db import models  # noqa: F401  (register tables)

    assert _engine is not None
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def drop_models() -> None:
    assert _engine is not None
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def dispose() -> None:
    if _engine is not None:
        await _engine.dispose()


async def get_db() -> AsyncIterator[AsyncSession]:
    async with sessionmaker()() as session:
        yield session
