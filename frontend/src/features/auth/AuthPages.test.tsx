// SRS FR-01 + SSO + Turnstile on the client.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, auth } from "../../api/client";
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  WelcomeConsentPage,
  passwordProblem,
} from "./AuthPages";

const mockLogin = vi.fn();
const mockRefresh = vi.fn();
const mockSaveConsents = vi.fn();

vi.mock("./AuthContext", () => ({
  useAuth: () => ({
    user: null,
    ready: true,
    login: mockLogin,
    refresh: mockRefresh,
    saveConsents: mockSaveConsents,
  }),
}));

beforeEach(() => {
  mockLogin.mockReset();
  mockRefresh.mockReset();
  mockSaveConsents.mockReset();
  vi.spyOn(auth, "providers").mockResolvedValue({ google: false, linkedin: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.turnstile;
});

test("password policy matches the backend (8+ chars, 1 number)", () => {
  expect(passwordProblem("short1")).toMatch(/8 characters/);
  expect(passwordProblem("longbutnodigits")).toMatch(/number/);
  expect(passwordProblem("Str0ngPass")).toBeNull();
});

test("register button stays disabled until terms are accepted", () => {
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "a@b.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Str0ngPass" } });
  const btn = screen.getByRole("button", { name: /create account/i });
  expect(btn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/terms/i));
  expect(btn).toBeEnabled();
});

test("login shows resend verification button when email_not_verified is returned", async () => {
  mockLogin.mockRejectedValue(
    new ApiError(403, "email_not_verified", "Please verify your email before logging in"),
  );
  const resendSpy = vi.spyOn(auth, "resendVerification").mockResolvedValue({});

  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "priya@example.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Str0ngPass" } });
  fireEvent.click(screen.getByRole("button", { name: /log in/i }));

  const resendBtn = await screen.findByRole("button", { name: /resend verification email/i });
  expect(screen.getByRole("alert")).toHaveTextContent(/verify your email/i);

  fireEvent.click(resendBtn);
  await waitFor(() => expect(resendSpy).toHaveBeenCalledWith("priya@example.com"));
  expect(await screen.findByRole("button", { name: /verification email sent/i })).toBeDisabled();
});

test("SSO buttons are disabled when providers return false and enabled when true", async () => {
  const { unmount } = render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole("button", { name: /continue with google/i })).toBeDisabled();
  expect(screen.getByRole("button", { name: /continue with linkedin/i })).toBeDisabled();
  unmount();

  vi.spyOn(auth, "providers").mockResolvedValue({ google: true, linkedin: false });
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeEnabled(),
  );
  expect(screen.getByRole("button", { name: /continue with linkedin/i })).toBeDisabled();
});

test("login displays readable error for email_unverified_at_provider query param", () => {
  render(
    <MemoryRouter initialEntries={["/login?error=email_unverified_at_provider"]}>
      <LoginPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(/not verified with that sign-in provider/i);
});

test("register disables submit until Turnstile returns a token when site key is configured", async () => {
  const holder: { cb: ((token: string) => void) | null } = { cb: null };
  window.turnstile = {
    render: (_el, opts) => {
      holder.cb = opts.callback;
      return "w1";
    },
    remove: vi.fn(),
  };

  render(
    <MemoryRouter>
      <RegisterPage turnstileSiteKey="cf-site-key-123" />
    </MemoryRouter>,
  );

  expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "a@b.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Str0ngPass" } });
  fireEvent.click(screen.getByLabelText(/terms/i));

  const btn = screen.getByRole("button", { name: /create account/i });
  expect(btn).toBeDisabled();

  await act(async () => {
    holder.cb?.("turnstile-token-ok");
  });
  await waitFor(() => expect(btn).toBeEnabled());
});

test("forgot-password sends captcha_token when Turnstile is active", async () => {
  const holder: { cb: ((token: string) => void) | null } = { cb: null };
  window.turnstile = {
    render: (_el, opts) => {
      holder.cb = opts.callback;
      return "w2";
    },
    remove: vi.fn(),
  };
  const fpSpy = vi.spyOn(auth, "forgotPassword").mockResolvedValue({});

  render(
    <MemoryRouter>
      <ForgotPasswordPage turnstileSiteKey="cf-site-key-123" />
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "priya@example.com" } });
  const btn = screen.getByRole("button", { name: /send reset link/i });
  expect(btn).toBeDisabled();

  await act(async () => {
    holder.cb?.("cf-tok-999");
  });
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);

  await waitFor(() => expect(fpSpy).toHaveBeenCalledWith("priya@example.com", "cf-tok-999"));
});

test("AuthCallbackPage routes unconsented SSO users to /welcome/consent", async () => {
  mockRefresh.mockResolvedValue({
    id: "u1",
    email: "sso@example.com",
    role: "candidate",
    status: "active",
    email_verified: true,
    terms_accepted: false,
    profile: { name: "Aarav", experience_years: null, current_role: null },
    created_at: "2026-12-08T00:00:00Z",
  });

  render(
    <MemoryRouter initialEntries={["/auth/callback"]}>
      <Routes>
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/welcome/consent" element={<div>Consent screen</div>} />
        <Route path="/app" element={<div>App home</div>} />
      </Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByText("Consent screen")).toBeInTheDocument();
});

test("WelcomeConsentPage submits terms and navigates to /app", async () => {
  mockSaveConsents.mockResolvedValue({ id: "u1", terms_accepted: true });

  render(
    <MemoryRouter initialEntries={["/welcome/consent"]}>
      <Routes>
        <Route path="/welcome/consent" element={<WelcomeConsentPage />} />
        <Route path="/app" element={<div>App home</div>} />
      </Routes>
    </MemoryRouter>,
  );

  const btn = screen.getByRole("button", { name: /continue/i });
  expect(btn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/terms/i));
  expect(btn).toBeEnabled();
  fireEvent.click(btn);

  await waitFor(() => expect(mockSaveConsents).toHaveBeenCalledWith(true, true));
  expect(await screen.findByText("App home")).toBeInTheDocument();
});
