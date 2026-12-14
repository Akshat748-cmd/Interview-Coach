"""AI provider interface.

Every AI call in the app goes through `AIClient`. Today we ship `MockAI`, a deterministic,
rule-based stand-in, so the whole loop runs offline and tests are stable. To go live,
implement `AIClient` with a real LLM + STT provider and return it from `get_ai()`.
"""

from __future__ import annotations

import re
from typing import Protocol

from app.ai.openai_client import OpenAIAI
from app.core.config import get_settings
from app.schemas import (
    GeneratedQuestion,
    ParsedJD,
    QuestionType,
    Rubric,
    RubricPoint,
    Seniority,
)


class AIClient(Protocol):
    async def parse_jd(self, jd_text: str) -> dict: ...

    async def generate_questions(self, parsed: ParsedJD, mix: dict[QuestionType, int]) -> list[dict]: ...

    async def transcribe(self, audio_path: str) -> str: ...

    async def evaluate(self, question: str, rubric: Rubric, transcript: str) -> dict: ...


# --------------------------------------------------------------------------------------
# Mock implementation
# --------------------------------------------------------------------------------------

SKILL_CATALOG: dict[str, list[str]] = {
    "Java": [r"\bjava\b"],
    "Spring": [r"\bspring\b"],
    "Python": [r"\bpython\b"],
    "Django": [r"\bdjango\b"],
    "FastAPI": [r"\bfastapi\b"],
    "JavaScript": [r"\bjavascript\b", r"\bjs\b"],
    "TypeScript": [r"\btypescript\b"],
    "React": [r"\breact(\.js)?\b"],
    "Node.js": [r"\bnode(\.js)?\b"],
    "SQL": [r"\bsql\b"],
    "PostgreSQL": [r"\bpostgres(ql)?\b"],
    "MySQL": [r"\bmysql\b"],
    "MongoDB": [r"\bmongo(db)?\b"],
    "Redis": [r"\bredis\b"],
    "Kafka": [r"\bkafka\b"],
    "AWS": [r"\baws\b"],
    "Azure": [r"\bazure\b"],
    "GCP": [r"\bgcp\b", r"google cloud"],
    "Docker": [r"\bdocker\b"],
    "Kubernetes": [r"\bkubernetes\b", r"\bk8s\b"],
    "REST APIs": [r"\brest(ful)?\b"],
    "GraphQL": [r"\bgraphql\b"],
    "Microservices": [r"\bmicroservices?\b"],
    "System Design": [r"system design"],
    "Machine Learning": [r"machine learning", r"\bml\b"],
    "Data Analysis": [r"data analysis", r"\banalytics\b"],
    "Excel": [r"\bexcel\b"],
    "CRM": [r"\bcrm\b", r"salesforce", r"hubspot"],
    "B2B Sales": [r"b2b sales", r"\bb2b\b"],
    "Negotiation": [r"negotiat"],
    "Agile": [r"\bagile\b", r"\bscrum\b"],
    "Leadership": [r"\bmentor", r"\blead(ing)? a team\b", r"people management"],
}

ROLE_PATTERN = re.compile(
    r"(?:hiring|looking for)\s+(?:an?\s+)?([A-Za-z][\w /+.-]{2,60}?)(?=\s+(?:with|to|who)\b|[.,\n])",
    re.IGNORECASE,
)


def _seniority(text: str) -> Seniority:
    low = text.lower()
    if re.search(r"\b(lead|principal|staff|head of)\b", low):
        return Seniority.lead
    if re.search(r"\bsenior\b|\bsr\.?\b", low):
        return Seniority.senior
    if re.search(r"\bintern(ship)?\b", low):
        return Seniority.intern
    if re.search(r"\b(junior|fresher|entry[- ]level|graduate)\b", low):
        return Seniority.junior
    years = [int(y) for y in re.findall(r"(\d{1,2})\s*\+?\s*(?:years|yrs)", low)]
    if years:
        y = max(years)
        if y >= 8:
            return Seniority.lead
        if y >= 5:
            return Seniority.senior
        if y >= 2:
            return Seniority.mid
    return Seniority.junior


def _kw(*words: str) -> list[str]:
    return list(words)


TECH_TEMPLATES = [
    (
        "Explain {skill} and how you have used it in a real project.",
        [
            ("Explains what {skill} is and why it is used", _kw("{skill_l}")),
            ("Gives a concrete project example", _kw("project", "built", "worked on", "implemented")),
            (
                "Talks about trade-offs or limitations",
                _kw("trade-off", "tradeoff", "downside", "limitation", "instead of"),
            ),
        ],
    ),
    (
        "What are the most common mistakes or performance problems with {skill}, and how do you avoid them?",
        [
            (
                "Names at least one real pitfall in {skill}",
                _kw("{skill_l}", "mistake", "pitfall", "issue", "problem"),
            ),
            ("Explains how to detect it", _kw("monitor", "profil", "log", "metric", "test", "debug")),
            (
                "Explains the fix or prevention",
                _kw("fix", "avoid", "prevent", "cache", "index", "optimi", "best practice"),
            ),
        ],
    ),
    (
        "Walk me through how you would design a small feature using {skill}. What would you watch out for?",
        [
            (
                "Breaks the design into clear components",
                _kw("component", "layer", "service", "module", "api", "step"),
            ),
            ("Uses {skill} correctly in the design", _kw("{skill_l}")),
            ("Covers scale, errors or testing", _kw("scal", "error", "fail", "test", "edge case", "retry")),
        ],
    ),
]

BEHAVIOURAL = [
    "Tell me about a time you faced a difficult problem at work or in a project. How did you solve it?",
    "Describe a situation where you disagreed with a teammate or manager. What did you do?",
    "Tell me about a mistake you made and what you learned from it.",
    "Give an example of a time you had to learn something new very quickly.",
]

SITUATIONAL = [
    "Your deadline is tomorrow and you realise a key part will not be ready. What do you do?",
    "A major customer reports a production issue while your lead is unavailable. How do you handle it?",
    "You get vague requirements from a stakeholder. How do you move forward?",
]

RESUME_GAP = [
    "This role needs {gap}. What is your experience with it, and if limited, how would you ramp up?",
]

STAR_RUBRIC = [
    (
        "Situation: sets the context clearly",
        _kw("when", "situation", "project", "team", "company", "during"),
        0.25,
    ),
    (
        "Task: explains their responsibility",
        _kw("my role", "responsib", "i had to", "task", "goal", "needed to"),
        0.25,
    ),
    (
        "Action: specific steps they took",
        _kw(
            "i decided", "i built", "i led", "i talked", "i took", "i created", "so i", "i spoke", "i planned"
        ),
        0.3,
    ),
    (
        "Result: outcome, ideally with numbers",
        _kw("result", "outcome", "improved", "reduced", "increased", "%", "learned", "delivered"),
        0.2,
    ),
]

SITUATIONAL_RUBRIC = [
    ("Prioritises and assesses impact first", _kw("priorit", "impact", "assess", "first")),
    (
        "Communicates with the right people",
        _kw("communicat", "inform", "update", "stakeholder", "manager", "team", "customer"),
    ),
    (
        "Proposes a concrete plan or fallback",
        _kw("plan", "fallback", "workaround", "rollback", "fix", "scope"),
    ),
]


def _distribute(weights: int) -> list[float]:
    return [round(1 / weights, 2)] * weights


class MockAI:
    """Deterministic rule-based AI for local dev and tests."""

    async def parse_jd(self, jd_text: str) -> dict:
        low = jd_text.lower()
        skills = [name for name, pats in SKILL_CATALOG.items() if any(re.search(p, low) for p in pats)]
        nice: list[str] = []
        for sentence in re.split(r"[.\n]", jd_text):
            s = sentence.lower()
            if "plus" in s or "nice to have" in s or "good to have" in s:
                nice += [n for n, pats in SKILL_CATALOG.items() if any(re.search(p, s) for p in pats)]
        must = [s for s in skills if s not in nice]
        m = ROLE_PATTERN.search(jd_text)
        role = m.group(1).strip() if m else "Candidate"
        return {
            "role": role,
            "seniority": _seniority(jd_text).value,
            "skills": skills or ["Communication", "Problem Solving"],
            "must_haves": must,
            "nice_to_haves": nice,
            "domain": None,
        }

    async def generate_questions(self, parsed: ParsedJD, mix: dict[QuestionType, int]) -> list[dict]:
        out: list[dict] = []
        skills = parsed.must_haves or parsed.skills

        for i in range(mix.get(QuestionType.technical, 0)):
            skill = skills[i % len(skills)]
            text, points = TECH_TEMPLATES[i % len(TECH_TEMPLATES)]
            w = _distribute(len(points))
            out.append(
                {
                    "type": "technical",
                    "skill": skill,
                    "text": text.format(skill=skill),
                    "rubric": {
                        "key_points": [
                            {
                                "point": p.format(skill=skill),
                                "keywords": [k.format(skill_l=skill.lower()) for k in kws],
                                "weight": w[j],
                            }
                            for j, (p, kws) in enumerate(points)
                        ]
                    },
                }
            )

        for i in range(mix.get(QuestionType.behavioural, 0)):
            out.append(
                {
                    "type": "behavioural",
                    "skill": None,
                    "text": BEHAVIOURAL[i % len(BEHAVIOURAL)],
                    "rubric": {
                        "key_points": [{"point": p, "keywords": k, "weight": w} for p, k, w in STAR_RUBRIC]
                    },
                }
            )

        for i in range(mix.get(QuestionType.situational, 0)):
            w = _distribute(len(SITUATIONAL_RUBRIC))
            out.append(
                {
                    "type": "situational",
                    "skill": None,
                    "text": SITUATIONAL[i % len(SITUATIONAL)],
                    "rubric": {
                        "key_points": [
                            {"point": p, "keywords": k, "weight": w[j]}
                            for j, (p, k) in enumerate(SITUATIONAL_RUBRIC)
                        ]
                    },
                }
            )

        gaps = parsed.nice_to_haves or parsed.skills[-1:]
        for i in range(mix.get(QuestionType.resume_gap, 0)):
            gap = gaps[i % len(gaps)]
            out.append(
                {
                    "type": "resume_gap",
                    "skill": gap,
                    "text": RESUME_GAP[0].format(gap=gap),
                    "rubric": {
                        "key_points": [
                            {
                                "point": f"Is honest about their level in {gap}",
                                "keywords": [gap.lower(), "experience", "used", "worked"],
                                "weight": 0.4,
                            },
                            {
                                "point": "Gives a concrete ramp-up plan",
                                "keywords": [
                                    "learn",
                                    "course",
                                    "docs",
                                    "documentation",
                                    "side project",
                                    "practice",
                                    "week",
                                ],
                                "weight": 0.6,
                            },
                        ]
                    },
                }
            )
        return out

    async def transcribe(self, audio_path: str) -> str:
        # No offline STT in the mock. The frontend sends the browser's live transcript instead.
        return ""

    async def evaluate(self, question: str, rubric: Rubric, transcript: str) -> dict:
        text = transcript.lower()
        covered, missing, score = [], [], 0.0
        for kp in rubric.key_points:
            if any(k.lower() in text for k in kp.keywords):
                covered.append(kp.point)
                score += kp.weight
            else:
                missing.append(kp.point)

        total = sum(kp.weight for kp in rubric.key_points) or 1
        score10 = round(10 * score / total)
        verdict = "correct" if score10 >= 7 else "partial" if score10 >= 4 else "incorrect"

        learn_more = [f"Practice: {m}" for m in missing]
        if any(kp.point.startswith("Situation") for kp in rubric.key_points):
            learn_more.append("STAR method: Situation, Task, Action, Result")
        else:
            learn_more.append("Explain each concept with one real project example")
        learn_more.append("Back every claim with one real example and a number")
        return {
            "verdict": verdict,
            "score": score10,
            "covered_points": covered,
            "missing_points": missing,
            "better_answer": "A strong answer would cover: "
            + "; ".join(kp.point for kp in rubric.key_points)
            + ".",
            "learn_more": list(dict.fromkeys(learn_more))[:5],
        }


def get_ai() -> AIClient:
    settings = get_settings()
    provider = settings.ai_provider
    if provider == "mock":
        return MockAI()
    if provider == "openai":
        if not settings.ai_api_key or not settings.ai_api_key.strip():
            raise ValueError("AI_API_KEY is required when AI_PROVIDER=openai.")
        return OpenAIAI(
            api_key=settings.ai_api_key,
            model=settings.openai_model,
            stt_model=settings.openai_stt_model,
            base_url=settings.openai_base_url,
        )
    raise NotImplementedError(
        f"AI provider '{provider}' is not wired yet. Implement AIClient in app/ai/client.py."
    )


__all__ = ["AIClient", "GeneratedQuestion", "MockAI", "OpenAIAI", "RubricPoint", "get_ai"]
