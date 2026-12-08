import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Check, CheckCircle2, Circle, Eye, EyeOff, MailCheck } from "lucide-react";
import { ApiError, auth } from "../../api/client";
import type { OAuthProviders } from "../../api/types";
import { Glass } from "../../components/Glass";
import { Orb } from "../../components/Orb";
import { TurnstileWidget, getTurnstileSiteKey } from "../../components/TurnstileWidget";
import { useAuth } from "./AuthContext";
import "./AuthPages.css";

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Use at least 8 characters";
  if (!/\d/.test(pw)) return "Add at least one number";
  return null;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

const LOGIN_QUERY_ERRORS: Record<string, string> = {
  email_unverified_at_provider:
    "Your email is not verified with that sign-in provider. Verify it there or log in with email and password.",
  account_blocked: "This account is blocked. Contact support.",
  sso_session_missing: "Could not complete single sign-on. Please try again.",
};

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.76 0 5.08-.91 6.77-2.47l-3.3-2.56c-.91.61-2.08.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H2.85v2.64A10.22 10.22 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.26 13.73a6.13 6.13 0 0 1 0-3.9V7.19H2.85a10.22 10.22 0 0 0 0 9.18l3.41-2.64Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.61c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 2.57 14.76 1.56 12 1.56a10.22 10.22 0 0 0-9.15 5.63l3.41 2.64c.81-2.42 3.07-4.22 5.74-4.22Z"
      />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="4" fill="#0A66C2" />
      <path
        fill="#FFFFFF"
        d="M7.6 9.8h2.2v7.1H7.6V9.8Zm1.1-3.5a1.28 1.28 0 1 1 0 2.56 1.28 1.28 0 0 1 0-2.56Zm2.9 3.5h2.1v.97h.03c.29-.55 1.01-1.13 2.08-1.13 2.22 0 2.63 1.46 2.63 3.36v3.9h-2.2v-3.46c0-.83-.02-1.89-1.15-1.89-1.15 0-1.33.9-1.33 1.83v3.52h-2.16V9.8Z"
      />
    </svg>
  );
}

function FormField({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
  describedBy,
  showPasswordToggle,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  describedBy?: string;
  showPasswordToggle?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const inputType = showPasswordToggle ? (visible ? "text" : "password") : type;

  return (
    <div className="field-group">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="field-wrap">
        <input
          id={id}
          className={`field-input${showPasswordToggle ? " field-input--with-toggle" : ""}`}
          type={inputType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          aria-describedby={describedBy}
        />
        {showPasswordToggle && (
          <button
            type="button"
            className="field-toggle"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? (
              <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function useOAuthProviders(): OAuthProviders {
  const [providers, setProviders] = useState<OAuthProviders>({ google: false, linkedin: false });

  useEffect(() => {
    let active = true;
    auth.providers().then((p) => {
      if (active) setProviders(p);
    });
    return () => {
      active = false;
    };
  }, []);

  return providers;
}

function SsoButtons() {
  const providers = useOAuthProviders();

  function startSso(provider: "google" | "linkedin") {
    window.location.assign(auth.oauthStartUrl(provider));
  }

  return (
    <>
      <div className="auth-divider">or</div>
      <div className="sso-stack">
        <button
          type="button"
          className="btn sso-btn"
          disabled={!providers.google}
          aria-disabled={!providers.google}
          onClick={() => startSso("google")}
        >
          <span className="sso-btn__left">
            <GoogleIcon />
            Continue with Google
          </span>
          {!providers.google && <span className="pill">Coming soon</span>}
        </button>
        <button
          type="button"
          className="btn sso-btn"
          disabled={!providers.linkedin}
          aria-disabled={!providers.linkedin}
          onClick={() => startSso("linkedin")}
        >
          <span className="sso-btn__left">
            <LinkedInIcon />
            Continue with LinkedIn
          </span>
          {!providers.linkedin && <span className="pill">Coming soon</span>}
        </button>
      </div>
    </>
  );
}

function AuthSplitLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-split">
      <Glass as="aside" variant="panel" className="auth-aside">
        <Link to="/" className="auth-aside__brand">
          <Orb size="sm" />
          <span>Interview Coach</span>
        </Link>

        <div className="auth-aside__center">
          <Orb size="lg" />
          <h2 className="auth-aside__title">Rehearse the role before the real call.</h2>
          <ul className="auth-benefits">
            <li>
              <CheckCircle2 size={18} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
              <span>10 role-specific questions generated directly from your JD</span>
            </li>
            <li>
              <CheckCircle2 size={18} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
              <span>Instant feedback after every spoken English or Hinglish answer</span>
            </li>
            <li>
              <CheckCircle2 size={18} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
              <span>Private by default — recordings auto-delete after 90 days</span>
            </li>
          </ul>
        </div>

        <p className="muted" style={{ fontSize: "var(--text-13)" }}>
          Need help? <a href="mailto:support@interviewcoach.in">support@interviewcoach.in</a>
        </p>
      </Glass>

      <div className="auth-form-card">
        <Link to="/" className="auth-mobile-brand">
          <Orb size="sm" />
          <span>Interview Coach</span>
        </Link>
        <h1 className="auth-card__title">{title}</h1>
        {subtitle && <p className="auth-card__sub">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

function PasswordRules({ password, id }: { password: string; id: string }) {
  const hasLen = password.length >= 8;
  const hasDigit = /\d/.test(password);

  return (
    <div id={id} className="pw-rules" aria-live="polite">
      <span className={`pw-rule${hasLen ? " pw-rule--ok" : ""}`}>
        {hasLen ? (
          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Circle size={12} strokeWidth={1.75} aria-hidden="true" />
        )}
        At least 8 characters
      </span>
      <span className={`pw-rule${hasDigit ? " pw-rule--ok" : ""}`}>
        {hasDigit ? (
          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Circle size={12} strokeWidth={1.75} aria-hidden="true" />
        )}
        At least one number
      </span>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [params] = useSearchParams();
  const queryError = params.get("error");
  const queryErrorMsg = queryError
    ? LOGIN_QUERY_ERRORS[queryError] ?? "Single sign-on could not be completed. Please try again."
    : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setUnverified(false);
    setResent(false);
    try {
      await login(email, password);
      nav(loc.state?.from ?? "/app", { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "account_locked") {
        setError(err.message || "Too many failed attempts. Please wait 15 minutes and try again.");
      } else {
        setError(msg(err));
      }
      setUnverified(err instanceof ApiError && err.code === "email_not_verified");
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setResending(true);
    try {
      await auth.resendVerification(email);
      setResent(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setResending(false);
    }
  }

  const shownError = error ?? queryErrorMsg;

  return (
    <AuthSplitLayout title="Log in" subtitle="Pick up your mock interviews where you left off.">
      <form className="auth-form" onSubmit={submit}>
        <FormField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="priya@example.com"
          autoComplete="email"
          required
        />
        <FormField
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="Enter your password"
          autoComplete="current-password"
          required
          showPasswordToggle
        />

        {shownError && (
          <p className="inline-error" role="alert">
            {shownError}
          </p>
        )}

        {unverified && (
          <button
            type="button"
            className="link-btn"
            disabled={resending || resent}
            onClick={handleResend}
          >
            {resent
              ? "Verification email sent"
              : resending
                ? "Sending verification email…"
                : "Resend verification email"}
          </button>
        )}

        <div className="auth-actions">
          <Link to="/forgot-password" className="link-btn">
            Forgot password?
          </Link>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </button>
        </div>
      </form>

      <SsoButtons />

      <p className="auth-foot">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </AuthSplitLayout>
  );
}

export function RegisterPage({ turnstileSiteKey }: { turnstileSiteKey?: string }) {
  const effectiveSiteKey = turnstileSiteKey ?? getTurnstileSiteKey();
  const hasTurnstile = Boolean(effectiveSiteKey);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [recording, setRecording] = useState(true);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const hintId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.register({
        email,
        password,
        name,
        accept_terms: terms,
        consent_recording: recording,
        ...(hasTurnstile ? { captcha_token: captchaToken } : {}),
      });
      setDone(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    setError(null);
    try {
      await auth.resendVerification(email);
      setResent(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setResending(false);
    }
  }

  if (done) {
    return (
      <AuthSplitLayout title="Check your email" subtitle="One quick step before your first round.">
        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <MailCheck size={24} strokeWidth={1.75} color="var(--correct)" aria-hidden="true" />
            <p style={{ fontSize: "var(--text-15)", color: "var(--ink-soft)" }}>
              We sent a verification link to <strong style={{ color: "var(--ink)" }}>{email}</strong>.
              Open it to activate your account.
            </p>
          </div>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="auth-actions">
            <button
              type="button"
              className="btn btn--sm"
              disabled={resending || resent}
              onClick={resend}
            >
              {resent ? "Email resent" : resending ? "Resending…" : "Resend email"}
            </button>
            <Link to="/login" className="btn btn--primary">
              Go to login
            </Link>
          </div>
        </div>
      </AuthSplitLayout>
    );
  }

  return (
    <AuthSplitLayout
      title="Create your account"
      subtitle="Start practising for your target role in minutes."
    >
      <form className="auth-form" onSubmit={submit}>
        <FormField
          label="Name"
          value={name}
          onChange={setName}
          placeholder="Priya Sharma"
          autoComplete="name"
        />
        <FormField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="priya@example.com"
          autoComplete="email"
          required
        />
        <FormField
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="Create a password"
          autoComplete="new-password"
          required
          describedBy={hintId}
          showPasswordToggle
        />

        <PasswordRules password={password} id={hintId} />

        <label className="auth-check">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>
            I accept the <Link to="/terms">Terms</Link> and{" "}
            <Link to="/privacy">Privacy Policy</Link>
          </span>
        </label>

        <label className="auth-check">
          <input
            type="checkbox"
            checked={recording}
            onChange={(e) => setRecording(e.target.checked)}
          />
          <span>Save my voice recordings so I can replay them (deleted after 90 days)</span>
        </label>

        {hasTurnstile && (
          <TurnstileWidget siteKey={effectiveSiteKey} onToken={setCaptchaToken} />
        )}

        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}

        <div className="auth-actions">
          <span />
          <button
            type="submit"
            className="btn btn--primary"
            disabled={
              busy || !terms || !email || !!passwordProblem(password) || (hasTurnstile && !captchaToken)
            }
          >
            {busy ? "Creating…" : "Create account"}
          </button>
        </div>
      </form>

      <SsoButtons />

      <p className="auth-foot">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthSplitLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"working" | "ok" | "error">("working");
  const [error, setError] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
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
    <AuthSplitLayout title="Email verification">
      {state === "working" && <p className="muted">Verifying your link…</p>}
      {state === "ok" && (
        <div style={{ display: "grid", gap: 16 }}>
          <p className="muted">Your email is verified. You can log in now.</p>
          <div>
            <Link to="/login" className="btn btn--primary">
              Log in
            </Link>
          </div>
        </div>
      )}
      {state === "error" && (
        <div style={{ display: "grid", gap: 16 }}>
          <p className="inline-error" role="alert">
            {error}
          </p>
          <div>
            <Link to="/login" className="btn">
              Back to login
            </Link>
          </div>
        </div>
      )}
    </AuthSplitLayout>
  );
}

export function ForgotPasswordPage({ turnstileSiteKey }: { turnstileSiteKey?: string }) {
  const effectiveSiteKey = turnstileSiteKey ?? getTurnstileSiteKey();
  const hasTurnstile = Boolean(effectiveSiteKey);

  const [email, setEmail] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.forgotPassword(email, hasTurnstile ? captchaToken : undefined);
      setSent(true);
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Reset your password"
      subtitle="Enter the email you registered with and we will send a reset link."
    >
      {sent ? (
        <div style={{ display: "grid", gap: 16 }}>
          <p className="muted">
            If an account exists for <strong style={{ color: "var(--ink)" }}>{email}</strong>, a
            reset link is on its way.
          </p>
          <div>
            <Link to="/login" className="btn">
              Back to login
            </Link>
          </div>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <FormField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="priya@example.com"
            autoComplete="email"
            required
          />
          {hasTurnstile && (
            <TurnstileWidget siteKey={effectiveSiteKey} onToken={setCaptchaToken} />
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="auth-actions">
            <Link to="/login" className="link-btn">
              Back to login
            </Link>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={busy || (hasTurnstile && !captchaToken)}
            >
              {busy ? "Sending…" : "Send reset link"}
            </button>
          </div>
        </form>
      )}
    </AuthSplitLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.resetPassword(params.get("token") ?? "", password);
      nav("/login", { replace: true });
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitLayout title="Choose a new password">
      <form className="auth-form" onSubmit={submit}>
        <FormField
          label="New password"
          value={password}
          onChange={setPassword}
          placeholder="Create a new password"
          autoComplete="new-password"
          required
          describedBy={hintId}
          showPasswordToggle
        />
        <PasswordRules password={password} id={hintId} />
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-actions">
          <Link to="/login" className="link-btn">
            Back to login
          </Link>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={busy || !password || !!passwordProblem(password)}
          >
            {busy ? "Saving…" : "Save password"}
          </button>
        </div>
      </form>
    </AuthSplitLayout>
  );
}

export function AuthCallbackPage() {
  const { refresh } = useAuth();
  const nav = useNavigate();
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    refresh()
      .then((u) => {
        if (!u) {
          nav("/login?error=sso_session_missing", { replace: true });
        } else if (u.terms_accepted === false) {
          nav("/welcome/consent", { replace: true });
        } else {
          nav("/app", { replace: true });
        }
      })
      .catch(() => {
        nav("/login?error=sso_session_missing", { replace: true });
      });
  }, [refresh, nav]);

  return (
    <AuthSplitLayout title="Signing you in" subtitle="Restoring your session…">
      <p className="muted" role="status" aria-live="polite">
        Finishing sign-in…
      </p>
    </AuthSplitLayout>
  );
}

export function WelcomeConsentPage() {
  const { user, saveConsents } = useAuth();
  const nav = useNavigate();
  const [terms, setTerms] = useState(false);
  const [recording, setRecording] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.terms_accepted) {
      nav("/app", { replace: true });
    }
  }, [user, nav]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveConsents(terms, recording);
      nav("/app", { replace: true });
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitLayout
      title="One quick step"
      subtitle="Confirm our terms and recording preference before your first mock interview."
    >
      <form className="auth-form" onSubmit={submit}>
        <label className="auth-check">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>
            I accept the <Link to="/terms">Terms</Link> and{" "}
            <Link to="/privacy">Privacy Policy</Link>
          </span>
        </label>

        <label className="auth-check">
          <input
            type="checkbox"
            checked={recording}
            onChange={(e) => setRecording(e.target.checked)}
          />
          <span>Save my voice recordings so I can replay them (deleted after 90 days)</span>
        </label>

        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}

        <div className="auth-actions">
          <span />
          <button type="submit" className="btn btn--primary" disabled={busy || !terms}>
            {busy ? "Saving…" : "Continue"}
          </button>
        </div>
      </form>
    </AuthSplitLayout>
  );
}
