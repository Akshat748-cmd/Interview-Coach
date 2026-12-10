from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field

# ---------- AI contracts ----------


class Seniority(StrEnum):
    intern = "intern"
    junior = "junior"
    mid = "mid"
    senior = "senior"
    lead = "lead"


class ParsedJD(BaseModel):
    role: str
    seniority: Seniority
    skills: list[str] = Field(min_length=1)
    must_haves: list[str] = []
    nice_to_haves: list[str] = []
    domain: str | None = None


class QuestionType(StrEnum):
    technical = "technical"
    behavioural = "behavioural"
    situational = "situational"
    resume_gap = "resume_gap"


class RubricPoint(BaseModel):
    point: str
    keywords: list[str] = Field(min_length=1)
    weight: float = Field(gt=0, le=1)


class Rubric(BaseModel):
    key_points: list[RubricPoint] = Field(min_length=1)


class GeneratedQuestion(BaseModel):
    type: QuestionType
    skill: str | None = None
    text: str = Field(min_length=10)
    rubric: Rubric


class Verdict(StrEnum):
    correct = "correct"
    partial = "partial"
    incorrect = "incorrect"


class AnswerReview(BaseModel):
    """Evaluator output contract, shared with the frontend (test T9)."""

    verdict: Verdict
    score: int = Field(ge=0, le=10)
    covered_points: list[str]
    missing_points: list[str]
    better_answer: str = Field(min_length=1)
    learn_more: list[str] = Field(min_length=2)


# ---------- API ----------


class SessionCreate(BaseModel):
    jd_text: str
    title: str | None = None
    company: str | None = None


class QuestionOut(BaseModel):
    id: str
    order: int
    type: QuestionType
    skill: str | None
    text: str


class SessionSummary(BaseModel):
    id: str
    status: str
    job_title: str | None
    company: str | None
    started_at: datetime
    answered: int
    total_questions: int
    readiness_score: float | None


class SessionPage(BaseModel):
    items: list[SessionSummary]
    page: int
    size: int
    total: int


class SessionOut(BaseModel):
    id: str
    status: str
    job_title: str | None
    company: str | None
    parsed_jd: ParsedJD
    questions: list[QuestionOut]


class AnswerOut(BaseModel):
    id: str
    question_id: str
    status: str
    transcript: str | None
    verdict: Verdict | None
    score: int | None
    review: AnswerReview | None
    error: str | None


class AreaScore(BaseModel):
    area: str
    avg_score: float


class ReportOut(BaseModel):
    session_id: str
    answered: int
    total_questions: int
    readiness_score: float | None  # 0-100
    strong_areas: list[AreaScore]
    weak_areas: list[AreaScore]
    practice_plan: list[str]
