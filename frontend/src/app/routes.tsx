import { Suspense, lazy, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Glass } from "../components/Glass";
import { Orb } from "../components/Orb";
import { useAuth } from "../features/auth/AuthContext";
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
  WelcomeConsentPage,
} from "../features/auth/AuthPages";
import { LandingPage } from "../pages/LandingPage";
import { PrivacyPage, TermsPage } from "../pages/LegalPages";
import { AppShell } from "./AppShell";

const DashboardPage = lazy(() =>
  import("../pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const JDForm = lazy(() =>
  import("../features/interview/JDForm").then((m) => ({ default: m.JDForm })),
);
const InterviewRoom = lazy(() =>
  import("../features/interview/InterviewRoom").then((m) => ({ default: m.InterviewRoom })),
);
const ReportView = lazy(() =>
  import("../features/interview/ReportView").then((m) => ({ default: m.ReportView })),
);
const HistoryPage = lazy(() =>
  import("../features/history/HistoryPage").then((m) => ({ default: m.HistoryPage })),
);
const ProfilePage = lazy(() =>
  import("../features/profile/ProfilePage").then((m) => ({ default: m.ProfilePage })),
);

function BrandedSkeleton({ message = "Restoring your session…" }: { message?: string }) {
  return (
    <div className="app-skeleton" role="status" aria-live="polite">
      <Orb size="lg" state="thinking" />
      <Glass variant="pill" style={{ padding: "10px 18px" }}>
        <span className="muted" style={{ fontSize: "var(--text-15)" }}>
          {message}
        </span>
      </Glass>
    </div>
  );
}

export function RequireAuth({
  children,
  allowUnconsented = false,
}: {
  children: ReactNode;
  allowUnconsented?: boolean;
}) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <BrandedSkeleton />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${loc.pathname}${loc.search}` }} />;
  }
  if (!allowUnconsented && user.terms_accepted === false) {
    return <Navigate to="/welcome/consent" replace />;
  }
  return <>{children}</>;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <BrandedSkeleton />;
  if (user) {
    return <Navigate to={user.terms_accepted === false ? "/welcome/consent" : "/app"} replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<BrandedSkeleton message="Loading…" />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />

        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="/register"
          element={
            <GuestOnly>
              <RegisterPage />
            </GuestOnly>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <GuestOnly>
              <ForgotPasswordPage />
            </GuestOnly>
          }
        />
        <Route
          path="/reset-password"
          element={
            <GuestOnly>
              <ResetPasswordPage />
            </GuestOnly>
          }
        />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          path="/welcome/consent"
          element={
            <RequireAuth allowUnconsented>
              <WelcomeConsentPage />
            </RequireAuth>
          }
        />

        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="new" element={<JDForm />} />
          <Route path="interview/:sessionId" element={<InterviewRoom />} />
          <Route path="sessions/:sessionId/report" element={<ReportView />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
