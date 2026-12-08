# Interview Coach: JD-based AI mock interview

Candidate pastes a job description. The app asks 10 questions based on it (technical,
behavioural, situational, experience gap). The candidate answers by voice, every answer
is saved, and a review comes back after each one: Correct / Partially correct / Not correct,
what was missing, a better answer, and Learn more topics. A readiness report comes at the end.

```
interview-coach/
  backend/    FastAPI + SQLAlchemy (async) + pytest
  frontend/   React + Vite + TypeScript + Vitest
```

## Run it locally

**Backend** (Python 3.11+):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

**Frontend** (Node 18+), in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 in **Chrome or Edge**. They give live speech-to-text in the
browser; other browsers can type the answer.

## Tests

```bash
cd backend && pytest -q          # 23 tests: T1 T2 T3 T5 T6 T7 T9 T12 T13 T15
cd frontend && npm test          # 4 tests: T14 review card
cd backend && ruff check app tests
```

## How the AI is wired today

All AI calls go through `backend/app/services/ai_client.py` (`AIClient` interface).
Today `AI_PROVIDER=mock` uses `MockAI`, a deterministic rule-based stand-in:

- **JD parsing:** keyword matching against a skill catalog plus a seniority regex.
- **Questions:** templates with a 40/30/20/10 type mix, each with a rubric of key points.
- **Speech-to-text:** the browser's Web Speech API transcript is sent with the audio.
- **Evaluation:** rubric keyword coverage, then a score out of 10 and a verdict.

To go live, implement `AIClient` with a real LLM (JSON output) and STT provider, return it
from `get_ai()`, and set `AI_PROVIDER` / `AI_API_KEY`. The tests keep using `MockAI`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /sessions | JD in, session + 10 questions out (400 if JD under 20 words) |
| GET | /sessions/{id} | Session with parsed JD and questions |
| GET | /sessions/{id}/questions | Questions only |
| GET | /sessions/{id}/answers | All answers in the session |
| GET | /sessions/{id}/report | Readiness score, strong/weak areas, practice plan |
| POST | /answers | multipart: question_id, audio (optional), transcript (optional), duration_sec |
| GET | /answers/{id} | Status (processing/done/failed), transcript, verdict, review |

Auth for now is an `X-User-Id` header (the frontend makes one per browser). Swap it for JWT
in `app/deps.py`.

## Next steps

1. Real LLM + STT behind `AIClient`, then the golden-set evals (T4, T8, T10, T11).
2. Postgres + Alembic migrations (set `DATABASE_URL=postgresql+asyncpg://...`).
3. JWT auth, S3 signed-URL uploads, Celery/ARQ worker instead of BackgroundTasks.
4. Delete-my-data endpoint (T17) and a load test (T18).
