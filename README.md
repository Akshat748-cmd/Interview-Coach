# Interview Coach: JD-based AI mock interview platform

Client project by Appic Softwares. Source of truth for scope and design is the project
documentation set (00 Overview, 01 BRD, 02 PRD & SRS, 03 Technical Design, 04 Execution Plan,
05 QA, UAT & Handover). Requirement IDs (FR-xx, NFR-xx) and test case IDs (TC-xx) used in
code and tests refer to those documents.

## Status

| Phase (04 Execution Plan) | State |
| --- | --- |
| P3 Technical setup: repo layout, migrations, CI, Docker | Done |
| Sprint 1: FR-01 auth | Done (email + password; OTP and Google login pending) |
| Sprint 1: FR-02 JD intake | Text paste done; PDF/DOCX upload pending |
| Prototype carried over: FR-03 to FR-08 on MockAI | Working, to be hardened in Sprints 2-3 |

## Repository layout

```
interview-coach/
  backend/                 FastAPI service
    app/
      api/                 routers: auth, me, sessions, answers, admin (+ deps: JWT, RBAC)
      core/                config, security (argon2, JWT, refresh tokens), error envelope
      db/                  SQLAlchemy models + engine
      schemas/             Pydantic: auth, interview + AI contracts
      services/            jd_parser, question_gen, stt, evaluator, report, email
      ai/                  provider interface + MockAI
      workers/             background processing of answers
    alembic/               migrations (verified on PostgreSQL 16)
    tests/                 pytest: 45 tests, run on SQLite and PostgreSQL
  frontend/                React + Vite + TypeScript (+ React Router), Vitest
  docs/adr/                architecture decision records
  .github/workflows/ci.yml lint, migrations check, tests on Postgres, frontend build
  docker-compose.yml       postgres, redis, api, web
```

## Run locally

### Option A: Docker (full stack, PostgreSQL)

```bash
docker compose up --build
```

Open http://localhost:8080. API docs: http://localhost:8000/api/v1/docs.
The verification email is printed in the `api` container logs (`docker compose logs -f api`).

### Option B: without Docker

```bash
# backend
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env            # SQLite by default; set REQUIRE_EMAIL_VERIFICATION=false to skip email step
uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend
npm install
npm run dev                     # http://localhost:5173 (proxies /api to :8000)
```

Use Chrome or Edge for live speech-to-text in the browser.

## Database migrations

```bash
cd backend
alembic upgrade head                                   # apply
alembic revision --autogenerate -m "add answer_flags"  # after changing app/db/models.py
alembic check                                          # CI fails if models and migrations differ
```

SQLite in local dev creates tables automatically. Every other environment must run
`alembic upgrade head` (the Docker entrypoint does this on start).

## Tests

```bash
cd backend && pytest -q                                 # SQLite
TEST_DATABASE_URL=postgresql+asyncpg://ic:ic@localhost:5432/interview_coach_test pytest -q
cd backend && ruff check app tests && ruff format --check app tests
cd frontend && npm test                                 # 9 tests
```

## Auth design (FR-01, SDD section 7)

- Passwords: argon2. Policy: 8+ characters with a number.
- Access token: JWT, 15 minutes, kept in memory in the browser.
- Refresh token: random 384-bit value in an httpOnly, SameSite=Lax cookie scoped to
  `/api/v1/auth`, stored hashed, rotated on every use. Tokens from one login form a family.
- Multiple tabs: the browser serialises refreshes with the Web Locks API, and the server accepts
  a just-rotated token for `REFRESH_REUSE_GRACE_SECONDS` (default 30) by issuing the family's next
  token. Replaying a rotated token after that window, or one ended by logout or password reset,
  revokes every session of that user (`refresh_reuse_detected` in the audit log).
- Absolute session lifetime: a login ends `SESSION_MAX_DAYS` (default 30) after it started,
  however active the user is (`session_expired`).
- CSRF: `/auth/refresh` and `/auth/logout` reject requests whose Origin (or Referer) is not in
  `CORS_ORIGINS` / `FRONTEND_URL` (`bad_origin`). Requests with neither header are allowed only
  in local and test environments. SameSite=Lax is the first layer.
- Signing keys: `JWT_SECRETS` is an ordered list. The first key signs, every key verifies, and
  tokens carry a `kid` header. To rotate, put the new key first and drop the old one after the
  longest token lifetime (24 hours for email links). `JWT_SECRET` still works as a single key.
- Logging out in one tab logs out every open tab (BroadcastChannel).
- Lockout: 5 wrong passwords lock the account for 15 minutes (audit logged).
- Email verification required before login (configurable). Password reset links stop working
  once used.
- Unknown email and wrong password return the same response (no account enumeration).
- Consents (terms, recording, marketing) and security events go to `consents` and `audit_logs`.

## API conventions

- Base path `/api/v1`, Bearer JWT.
- Errors: `{"error": {"code": "...", "message": "...", "details": ...}}`.

## Integrations

Each integration is completely free/open-source and controlled by environment variables. When its keys are missing, the feature disables gracefully (`404 feature_disabled` on backend OAuth routes, skipped Turnstile check, disabled UI controls on frontend) so the app runs locally with zero keys.

| Integration | Purpose | Env vars | Where to create keys |
| --- | --- | --- | --- |
| **Google OIDC SSO** | Sign in / sign up with Google (Auth Code + PKCE, OIDC discovery + JWKS) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_REDIRECT_BASE` | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) — create an OAuth 2.0 Web Client with redirect URI `<OAUTH_REDIRECT_BASE>/api/v1/auth/google/callback` |
| **LinkedIn OIDC SSO** | Sign in / sign up with LinkedIn (Auth Code + PKCE, OIDC discovery + JWKS) | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `OAUTH_REDIRECT_BASE` | [LinkedIn Developers](https://www.linkedin.com/developers/apps) — enable *Sign In with LinkedIn using OpenID Connect* and add `<OAUTH_REDIRECT_BASE>/api/v1/auth/linkedin/callback` |
| **Cloudflare Turnstile** | Bot protection on `/auth/register` and `/auth/forgot-password` | `TURNSTILE_SECRET_KEY` (backend), `VITE_TURNSTILE_SITE_KEY` (frontend) | [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) — create a widget and copy the Site Key + Secret Key |
| **Redis Rate Limiter** | Fixed-window throttling on login, register, forgot-password, sessions, answers (fails open if Redis is down) | `REDIS_URL` | Included in `docker-compose.yml` (`redis://redis:6379/0`) or local Redis (`redis://localhost:6379/0`) |
| **JD File Extraction** | Extract text from PDF (`pypdf`), DOCX (`python-docx`), and UTF-8 TXT via `POST /api/v1/jobs/extract` | None (always enabled, 5 MB limit, magic-byte checked) | Built-in open-source libraries |
| **OpenAI LLM & STT** | JD parsing, question generation, answer evaluation, and audio transcription (`AI_PROVIDER=openai`; defaults to `mock` for offline/CI runs) | `AI_PROVIDER`, `AI_API_KEY`, `OPENAI_MODEL`, `OPENAI_STT_MODEL`, `OPENAI_BASE_URL` | [OpenAI Platform](https://platform.openai.com/api-keys) — create an API key and set `AI_PROVIDER=openai` (supports OpenAI-compatible endpoints via `OPENAI_BASE_URL`) |

## Next (Sprint 1 remainder and Sprint 2)

1. FR-01: mobile OTP (MSG91 / Twilio) and Google sign-in; Redis rate limits on auth endpoints.
2. FR-02: PDF/DOCX JD upload, parsed-skills review and edit screen.
3. Complete ADR-005 Hinglish STT benchmark to validate/tune the `OpenAIAI` provider (`AI_PROVIDER=openai`, `AI_API_KEY`, `OPENAI_MODEL`, `OPENAI_STT_MODEL`, `OPENAI_BASE_URL`) wired in `app/ai/client.py`.
4. S3 signed-URL uploads and a Celery worker in place of BackgroundTasks.
5. SES email provider for staging and production.
