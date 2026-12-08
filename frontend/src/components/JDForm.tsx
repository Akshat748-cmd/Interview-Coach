import { useState } from "react";

const SAMPLE_JD = `We are hiring a Backend Engineer with 3+ years of experience.
You will build REST APIs in Python and FastAPI, use PostgreSQL and Redis,
deploy with Docker on AWS, and work in an agile team. Experience with React is a plus.`;

export function JDForm({
  onStart,
  busy,
  error,
}: {
  onStart: (jd: string, title: string, company: string) => void;
  busy: boolean;
  error: string | null;
}) {
  const [jd, setJd] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const words = jd.trim() ? jd.trim().split(/\s+/).length : 0;

  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        onStart(jd, title, company);
      }}
    >
      <h2>Practice for this job</h2>
      <p className="muted">
        Paste the job description. We'll ask you 10 questions based on it. Answer by speaking, and
        get feedback after every answer.
      </p>

      <div className="row">
        <label>
          Job title <span className="muted">(optional)</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Backend Engineer" />
        </label>
        <label>
          Company <span className="muted">(optional)</span>
          <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme" />
        </label>
      </div>

      <label>
        Job description
        <textarea
          rows={10}
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          placeholder="Paste the full JD here…"
        />
      </label>
      <div className="form-foot">
        <span className="muted">
          {words} words{" "}
          <button type="button" className="link" onClick={() => setJd(SAMPLE_JD)}>
            Use a sample JD
          </button>
        </span>
        <button className="btn btn--primary" disabled={busy || words < 20}>
          {busy ? "Preparing questions…" : "Start mock interview"}
        </button>
      </div>
      {words > 0 && words < 20 && <p className="muted">Add a bit more: at least 20 words.</p>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
