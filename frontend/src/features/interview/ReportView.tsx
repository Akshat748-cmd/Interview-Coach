import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Download, PlusCircle } from "lucide-react";
import { api } from "../../api/client";
import type { Report } from "../../api/types";
import { Glass } from "../../components/Glass";
import { Orb } from "../../components/Orb";
import { ScoreRing } from "../../components/ScoreRing";
import "./ReportView.css";

function scoreColor(score: number | null): string {
  if (score === null) return "var(--violet)";
  if (score >= 70) return "var(--correct)";
  if (score >= 40) return "var(--partial)";
  return "var(--incorrect)";
}

export function ReportView({ initialReport }: { initialReport?: Report }) {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [report, setReport] = useState<Report | null>(initialReport ?? null);
  const [loading, setLoading] = useState(!initialReport);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!sessionId || initialReport) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getReport(sessionId)
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load report.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId, initialReport]);

  if (loading) {
    return (
      <Glass variant="panel" className="thinking-card" role="status" aria-live="polite">
        <Orb size="lg" state="thinking" />
        <h2>Building your readiness report…</h2>
      </Glass>
    );
  }

  if (error || !report) {
    return (
      <Glass variant="panel" style={{ maxWidth: 620 }}>
        <h1 style={{ fontSize: "var(--text-24)", marginBottom: 8 }}>Report unavailable</h1>
        <p className="inline-error" role="alert">
          {error ?? "Could not find this report."}
        </p>
        <div style={{ marginTop: 18 }}>
          <Link to="/app" className="btn btn--primary">
            Back to dashboard
          </Link>
        </div>
      </Glass>
    );
  }

  const score = report.readiness_score ?? 0;

  return (
    <div className="report-page">
      <Glass variant="panel" className="report-hero">
        <div className="report-hero__copy">
          <h1>Your interview readiness report</h1>
          <p>
            {report.answered} of {report.total_questions} questions answered in this round.
          </p>
        </div>

        <ScoreRing
          value={Math.round(score)}
          max={100}
          size={132}
          strokeWidth={10}
          color={scoreColor(report.readiness_score)}
          label={`Readiness score ${report.readiness_score ?? 0} out of 100`}
        />
      </Glass>

      {report.answered === 0 && (
        <Glass variant="card">
          <p className="muted">
            No answers have been reviewed in this session yet. Answer at least one question to
            populate your strengths and practice plan.
          </p>
        </Glass>
      )}

      <div className="report-areas">
        <Glass variant="card" className="area-card">
          <h2>Strong areas</h2>
          {report.strong_areas.length > 0 ? (
            <div className="area-bars">
              {report.strong_areas.map((a) => (
                <div key={a.area}>
                  <div className="area-bar__top">
                    <span>{a.area}</span>
                    <span className="muted">{a.avg_score}/10</span>
                  </div>
                  <div className="area-bar__track">
                    <div
                      className="area-bar__fill area-bar__fill--good"
                      style={{ width: `${Math.min(100, a.avg_score * 10)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ fontSize: "var(--text-14)" }}>
              No standout areas yet — keep practising to push scores to 7+/10.
            </p>
          )}
        </Glass>

        <Glass variant="card" className="area-card">
          <h2>Needs work</h2>
          {report.weak_areas.length > 0 ? (
            <div className="area-bars">
              {report.weak_areas.map((a) => (
                <div key={a.area}>
                  <div className="area-bar__top">
                    <span>{a.area}</span>
                    <span className="muted">{a.avg_score}/10</span>
                  </div>
                  <div className="area-bar__track">
                    <div
                      className="area-bar__fill area-bar__fill--weak"
                      style={{ width: `${Math.min(100, a.avg_score * 10)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ fontSize: "var(--text-14)" }}>
              Nothing scored below 5/10. Solid consistency across topics.
            </p>
          )}
        </Glass>
      </div>

      <Glass variant="panel">
        <h2 style={{ fontSize: "var(--text-24)" }}>Practice plan</h2>
        <p className="muted" style={{ fontSize: "var(--text-14)", marginTop: 4 }}>
          Check off items as you revise them before your next round.
        </p>
        <ul className="plan-checklist">
          {report.practice_plan.map((item, idx) => (
            <li key={`${idx}-${item}`}>
              <label className={`plan-item${checked[idx] ? " plan-item--checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={Boolean(checked[idx])}
                  onChange={(e) => setChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
                />
                <span>{item}</span>
              </label>
            </li>
          ))}
        </ul>
      </Glass>

      <div className="report-actions">
        <button type="button" className="btn" disabled aria-disabled="true">
          <Download size={16} aria-hidden="true" />
          Download PDF
          <span className="pill">Coming soon</span>
        </button>

        <Link to="/app/new" className="btn btn--primary">
          <PlusCircle size={16} aria-hidden="true" />
          Practise again
        </Link>
      </div>
    </div>
  );
}
