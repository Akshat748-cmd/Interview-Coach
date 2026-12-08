import { useEffect, useState } from "react";
import { api } from "../api";
import type { Answer, Session } from "../types";
import { MAX_SECONDS, useRecorder } from "../useRecorder";
import { ReviewCard } from "./ReviewCard";

const TYPE_LABEL: Record<string, string> = {
  technical: "Technical",
  behavioural: "Behavioural",
  situational: "Situational",
  resume_gap: "Experience gap",
};

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function Interview({ session, onFinish }: { session: Session; onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRecorder();

  const q = session.questions[index];
  const isLast = index === session.questions.length - 1;

  useEffect(() => {
    speak(q.text);
  }, [q.text]);

  async function submit() {
    rec.stop();
    setSubmitting(true);
    setError(null);
    try {
      // wait a tick so MediaRecorder.onstop can hand us the final blob
      await new Promise((r) => setTimeout(r, 300));
      const created = await api.submitAnswer({
        questionId: q.id,
        transcript: rec.transcript,
        audio: rec.audio,
        durationSec: rec.seconds || null,
      });
      const done = await api.waitForReview(created.id);
      if (done.status === "failed") setError(done.error ?? "Could not review this answer.");
      else setResult(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    setResult(null);
    setError(null);
    rec.reset();
    if (isLast) onFinish();
    else setIndex((i) => i + 1);
  }

  function retry() {
    setResult(null);
    setError(null);
    rec.reset();
  }

  const canSubmit = !rec.recording && !submitting && (rec.transcript.trim() || rec.audio);

  return (
    <div className="card">
      <div className="progress">
        <span>
          Question {index + 1} of {session.questions.length}
        </span>
        <div className="progress__bar">
          <div style={{ width: `${((index + (result ? 1 : 0)) / session.questions.length) * 100}%` }} />
        </div>
      </div>

      <div className="question">
        <span className="tag">
          {TYPE_LABEL[q.type]}
          {q.skill ? ` · ${q.skill}` : ""}
        </span>
        <h2>{q.text}</h2>
        <button className="link" onClick={() => speak(q.text)}>
          🔊 Read again
        </button>
      </div>

      {!result && (
        <>
          <div className="recorder">
            {!rec.recording ? (
              <button className="btn btn--record" onClick={rec.start} disabled={submitting}>
                🎙 {rec.audio || rec.transcript ? "Record again" : "Start answering"}
              </button>
            ) : (
              <button className="btn btn--stop" onClick={rec.stop}>
                ■ Stop ({fmt(rec.seconds)} / {fmt(MAX_SECONDS)})
              </button>
            )}
            {rec.recording && <span className="pulse" aria-label="recording" />}
          </div>
          {rec.error && <p className="error">{rec.error}</p>}

          <label>
            Your answer {rec.liveCaptions ? "(live transcript, you can edit)" : "(type it here)"}
            <textarea
              rows={5}
              value={rec.transcript}
              onChange={(e) => rec.setTranscript(e.target.value)}
              placeholder={
                rec.liveCaptions
                  ? "Your words appear here while you speak…"
                  : "Live captions need Chrome or Edge. You can type your answer instead."
              }
            />
          </label>

          <div className="form-foot">
            <span className="muted">{rec.audio ? `Recorded ${fmt(rec.seconds)}` : ""}</span>
            <button className="btn btn--primary" onClick={submit} disabled={!canSubmit}>
              {submitting ? "Reviewing…" : "Submit answer"}
            </button>
          </div>
        </>
      )}

      {error && <p className="error">{error}</p>}

      {result?.review && (
        <>
          <ReviewCard review={result.review} transcript={result.transcript} />
          <div className="form-foot">
            <button className="btn" onClick={retry}>
              Try this question again
            </button>
            <button className="btn btn--primary" onClick={next}>
              {isLast ? "See my report" : "Next question →"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
