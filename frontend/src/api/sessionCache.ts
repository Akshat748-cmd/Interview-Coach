import type { Report, Session, SessionSummary } from "./types";

const PREFIX = "ic_sessions_v1:";

let activeUserId: string | null = null;

export function setSessionCacheUser(userId: string | null) {
  activeUserId = userId;
}

function readList(): SessionSummary[] {
  if (!activeUserId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${activeUserId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SessionSummary[]) : [];
  } catch {
    return [];
  }
}

function writeList(items: SessionSummary[]) {
  if (!activeUserId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${PREFIX}${activeUserId}`, JSON.stringify(items.slice(0, 100)));
  } catch {
    /* ignore quota errors */
  }
}

export function upsertCachedSession(session: Session) {
  const list = readList();
  const existing = list.find((item) => item.id === session.id);
  const entry: SessionSummary = {
    id: session.id,
    status: session.status,
    job_title: session.job_title ?? session.parsed_jd.role,
    company: session.company,
    started_at: existing?.started_at ?? new Date().toISOString(),
    answered: existing?.answered ?? 0,
    total_questions: session.questions.length,
    readiness_score: existing?.readiness_score ?? null,
  };
  writeList([entry, ...list.filter((item) => item.id !== session.id)]);
}

export function updateCachedSessionFromReport(report: Report) {
  const list = readList();
  const next = list.map((item) =>
    item.id === report.session_id
      ? {
          ...item,
          answered: report.answered,
          total_questions: report.total_questions,
          readiness_score: report.readiness_score,
          status: report.answered >= report.total_questions ? "completed" : item.status,
        }
      : item,
  );
  writeList(next);
}

export function updateCachedAnswerProgress(sessionId: string, answeredCount: number, totalQuestions?: number) {
  const list = readList();
  const next = list.map((item) =>
    item.id === sessionId
      ? {
          ...item,
          answered: Math.max(item.answered, answeredCount),
          total_questions: totalQuestions ?? item.total_questions,
        }
      : item,
  );
  writeList(next);
}

export function getCachedSessions(): SessionSummary[] {
  return readList();
}

export function mergeServerSessions(items: SessionSummary[]) {
  if (!activeUserId) return;
  const byId = new Map<string, SessionSummary>();
  for (const item of readList()) byId.set(item.id, item);
  for (const item of items) byId.set(item.id, item);
  const sorted = [...byId.values()].sort(
    (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime(),
  );
  writeList(sorted);
}
