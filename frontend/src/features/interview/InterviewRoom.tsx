import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Mic, RotateCcw, Square, Volume2, WifiOff } from "lucide-react";
import { api } from "../../api/client";
import { updateCachedAnswerProgress } from "../../api/sessionCache";
import type { Answer, Session } from "../../api/types";
import { Glass } from "../../components/Glass";
import { Orb } from "../../components/Orb";
import { ReviewCard } from "../../components/ReviewCard";
import { MAX_SECONDS, useRecorder } from "../../hooks/useRecorder";
import "./InterviewRoom.css";

const TYPE_LABEL: Record<string, string> = {
  technical: "Technical",
  behavioural: "Behavioural",
  situational: "Situational",
  resume_gap: "Experience gap",
};

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

function TimerRing({ seconds }: { seconds: number }) {
  const size = 68;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(1, seconds / MAX_SECONDS);

  return (
    <div className="timer-ring" aria-label={`Recording timer ${fmt(seconds)} of ${fmt(MAX_SECONDS)}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(15, 23, 42, 0.1)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={seconds >= MAX_SECONDS - 15 ? "var(--partial)" : "var(--sky)"}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round"
        />
      </svg>
      <span className="timer-ring__label">{fmt(seconds)}</span>
    </div>
  );
}

export function InterviewRoom({ initialSession }: { initialSession?: Session }) {
  const { sessionId } = useParams<{ sessionId: string }>();
  const loc = useLocation() as { state?: { session?: Session } };
  const nav = useNavigate();

  const [session, setSession] = useState<Session | null>(
    initialSession ?? loc.state?.session ?? null,
  );
  const [loadingSession, setLoadingSession] = useState(!session);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [index, setIndex] = useState(0);
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingAudio, setPendingAudio] = useState<Blob | null>(null);
  const [pendingDuration, setPendingDuration] = useState<number | null>(null);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );

  const transcriptId = useId();
  const rec = useRecorder("en-IN");
  const hydratedRef = useRef(false);

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!sessionId || hydratedRef.current) return;
    hydratedRef.current = true;

    let cancelled = false;
    const load = async () => {
      if (!session) setLoadingSession(true);
      setLoadError(null);
      try {
        const s = session ?? (await api.getSession(sessionId));
        if (cancelled) return;
        setSession(s);

        try {
          const answers = await api.getSessionAnswers(sessionId);
          if (cancelled) return;
          const doneQids = new Set(
            answers.filter((a) => a.status === "done").map((a) => a.question_id),
          );
          setAnsweredIds(doneQids);
          if (doneQids.size > 0 && doneQids.size < s.questions.length) {
            const firstUnanswered = s.questions.findIndex((q) => !doneQids.has(q.id));
            if (firstUnanswered >= 0) setIndex(firstUnanswered);
          }
        } catch {
          /* ignore non-critical answer prefetch failure */
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load interview session.");
        }
      } finally {
        if (!cancelled) setLoadingSession(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [sessionId, session]);

  const currentQuestion = session?.questions[index];

  useEffect(() => {
    if (currentQuestion?.text) speak(currentQuestion.text);
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [currentQuestion?.text]);

  const submitAnswerPayload = useCallback(
    async (audioBlob: Blob | null, durationSec: number | null) => {
      if (!currentQuestion || !session) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setError("You appear to be offline. Reconnect and click Retry upload.");
        return;
      }

      setSubmitting(true);
      setError(null);
      setPendingAudio(audioBlob);
      setPendingDuration(durationSec);

      try {
        const created = await api.submitAnswer({
          questionId: currentQuestion.id,
          transcript: rec.transcript,
          audio: audioBlob,
          durationSec,
        });
        const done = await api.waitForReview(created.id);
        if (done.status === "failed") {
          setError(done.error ?? "Could not review this answer. Please try again.");
        } else {
          setPendingAudio(null);
          setPendingDuration(null);
          setResult(done);
          setAnsweredIds((prev) => {
            const next = new Set(prev);
            next.add(currentQuestion.id);
            updateCachedAnswerProgress(session.id, next.size, session.questions.length);
            return next;
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed. Check your connection and retry.");
      } finally {
        setSubmitting(false);
      }
    },
    [currentQuestion, session, rec.transcript],
  );

  async function handleSubmit() {
    const finalizedBlob = await rec.stop();
    const audioToSend = finalizedBlob ?? rec.audio;
    const durationToSend = audioToSend ? rec.seconds : null;
    await submitAnswerPayload(audioToSend, durationToSend);
  }

  function nextQuestion() {
    if (!session) return;
    setResult(null);
    setError(null);
    setPendingAudio(null);
    setPendingDuration(null);
    rec.reset();

    if (index >= session.questions.length - 1) {
      nav(`/app/sessions/${session.id}/report`);
    } else {
      setIndex((i) => i + 1);
    }
  }

  function retryQuestion() {
    setResult(null);
    setError(null);
    setPendingAudio(null);
    setPendingDuration(null);
    rec.reset();
  }

  if (loadingSession) {
    return (
      <Glass variant="panel" className="thinking-card" role="status" aria-live="polite">
        <Orb size="lg" state="thinking" />
        <h2>Loading your interview…</h2>
      </Glass>
    );
  }

  if (loadError || !session || !currentQuestion) {
    return (
      <Glass variant="panel" style={{ maxWidth: 620 }}>
        <h1 style={{ fontSize: "var(--text-24)", marginBottom: 8 }}>Session unavailable</h1>
        <p className="inline-error" role="alert">
          {loadError ?? "We could not find questions for this interview."}
        </p>
        <div style={{ marginTop: 18 }}>
          <Link to="/app/new" className="btn btn--primary">
            Start a new interview
          </Link>
        </div>
      </Glass>
    );
  }

  const isLast = index === session.questions.length - 1;
  const canSubmit = !rec.recording && !submitting && (Boolean(rec.transcript.trim()) || Boolean(rec.audio));
  const orbState = submitting
    ? "thinking"
    : result?.review
      ? "verdict"
      : rec.recording
        ? "listening"
        : "idle";

  return (
    <div className="interview-room">
      {offline && (
        <div className="offline-banner" role="status">
          <WifiOff size={17} aria-hidden="true" />
          <span>You are offline. Your typed or recorded answer stays here until you reconnect.</span>
        </div>
      )}

      <div className="interview-top">
        <div>
          <strong style={{ fontFamily: "var(--font-display)" }}>
            Question {index + 1} of {session.questions.length}
          </strong>
          {session.job_title && (
            <span className="interview-top__meta"> · {session.job_title}</span>
          )}
        </div>
        <span className="interview-top__meta">
          {answeredIds.size}/{session.questions.length} reviewed
        </span>
      </div>

      <div
        className="segmented-progress"
        style={{ "--segments": session.questions.length } as CSSProperties}
        aria-label={`Progress: question ${index + 1} of ${session.questions.length}`}
      >
        {session.questions.map((q, i) => {
          const isDone = answeredIds.has(q.id);
          const isCur = i === index;
          return (
            <span
              key={q.id}
              className={`segmented-progress__seg${
                isCur
                  ? " segmented-progress__seg--current"
                  : isDone
                    ? " segmented-progress__seg--done"
                    : ""
              }`}
            />
          );
        })}
      </div>

      <Glass variant="panel" className="question-card">
        <div className="question-card__head">
          <span className="pill pill--sky">
            {TYPE_LABEL[currentQuestion.type] ?? currentQuestion.type}
            {currentQuestion.skill ? ` · ${currentQuestion.skill}` : ""}
          </span>

          <button
            type="button"
            className="btn btn--sm"
            onClick={() => speak(currentQuestion.text)}
          >
            <Volume2 size={16} aria-hidden="true" />
            Read aloud
          </button>
        </div>

        <h1 className="question-card__text">{currentQuestion.text}</h1>
      </Glass>

      {submitting && (
        <Glass variant="panel" className="thinking-card" role="status" aria-live="polite">
          <Orb size="lg" state="thinking" />
          <h2 style={{ fontSize: "var(--text-24)" }}>Reviewing your answer…</h2>
          <p className="muted">Checking your response against the question rubric.</p>
        </Glass>
      )}

      {!submitting && !result && (
        <Glass variant="panel" style={{ display: "grid", gap: 18 }}>
          <div className="recorder-stage">
            <Orb size="md" state={orbState} level={rec.micLevel} />

            <div className="recorder-controls">
              {!rec.recording ? (
                <button
                  type="button"
                  className="btn btn--primary btn--lg"
                  onClick={rec.start}
                  disabled={submitting}
                >
                  <Mic size={18} aria-hidden="true" />
                  {rec.audio || rec.transcript ? "Record again" : "Start answering"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--lg btn--record-live"
                  onClick={() => void rec.stop()}
                >
                  <Square size={16} aria-hidden="true" />
                  Stop recording
                </button>
              )}

              <span className="recorder-controls__hint">
                {rec.recording
                  ? "Speak naturally in English or Hinglish. Max 2:00."
                  : rec.audio
                    ? `Recorded ${fmt(rec.seconds)}. Edit the transcript if needed, then submit.`
                    : rec.liveCaptions
                      ? "Click Start answering to speak, or type below."
                      : "Live captions need Chrome or Edge. You can record audio or type below."}
              </span>
            </div>

            <TimerRing seconds={rec.seconds} />
          </div>

          {rec.error && (
            <p className="inline-error" role="alert">
              {rec.error}
            </p>
          )}

          <label htmlFor={transcriptId} className="transcript-field">
            <span>
              Your answer{" "}
              <span className="muted" style={{ fontWeight: 400 }}>
                {rec.micDenied
                  ? "(typed fallback)"
                  : rec.liveCaptions
                    ? "(live transcript — editable)"
                    : "(type or add notes here)"}
              </span>
            </span>
            <textarea
              id={transcriptId}
              className="transcript-box"
              value={rec.transcript}
              onChange={(e) => rec.setTranscript(e.target.value)}
              placeholder={
                rec.micDenied || !rec.liveCaptions
                  ? "Type your answer clearly here…"
                  : "Your spoken words appear here while you speak…"
              }
            />
          </label>

          {error && (
            <div className="inline-error" role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span>{error}</span>
              {(pendingAudio || rec.transcript.trim()) && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void submitAnswerPayload(pendingAudio ?? rec.audio, pendingDuration ?? (rec.audio ? rec.seconds : null))}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Retry upload
                </button>
              )}
            </div>
          )}

          <div className="interview-foot">
            <span className="muted" style={{ fontSize: "var(--text-14)" }}>
              {rec.transcript.trim()
                ? `${rec.transcript.trim().split(/\s+/).length} words`
                : "Record at least 2 seconds or type an answer"}
            </span>

            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void handleSubmit()}
              disabled={!canSubmit}
            >
              Submit answer
            </button>
          </div>
        </Glass>
      )}

      {!submitting && result?.review && (
        <Glass variant="panel" style={{ display: "grid", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Orb size="sm" state="verdict" verdict={result.verdict} />
            <div>
              <h2 style={{ fontSize: "var(--text-24)" }}>Answer review</h2>
              <p className="muted" style={{ fontSize: "var(--text-14)" }}>
                You can try this question again or move to the next one.
              </p>
            </div>
          </div>

          <ReviewCard review={result.review} transcript={result.transcript} />

          <div className="interview-foot">
            <button type="button" className="btn" onClick={retryQuestion}>
              <RotateCcw size={16} aria-hidden="true" />
              Try again
            </button>

            <button type="button" className="btn btn--primary" onClick={nextQuestion}>
              {isLast ? "See my report" : "Next question"}
            </button>
          </div>
        </Glass>
      )}
    </div>
  );
}
