import type { Verdict } from "../api/types";

export function VerdictPill({ verdict }: { verdict: Verdict }) {
  const label =
    verdict === "correct"
      ? "Correct"
      : verdict === "partial"
        ? "Partially correct"
        : "Not correct";
  return <span className={`pill pill--${verdict}`}>{label}</span>;
}

export function SessionStatusPill({ status }: { status: string }) {
  const completed = status === "completed";
  return (
    <span className={`pill ${completed ? "pill--correct" : "pill--sky"}`}>
      {completed ? "Completed" : "In progress"}
    </span>
  );
}
