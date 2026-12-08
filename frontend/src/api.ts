import type { Answer, Report, Session } from "./types";

const BASE = import.meta.env.VITE_API_URL ?? "/api";

function userId(): string {
  // MVP: one anonymous id per browser. Replace with real auth (JWT) later.
  try {
    let id = localStorage.getItem("ic_user_id");
    if (!id) {
      id = crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem("ic_user_id", id);
    }
    return id;
  } catch {
    return "demo-user";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "X-User-Id": userId(), ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  createSession: (jd_text: string, title?: string, company?: string) =>
    request<Session>("/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jd_text, title: title || null, company: company || null }),
    }),

  submitAnswer: (args: {
    questionId: string;
    transcript: string;
    audio: Blob | null;
    durationSec: number | null;
  }) => {
    const form = new FormData();
    form.append("question_id", args.questionId);
    if (args.transcript.trim()) form.append("transcript", args.transcript.trim());
    if (args.durationSec != null) form.append("duration_sec", String(args.durationSec));
    if (args.audio) {
      const type = args.audio.type.split(";")[0] || "audio/webm";
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      form.append("audio", new File([args.audio], `answer.${ext}`, { type }));
    }
    return request<Answer>("/answers", { method: "POST", body: form });
  },

  getAnswer: (id: string) => request<Answer>(`/answers/${id}`),

  /** Poll until the review is ready (or failed). */
  async waitForReview(id: string, timeoutMs = 30_000): Promise<Answer> {
    const start = Date.now();
    for (;;) {
      const a = await api.getAnswer(id);
      if (a.status !== "processing") return a;
      if (Date.now() - start > timeoutMs) throw new Error("Review is taking too long. Try again.");
      await new Promise((r) => setTimeout(r, 1000));
    }
  },

  getReport: (sessionId: string) => request<Report>(`/sessions/${sessionId}/report`),
};
