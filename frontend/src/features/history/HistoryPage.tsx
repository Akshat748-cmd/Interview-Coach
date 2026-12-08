import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { api } from "../../api/client";
import type { SessionSummary } from "../../api/types";
import { Glass } from "../../components/Glass";
import { Orb } from "../../components/Orb";
import { SessionStatusPill } from "../../components/StatusPill";
import "./HistoryPage.css";

const PAGE_SIZE = 10;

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

export function HistoryPage() {
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<SessionSummary[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listSessions(page, PAGE_SIZE)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load session history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (s) =>
        (s.job_title ?? "").toLowerCase().includes(q) ||
        (s.company ?? "").toLowerCase().includes(q),
    );
  }, [items, query]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="history-page">
      <header className="history-head">
        <div>
          <h1>Interview history</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Revisit reports or finish any interview you started.
          </p>
        </div>

        <label className="history-search">
          <span className="sr-only">Search by job title</span>
          <Search size={16} className="history-search__icon" aria-hidden="true" />
          <input
            type="search"
            className="history-search__input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by job title…"
          />
        </label>
      </header>

      {loading && (
        <Glass variant="card">
          <p className="muted">Loading sessions…</p>
        </Glass>
      )}

      {error && !loading && (
        <Glass variant="card">
          <p className="inline-error" role="alert">
            {error}
          </p>
        </Glass>
      )}

      {!loading && !error && filtered.length === 0 && (
        <Glass variant="panel" style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
          <Orb size="md" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ fontSize: "var(--text-24)", marginBottom: 6 }}>
              {query.trim() ? "No matching sessions" : "No sessions recorded yet"}
            </h2>
            <p className="muted" style={{ marginBottom: 14 }}>
              {query.trim()
                ? "Try clearing your search filter."
                : "Start your first mock interview to see your history and readiness scores here."}
            </p>
            {!query.trim() && (
              <Link to="/app/new" className="btn btn--primary">
                Start an interview
              </Link>
            )}
          </div>
        </Glass>
      )}

      {!loading && !error && filtered.length > 0 && (
        <Glass variant="panel" style={{ padding: "12px 16px" }}>
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Date</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.job_title || "Mock interview"}</div>
                      {s.company && (
                        <div className="muted" style={{ fontSize: 12 }}>
                          {s.company}
                        </div>
                      )}
                    </td>
                    <td className="muted">{formatDate(s.started_at)}</td>
                    <td className="muted">
                      {s.answered}/{s.total_questions}
                    </td>
                    <td>
                      <SessionStatusPill status={s.status} />
                    </td>
                    <td>
                      {typeof s.readiness_score === "number" ? (
                        <strong>{s.readiness_score}/100</strong>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                    <td>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="history-pagination">
              <span className="muted" style={{ fontSize: 13 }}>
                Page {page} of {totalPages}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </Glass>
      )}
    </div>
  );
}
