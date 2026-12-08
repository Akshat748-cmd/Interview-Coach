import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PlusCircle, TrendingUp } from "lucide-react";
import { api } from "../api/client";
import type { SessionSummary } from "../api/types";
import { Glass } from "../components/Glass";
import { Orb } from "../components/Orb";
import { SessionStatusPill } from "../components/StatusPill";
import { useAuth } from "../features/auth/AuthContext";
import "./DashboardPage.css";

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function TrendSparkline({ scores }: { scores: number[] }) {
  if (scores.length === 0) {
    return (
      <p className="muted" style={{ fontSize: "var(--text-15)" }}>
        Complete an interview round to see your readiness score trend.
      </p>
    );
  }

  const width = 260;
  const height = 72;
  const pad = 8;
  const step = scores.length > 1 ? (width - pad * 2) / (scores.length - 1) : 0;

  const pts = scores.map((s, idx) => {
    const x = scores.length === 1 ? width / 2 : pad + idx * step;
    const clamped = Math.min(100, Math.max(0, s));
    const y = height - pad - (clamped / 100) * (height - pad * 2);
    return { x, y, s: clamped };
  });

  const polyline = pts.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div>
      <svg
        className="sparkline"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Readiness trend across ${scores.length} completed rounds`}
      >
        <defs>
          <linearGradient id="spark-grad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--sky)" />
            <stop offset="100%" stopColor="var(--sky-mist)" />
          </linearGradient>
        </defs>
        {[pad, height / 2, height - pad].map((yPos, idx) => (
          <line
            key={idx}
            x1={pad}
            x2={width - pad}
            y1={yPos}
            y2={yPos}
            stroke="rgba(15, 23, 42, 0.06)"
            strokeDasharray="3 4"
            strokeWidth="1"
          />
        ))}
        {pts.length > 1 && (
          <polyline
            fill="none"
            stroke="url(#spark-grad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="5" fill="var(--sky)" stroke="#ffffff" strokeWidth="2" />
        ))}
      </svg>
      <p className="muted" style={{ fontSize: "var(--text-13)", marginTop: 8 }}>
        {scores.length === 1
          ? "1 scored round so far — complete another to plot your trend."
          : `Across ${scores.length} scored rounds`}
      </p>
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listSessions(1, 6)
      .then((res) => {
        if (active) setSessions(res.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load recent sessions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const firstName = user?.profile.name?.trim().split(/\s+/)[0];
  const scored = sessions
    .filter((s) => typeof s.readiness_score === "number")
    .map((s) => s.readiness_score as number)
    .reverse();
  const latestScore = scored.length ? scored[scored.length - 1] : null;

  return (
    <div className="dashboard">
      <header className="dash-head">
        <h1>{firstName ? `Welcome back, ${firstName}` : "Welcome back"}</h1>
        <p>Pick a job description and run a focused mock round at your own pace.</p>
      </header>

      <div className="dash-top-grid">
        <Glass variant="panel" className="dash-cta">
          <div className="dash-cta__copy">
            <h2>Start a new interview</h2>
            <p>
              Paste any job description, practise 10 targeted questions out loud, and get instant
              rubric feedback.
            </p>
            <div className="dash-cta__actions">
              <Link to="/app/new" className="btn btn--primary">
                <PlusCircle size={17} strokeWidth={1.75} aria-hidden="true" />
                Start a new interview
              </Link>
            </div>
          </div>
          <Orb size="lg" />
        </Glass>

        <Glass variant="panel" className="dash-trend">
          <div className="dash-trend__head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <TrendingUp size={18} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
              <h2>Readiness trend</h2>
            </div>
            {latestScore !== null && <span className="dash-trend__latest">{latestScore}/100</span>}
          </div>
          <TrendSparkline scores={scored} />
        </Glass>
      </div>

      <section>
        <div className="dash-section-head">
          <h2>Recent sessions</h2>
          {sessions.length > 0 && (
            <Link to="/app/history" className="link-btn">
              View all
            </Link>
          )}
        </div>

        {loading && (
          <Glass variant="card">
            <p className="muted">Loading your recent sessions…</p>
          </Glass>
        )}

        {error && !loading && (
          <Glass variant="card">
            <p className="inline-error" role="alert">
              {error}
            </p>
          </Glass>
        )}

        {!loading && !error && sessions.length === 0 && (
          <Glass variant="panel" className="dash-empty">
            <Orb size="md" />
            <div style={{ flex: 1, minWidth: 220 }}>
              <h3 style={{ fontSize: "var(--text-28)", marginBottom: 6 }}>No practice rounds yet</h3>
              <p className="muted" style={{ marginBottom: 14 }}>
                Your completed and in-progress mock interviews will appear here with scores and
                reports.
              </p>
              <Link to="/app/new" className="btn btn--primary">
                Start your first interview
              </Link>
            </div>
          </Glass>
        )}

        {!loading && !error && sessions.length > 0 && (
          <div className="session-list">
            {sessions.map((s) => (
              <Glass key={s.id} variant="card" interactive className="session-row">
                <div>
                  <div className="session-row__title">{s.job_title || "Mock interview"}</div>
                  <div className="session-row__meta">
                    {s.company && <span>{s.company}</span>}
                    <span>{formatDate(s.started_at)}</span>
                    <span>
                      {s.answered}/{s.total_questions} answered
                    </span>
                  </div>
                </div>

                <div className="session-row__right">
                  <SessionStatusPill status={s.status} />
                  {typeof s.readiness_score === "number" && (
                    <span className="pill pill--sky">{s.readiness_score}/100</span>
                  )}
                  <Link
                    to={
                      s.status === "completed"
                        ? `/app/sessions/${s.id}/report`
                        : `/app/interview/${s.id}`
                    }
                    className="btn btn--sm"
                  >
                    {s.status === "completed" ? "Open report" : "Resume"}
                  </Link>
                </div>
              </Glass>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
