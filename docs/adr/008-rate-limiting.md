# ADR-008: Redis Fixed-Window Rate Limiting

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Auth endpoints (`/auth/login`, `/auth/register`, `/auth/forgot-password`) and AI-backed interview endpoints (`/sessions`, `/answers`) are exposed to brute-force credential stuffing, email flooding, and resource abuse. We already provision Redis 7 in `docker-compose.yml` (`REDIS_URL`) and need lightweight, zero-cost request throttling across API workers.

## Requirements and constraints

- Throttle per endpoint with distinct keys and windows:
  - `POST /api/v1/auth/login`: 5 requests/min per IP and 10 requests/min per email
  - `POST /api/v1/auth/register`: 5 requests/hour per IP
  - `POST /api/v1/auth/forgot-password`: 3 requests/hour per email
  - `POST /api/v1/sessions`: 10 requests/hour per authenticated user
  - `POST /api/v1/answers`: 30 requests/hour per authenticated user
- Return `429` with the standard error envelope (`code: "rate_limited"`) and a numeric `Retry-After` header.
- Never break local development or availability if Redis is temporarily unreachable: fail open and log a warning.
- No paid rate-limiting services or external WAF dependencies required.

## Options considered

1. **In-memory Python dict / `slowapi` local store**: Rejected because limits do not share across multiple Uvicorn/container workers and reset on every restart.
2. **Sliding-window sorted sets (`ZSET`) in Redis**: Rejected as unnecessary memory/command overhead for R1 traffic when fixed windows with atomic `INCR` + `EXPIRE NX` suffice.
3. **Redis fixed-window counter (`INCR` + `EXPIRE NX`) as FastAPI dependencies**: Selected. Simple, two-command pipeline per check, minimal memory footprint, shared across all API instances.

## Decision

Implement `backend/app/core/rate_limit.py` using `redis.asyncio.Redis` (`REDIS_URL`) with FastAPI route dependencies (`limit_login`, `limit_register`, `limit_forgot_password`, `limit_session_create`, `limit_answer_submit`). Keys follow `rl:{bucket}:{identifier}:{window_id}` where `window_id = int(time.time() // window_seconds)`.

## Consequences

- Rate limits are enforced consistently across all API processes sharing Redis.
- Fixed-window boundaries allow at most a 2x burst right across a window boundary; acceptable for these quotas.
- `AppError` supports HTTP response `headers` so `Retry-After` is emitted alongside the standard JSON error envelope.

## Security and failure handling

- Exceeding any limit returns HTTP `429` (`{"error": {"code": "rate_limited", ...}}`) with `Retry-After` in seconds until the current window resets.
- Connection timeouts are capped at `0.5s`; `RedisError`, `OSError`, and `TimeoutError` are caught, logged as warnings without PII/secrets/JD text, and fail open so a Redis outage never locks out all logins.
- Client IP extraction respects the first entry of `X-Forwarded-For` when behind the Nginx reverse proxy (`--proxy-headers`).

## Validation

Covered in `backend/tests/test_rate_limit.py` using `fakeredis`:
- `test_login_rate_limited_per_ip_after_5_attempts`
- `test_login_rate_limited_per_email_after_10_attempts`
- `test_register_and_forgot_password_rate_limits`
- `test_session_and_answer_rate_limits`
- `test_redis_unreachable_fails_open`

## Revisit conditions

- If boundary-burst smoothing becomes necessary under higher traffic, swap the pipeline inside `enforce_rate_limit` to a Redis Lua sliding-window counter without changing any route dependencies.
- If deployed behind a CDN with untrusted `X-Forwarded-For` headers, configure trusted proxy CIDRs so spoofed headers cannot bypass per-IP limits.
