import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Trash2 } from "lucide-react";
import { Glass } from "../../components/Glass";
import { useAuth } from "../auth/AuthContext";
import "./ProfilePage.css";

export function ProfilePage() {
  const { user, updateProfile, logout } = useAuth();
  const nav = useNavigate();

  const [name, setName] = useState(user?.profile.name ?? "");
  const [expYears, setExpYears] = useState(
    user?.profile.experience_years != null ? String(user.profile.experience_years) : "",
  );
  const [currentRole, setCurrentRole] = useState(user?.profile.current_role ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const emailId = useId();
  const nameId = useId();
  const expId = useId();
  const roleId = useId();

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const parsedExp = expYears.trim() === "" ? null : Number(expYears);
      if (parsedExp !== null && (Number.isNaN(parsedExp) || parsedExp < 0 || parsedExp > 60)) {
        setError("Experience years must be between 0 and 60.");
        setBusy(false);
        return;
      }
      await updateProfile({
        name: name.trim() || null,
        experience_years: parsedExp,
        current_role: currentRole.trim() || null,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await logout();
    nav("/login", { replace: true });
  }

  return (
    <div className="profile-page">
      <header className="profile-head">
        <h1>Profile &amp; settings</h1>
        <p>Keep your background up to date and manage your account.</p>
      </header>

      <Glass variant="panel">
        <form className="profile-form" onSubmit={save}>
          <label htmlFor={emailId} className="profile-field">
            <span>Email</span>
            <input id={emailId} className="profile-input" value={user?.email ?? ""} disabled />
          </label>

          <label htmlFor={nameId} className="profile-field">
            <span>Full name</span>
            <input
              id={nameId}
              className="profile-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Priya Sharma"
              maxLength={200}
            />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
            <label htmlFor={expId} className="profile-field">
              <span>Experience (years)</span>
              <input
                id={expId}
                type="number"
                min={0}
                max={60}
                step="0.5"
                className="profile-input"
                value={expYears}
                onChange={(e) => setExpYears(e.target.value)}
                placeholder="2.5"
              />
            </label>

            <label htmlFor={roleId} className="profile-field">
              <span>Current role</span>
              <input
                id={roleId}
                className="profile-input"
                value={currentRole}
                onChange={(e) => setCurrentRole(e.target.value)}
                placeholder="Backend Developer"
                maxLength={200}
              />
            </label>
          </div>

          {saved && (
            <p className="profile-saved" role="status">
              Profile updated.
            </p>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}

          <div className="profile-foot">
            <button type="button" className="btn" onClick={handleLogout}>
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </Glass>

      <Glass variant="panel" className="danger-zone">
        <div>
          <h2 style={{ fontSize: "var(--text-18)", marginBottom: 4 }}>Account &amp; voice data</h2>
          <p className="muted" style={{ fontSize: "var(--text-14)" }}>
            Recordings are deleted automatically after 90 days.
          </p>
        </div>

        <button type="button" className="btn btn--danger" onClick={() => setConfirmDelete(true)}>
          <Trash2 size={16} aria-hidden="true" />
          Delete my account and data
        </button>
      </Glass>

      {confirmDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <Glass variant="panel" className="modal-card">
            <h2 id="delete-modal-title" style={{ fontSize: "var(--text-24)" }}>
              Delete account and data
            </h2>
            <p className="muted" style={{ fontSize: "var(--text-14)", lineHeight: 1.6 }}>
              This permanently removes your profile, interview sessions, transcripts, and stored
              recordings. Self-serve account deletion is not wired to the backend yet — email{" "}
              <a href="mailto:support@interviewcoach.in">support@interviewcoach.in</a> from your
              registered address for immediate deletion.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
              <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn--danger btn--sm" disabled aria-disabled="true">
                Confirm deletion (Coming soon)
              </button>
            </div>
          </Glass>
        </div>
      )}
    </div>
  );
}
