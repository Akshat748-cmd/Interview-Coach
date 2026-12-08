import { useState } from "react";
import { api } from "./api";
import { Interview } from "./components/Interview";
import { JDForm } from "./components/JDForm";
import { ReportView } from "./components/ReportView";
import type { Report, Session } from "./types";

type Stage = { name: "jd" } | { name: "interview"; session: Session } | { name: "report"; report: Report };

export function InterviewApp() {
  const [stage, setStage] = useState<Stage>({ name: "jd" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(jd: string, title: string, company: string) {
    setBusy(true);
    setError(null);
    try {
      setStage({ name: "interview", session: await api.createSession(jd, title, company) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function finish(sessionId: string) {
    try {
      setStage({ name: "report", report: await api.getReport(sessionId) });
    } catch (e) {
      setError((e as Error).message);
      setStage({ name: "jd" });
    }
  }

  return (
    <>
      {stage.name === "jd" && <JDForm onStart={start} busy={busy} error={error} />}
      {stage.name === "interview" && (
        <Interview session={stage.session} onFinish={() => finish(stage.session.id)} />
      )}
      {stage.name === "report" && <ReportView report={stage.report} onRestart={() => setStage({ name: "jd" })} />}
    </>
  );
}
