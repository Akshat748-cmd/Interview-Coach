import type { Report } from "../types";

export function ReportView({ report, onRestart }: { report: Report; onRestart: () => void }) {
  const score = report.readiness_score ?? 0;
  const level = score >= 70 ? "good" : score >= 40 ? "mid" : "low";

  return (
    <div className="card">
      <h2>Your interview report</h2>
      <div className={`score score--${level}`}>
        <div className="score__num">{report.readiness_score ?? "–"}</div>
        <div>
          <div className="score__label">Readiness score (out of 100)</div>
          <div className="muted">
            {report.answered} of {report.total_questions} questions answered
          </div>
        </div>
      </div>

      <div className="row">
        <div>
          <h4>Strong areas</h4>
          {report.strong_areas.length ? (
            <ul className="list list--good">
              {report.strong_areas.map((a) => (
                <li key={a.area}>
                  {a.area} <span className="muted">({a.avg_score}/10)</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None yet. Keep practising.</p>
          )}
        </div>
        <div>
          <h4>Needs work</h4>
          {report.weak_areas.length ? (
            <ul className="list list--bad">
              {report.weak_areas.map((a) => (
                <li key={a.area}>
                  {a.area} <span className="muted">({a.avg_score}/10)</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing weak. Nice work.</p>
          )}
        </div>
      </div>

      <h4>Practice plan</h4>
      <ol className="plan">
        {report.practice_plan.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>

      <div className="form-foot">
        <span />
        <button className="btn btn--primary" onClick={onRestart}>
          Practice another job
        </button>
      </div>
    </div>
  );
}
