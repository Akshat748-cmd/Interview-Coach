import type {
  Answer,
  ExtractedJD,
  OAuthProviders,
  Profile,
  Report,
  Session,
  SessionPage,
  TokenResponse,
  User,
} from "./types";

const BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

/* Access token lives in memory only (never localStorage, so XSS can't read a long-lived
   token). The refresh token is an httpOnly cookie the browser sends to /auth/* by itself. */
let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;

export function setAccessToken(t: string | null) {
  accessToken = t;
}

export function onExpired(fn: () => void) {
  onSessionExpired = fn;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    if (body?.error) {
      const { code, message, details } = body.error;
      const first = Array.isArray(details) && details[0]?.message ? `${details[0].message}` : message;
      return new ApiError(res.status, code, res.status === 422 ? first : message, details);
    }
  } catch {
    /* not json */
  }
  return new ApiError(res.status, "error", `${res.status} ${res.statusText}`);
}

let refreshing: Promise<boolean> | null = null;

/* Cross-tab coordination.
   - Web Locks: only one tab calls /auth/refresh at a time. The refresh cookie is shared by all
     tabs, so the next tab in line already sends the newly rotated token and never trips the
     server's reuse detection. (The server also allows a short grace window for browsers
     without Web Locks.)
   - BroadcastChannel: logging out in one tab logs out every tab. */
const REFRESH_LOCK = "ic-auth-refresh";
const channel: BroadcastChannel | null =
  typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ic-auth") : null;
let onRemoteLogout: (() => void) | null = null;

channel?.addEventListener("message", (e: MessageEvent) => {
  if (e.data?.type === "logout") {
    setAccessToken(null);
    onRemoteLogout?.();
  }
});

export function onLogoutInAnotherTab(fn: () => void) {
  onRemoteLogout = fn;
}

async function callRefresh(): Promise<TokenResponse | null> {
  const res = await fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "include" });
  if (!res.ok) {
    setAccessToken(null);
    return null;
  }
  const data = (await res.json()) as TokenResponse;
  setAccessToken(data.access_token);
  return data;
}

export async function refreshSession(): Promise<TokenResponse | null> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks?.request) {
    return locks.request(REFRESH_LOCK, () => callRefresh());
  }
  return callRefresh();
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { ...((init.headers as Record<string, string>) ?? {}) };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: "include" });

  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    refreshing ??= refreshSession()
      .then((d) => d !== null)
      .finally(() => (refreshing = null));
    if (await refreshing) return request<T>(path, init, false);
    onSessionExpired?.();
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const auth = {
  providers: async (): Promise<OAuthProviders> => {
    try {
      return await request<OAuthProviders>("/auth/providers");
    } catch {
      return { google: false, linkedin: false };
    }
  },

  oauthStartUrl: (provider: "google" | "linkedin") => `${BASE}/auth/${provider}/start`,

  register: (b: {
    email: string;
    password: string;
    name: string;
    accept_terms: boolean;
    consent_recording: boolean;
    captcha_token?: string | null;
  }) => request<User>("/auth/register", json(b)),

  verifyEmail: (token: string) => request<{ status: string }>("/auth/verify-email", json({ token })),

  resendVerification: (email: string) => request("/auth/resend-verification", json({ email })),

  async login(email: string, password: string) {
    const data = await request<TokenResponse>("/auth/login", json({ email, password }));
    setAccessToken(data.access_token);
    return data;
  },

  async logout() {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      channel?.postMessage({ type: "logout" });
    }
  },

  forgotPassword: (email: string, captcha_token?: string | null) =>
    request("/auth/forgot-password", json(captcha_token ? { email, captcha_token } : { email })),

  resetPassword: (token: string, password: string) =>
    request("/auth/reset-password", json({ token, password })),

  me: () => request<User>("/me"),

  updateProfile: (patch: Partial<Profile>) =>
    request<User>("/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),

  saveConsents: (accept_terms: boolean, consent_recording: boolean) =>
    request<User>("/me/consents", json({ accept_terms, consent_recording })),
};

export const api = {
  extractJd: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ExtractedJD>("/jobs/extract", { method: "POST", body: form });
  },

  listSessions: (page = 1, size = 10) => request<SessionPage>(`/sessions?page=${page}&size=${size}`),

  createSession: (jd_text: string, title?: string, company?: string) =>
    request<Session>("/sessions", json({ jd_text, title: title || null, company: company || null })),

  getSession: (sessionId: string) => request<Session>(`/sessions/${sessionId}`),

  getSessionAnswers: (sessionId: string) => request<Answer[]>(`/sessions/${sessionId}/answers`),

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
