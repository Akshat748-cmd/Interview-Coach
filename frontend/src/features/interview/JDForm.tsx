import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, Upload } from "lucide-react";
import { ApiError, api } from "../../api/client";
import { Glass } from "../../components/Glass";
import { Orb } from "../../components/Orb";
import "./JDForm.css";

const SAMPLE_JD = `We are hiring a Backend Engineer with 3+ years of experience.
You will build REST APIs in Python and FastAPI, use PostgreSQL and Redis,
deploy with Docker on AWS, and work in an agile team. Experience with React is a plus.`;

const LOADING_MESSAGES = [
  "Reading the job description",
  "Picking the skills that matter",
  "Writing your questions",
];

export function JDForm() {
  const nav = useNavigate();
  const [jd, setJd] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [msgIndex, setMsgIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const companyId = useId();
  const jdId = useId();

  const words = jd.trim() ? jd.trim().split(/\s+/).length : 0;

  useEffect(() => {
    if (!busy) {
      setMsgIndex(0);
      return;
    }
    const id = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, [busy]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setExtracting(true);
    setError(null);
    try {
      const extracted = await api.extractJd(file);
      setJd(extracted.text);
    } catch (err) {
      if (err instanceof ApiError && err.code === "consent_required") {
        nav("/welcome/consent", { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not extract text from that file.");
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files?.[0]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await api.createSession(jd, title, company);
      nav(`/app/interview/${session.id}`, { state: { session } });
    } catch (err) {
      if (err instanceof ApiError && err.code === "consent_required") {
        nav("/welcome/consent", { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not generate questions.");
      setBusy(false);
    }
  }

  return (
    <div className="jd-page">
      <header className="jd-header">
        <h1>New mock interview</h1>
        <p>
          Upload or paste the job description below. We will generate 10 role-specific questions
          with rubrics.
        </p>
      </header>

      <Glass variant="panel">
        {busy ? (
          <div className="jd-loading" role="status" aria-live="polite">
            <Orb size="xl" state="thinking" />
            <h2>{LOADING_MESSAGES[msgIndex]}</h2>
            <p className="muted">This usually takes just a few seconds.</p>
          </div>
        ) : (
          <form className="jd-form" onSubmit={submit}>
            <div className="jd-row">
              <label htmlFor={titleId} className="jd-field">
                <span>
                  Job title <span className="muted">(optional)</span>
                </span>
                <input
                  id={titleId}
                  className="jd-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Backend Engineer"
                />
              </label>

              <label htmlFor={companyId} className="jd-field">
                <span>
                  Company <span className="muted">(optional)</span>
                </span>
                <input
                  id={companyId}
                  className="jd-input"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Acme"
                />
              </label>
            </div>

            <div
              className={`jd-dropzone${dragging ? " jd-dropzone--active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <div className="jd-dropzone__info">
                <Upload size={18} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
                <div>
                  <strong>{extracting ? "Extracting text from JD…" : "Upload a JD file"}</strong>
                  <span className="jd-dropzone__sub">
                    Drag and drop PDF, DOCX, or TXT (max 5 MB) to pre-fill below
                  </span>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                aria-label="Upload job description file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
              <button
                type="button"
                className="btn btn--sm"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
              >
                {extracting ? "Reading file…" : "Choose file"}
              </button>
            </div>

            <label htmlFor={jdId} className="jd-field">
              <span>Job description</span>
              <textarea
                id={jdId}
                className="jd-textarea"
                value={jd}
                onChange={(e) => setJd(e.target.value)}
                placeholder="Paste the full job description here (at least 20 words)…"
              />
            </label>

            {words > 0 && words < 20 && (
              <p className="muted" style={{ fontSize: "var(--text-15)" }}>
                Add {20 - words} more {20 - words === 1 ? "word" : "words"} so we have enough signal
                to tailor questions.
              </p>
            )}

            {error && (
              <p className="inline-error" role="alert">
                {error}
              </p>
            )}

            <div className="jd-foot">
              <div className="jd-wordcount">
                <span>{words} words</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setJd(SAMPLE_JD);
                    if (!title) setTitle("Backend Engineer");
                  }}
                >
                  Use a sample JD
                </button>
              </div>

              <button
                type="submit"
                className="btn btn--primary"
                disabled={busy || extracting || words < 20}
              >
                <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
                Generate my questions
              </button>
            </div>
          </form>
        )}
      </Glass>
    </div>
  );
}
