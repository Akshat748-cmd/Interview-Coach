import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, auth } from "../api";
import { useAuth } from "./AuthContext";

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Use at least 8 characters";
  if (!/\d/.test(pw)) return "Add at least one number";
  return null;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card auth">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setUnverified(false);
    try {
      await login(email, password);
      nav(loc.state?.from ?? "/", { replace: true });
    } catch (err) {
      setError(msg(err));
      setUnverified(err instanceof ApiError && err.code === "email_not_verified");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Log in">
      <form onSubmit={submit}>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {unverified && (
          <button
            type="button"
            className="link"
            disabled={resent}
            onClick={async () => {
              await auth.resendVerification(email);
              setResent(true);
            }}
          >
            {resent ? "Verification email sent" : "Resend verification email"}
          </button>
        )}
        <div className="form-foot">
          <Link to="/forgot-password" className="link">
            Forgot password?
          </Link>
          <button className="btn btn--primary" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </button>
        </div>
      </form>
      <p className="muted center">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </AuthCard>
  );
}

export function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [recording, setRecording] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const pwIssue = password ? passwordProblem(password) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.register({ email, password, name, accept_terms: terms, consent_recording: recording });
      setDone(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthCard title="Check your email">
        <p>
          We sent a verification link to <b>{email}</b>. Open it to activate your account, then log in.
        </p>
        <p className="muted">Local dev: the link is printed in the backend console.</p>
        <Link to="/login" className="btn btn--primary">
          Go to login
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Create your account">
      <form onSubmit={submit}>
        <label>
          Name
          <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="pw-hint"
          />
        </label>
        <p id="pw-hint" className={pwIssue ? "error" : "muted"}>
          {pwIssue ?? "At least 8 characters, including a number."}
        </p>
        <label className="check">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>
            I accept the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={recording} onChange={(e) => setRecording(e.target.checked)} />
          <span>Save my voice recordings so I can replay them (deleted after 90 days)</span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-foot">
          <span />
          <button className="btn btn--primary" disabled={busy || !terms || !email || !!passwordProblem(password)}>
            {busy ? "Creating…" : "Create account"}
          </button>
        </div>
      </form>
      <p className="muted center">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"working" | "ok" | "error">("working");
  const [error, setError] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return; // StrictMode runs effects twice in dev
    sent.current = true;
    auth
      .verifyEmail(params.get("token") ?? "")
      .then(() => setState("ok"))
      .catch((e) => {
        setError(msg(e));
        setState("error");
      });
  }, [params]);

  return (
    <AuthCard title="Email verification">
      {state === "working" && <p className="muted">Verifying…</p>}
      {state === "ok" && (
        <>
          <p>Your email is verified. You can log in now.</p>
          <Link to="/login" className="btn btn--primary">
            Log in
          </Link>
        </>
      )}
      {state === "error" && <p className="error">{error}</p>}
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <AuthCard title="Reset your password">
      {sent ? (
        <p>If an account exists for {email}, a reset link is on its way.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            await auth.forgotPassword(email).finally(() => setBusy(false));
            setSent(true);
          }}
        >
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div className="form-foot">
            <Link to="/login" className="link">
              Back to login
            </Link>
            <button className="btn btn--primary" disabled={busy}>
              Send reset link
            </button>
          </div>
        </form>
      )}
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const issue = password ? passwordProblem(password) : null;

  return (
    <AuthCard title="Choose a new password">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await auth.resetPassword(params.get("token") ?? "", password);
            nav("/login", { replace: true });
          } catch (err) {
            setError(msg(err));
          }
        }}
      >
        <label>
          New password
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {issue && <p className="error">{issue}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-foot">
          <span />
          <button className="btn btn--primary" disabled={!password || !!issue}>
            Save password
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
