import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { expect, test, vi } from "vitest";
import type { User } from "../api/types";
import { GuestOnly, RequireAuth } from "./routes";

const mockUseAuth = vi.fn();

vi.mock("../features/auth/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

const SAMPLE_USER: User = {
  id: "u1",
  email: "priya@example.com",
  role: "candidate",
  status: "active",
  email_verified: true,
  profile: { name: "Priya", experience_years: 2, current_role: "SDE" },
  created_at: "2026-12-08T00:00:00Z",
};

function LoginProbe() {
  const loc = useLocation() as { state?: { from?: string } };
  return <div>Login page (from: {loc.state?.from ?? "none"})</div>;
}

test("RequireAuth shows branded skeleton while session restores", () => {
  mockUseAuth.mockReturnValue({ user: null, ready: false });
  render(
    <MemoryRouter initialEntries={["/app/history"]}>
      <Routes>
        <Route
          path="/app/history"
          element={
            <RequireAuth>
              <div>Protected</div>
            </RequireAuth>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByRole("status")).toHaveTextContent(/restoring your session/i);
  expect(screen.queryByText("Protected")).not.toBeInTheDocument();
});

test("RequireAuth redirects guests to /login and remembers intended path", () => {
  mockUseAuth.mockReturnValue({ user: null, ready: true });
  render(
    <MemoryRouter initialEntries={["/app/interview/sess-1"]}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route
          path="/app/interview/:sessionId"
          element={
            <RequireAuth>
              <div>Interview room</div>
            </RequireAuth>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByText("Login page (from: /app/interview/sess-1)")).toBeInTheDocument();
});

test("GuestOnly redirects logged-in users to /app", () => {
  mockUseAuth.mockReturnValue({ user: SAMPLE_USER, ready: true });
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <div>Login form</div>
            </GuestOnly>
          }
        />
        <Route path="/app" element={<div>App dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByText("App dashboard")).toBeInTheDocument();
});
