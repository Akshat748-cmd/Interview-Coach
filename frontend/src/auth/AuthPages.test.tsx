// SRS FR-01 on the client: password policy + required consent before the API is called.
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";
import { passwordProblem } from "./AuthPages";
import { RegisterPage } from "./AuthPages";

vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: null, login: vi.fn() }) }));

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
  fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "Str0ngPass" } });
  const btn = screen.getByRole("button", { name: /create account/i });
  expect(btn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/terms/i));
  expect(btn).toBeEnabled();
});
