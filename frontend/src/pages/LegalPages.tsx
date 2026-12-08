import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Glass } from "../components/Glass";

function LegalShell({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ width: "min(100% - 32px, 760px)", margin: "48px auto", paddingBottom: 48 }}>
      <Link to="/" className="btn btn--sm" style={{ marginBottom: 20 }}>
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        Back to home
      </Link>
      <Glass variant="panel">
        <h1 style={{ fontSize: "var(--text-40)", marginBottom: 8 }}>{title}</h1>
        <p className="muted" style={{ fontSize: "var(--text-15)", marginBottom: 24 }}>
          Last updated: {updated}
        </p>
        <div style={{ display: "grid", gap: 16, color: "var(--ink-soft)", lineHeight: 1.65 }}>
          {children}
        </div>
      </Glass>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated="December 2026">
      <p>
        Interview Coach provides AI-assisted mock interview practice and feedback based on job
        descriptions you supply. Feedback is for preparation and self-assessment only and does not
        guarantee employment.
      </p>
      <p>
        You agree to submit content you have the right to use and not attempt to disrupt,
        reverse-engineer, or abuse the service. Accounts locked due to repeated failed sign-in
        attempts automatically unlock after the cooldown period.
      </p>
      <p>
        Questions? Write to <a href="mailto:support@interviewcoach.in">support@interviewcoach.in</a>.
      </p>
    </LegalShell>
  );
}

export function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated="December 2026">
      <p>
        We store your account email, optional profile details, pasted job descriptions, generated
        questions, answer transcripts, and evaluation reviews solely to deliver your mock interview
        sessions and readiness reports.
      </p>
      <p>
        Audio recording storage is controlled by your consent setting at registration. When enabled,
        audio clips are retained for up to 90 days and then deleted automatically. Your sessions are
        private to your account.
      </p>
      <p>
        For privacy or data deletion requests, contact{" "}
        <a href="mailto:support@interviewcoach.in">support@interviewcoach.in</a>.
      </p>
    </LegalShell>
  );
}
