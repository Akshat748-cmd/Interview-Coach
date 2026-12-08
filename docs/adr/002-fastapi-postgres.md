# ADR-002: FastAPI + PostgreSQL

- **Status:** Accepted
- **Date:** 2026-12-08

## Decision

Python keeps us close to the AI/ML ecosystem; FastAPI gives async I/O, Pydantic validation and OpenAPI docs. PostgreSQL 16 covers relational data plus JSONB for AI outputs. SQLAlchemy 2.0 async + Alembic for migrations; tests run on SQLite and PostgreSQL.
