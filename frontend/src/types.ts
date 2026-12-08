// Mirrors backend app/schemas.py

export type QuestionType = "technical" | "behavioural" | "situational" | "resume_gap";
export type Verdict = "correct" | "partial" | "incorrect";

export interface ParsedJD {
  role: string;
  seniority: string;
  skills: string[];
  must_haves: string[];
  nice_to_haves: string[];
  domain: string | null;
}

export interface Question {
  id: string;
  order: number;
  type: QuestionType;
  skill: string | null;
  text: string;
}

export interface Session {
  id: string;
  status: string;
  job_title: string | null;
  company: string | null;
  parsed_jd: ParsedJD;
  questions: Question[];
}

export interface AnswerReview {
  verdict: Verdict;
  score: number;
  covered_points: string[];
  missing_points: string[];
  better_answer: string;
  learn_more: string[];
}

export interface Answer {
  id: string;
  question_id: string;
  status: "processing" | "done" | "failed";
  transcript: string | null;
  verdict: Verdict | null;
  score: number | null;
  review: AnswerReview | null;
  error: string | null;
}

export interface AreaScore {
  area: string;
  avg_score: number;
}

export interface Report {
  session_id: string;
  answered: number;
  total_questions: number;
  readiness_score: number | null;
  strong_areas: AreaScore[];
  weak_areas: AreaScore[];
  practice_plan: string[];
}
