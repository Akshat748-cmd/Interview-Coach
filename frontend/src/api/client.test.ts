// Access token expiry: the client refreshes once and retries the original call.
import { afterEach, expect, test, vi } from "vitest";
import { ApiError, api, auth, setAccessToken } from "./client";

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const err = (status: number, code: string, message = code) => ok({ error: { code, message } }, status);

afterEach(() => {
  vi.restoreAllMocks();
  setAccessToken(null);
});

test("expired access token is refreshed once and the call is retried", async () => {
  setAccessToken("old");
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const authz = (init?.headers as Record<string, string> | undefined)?.Authorization;
    calls.push(`${url} ${authz ?? ""}`);
    if (url.endsWith("/auth/refresh")) return ok({ access_token: "new", token_type: "bearer", expires_in: 900, user: {} });
    if (authz === "Bearer old") return err(401, "invalid_token");
    return ok({ id: "r1" });
  });

  const out = await api.getAnswer("r1");
  expect(out).toEqual({ id: "r1" });
  expect(calls).toEqual([
    "/api/v1/answers/r1 Bearer old",
    "/api/v1/auth/refresh ",
    "/api/v1/answers/r1 Bearer new",
  ]);
});

test("login error surfaces the API message and code", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(err(423, "account_locked", "Too many failed attempts"));
  await expect(auth.login("a@b.com", "x")).rejects.toMatchObject({
    status: 423,
    code: "account_locked",
    message: "Too many failed attempts",
  } satisfies Partial<ApiError>);
});

test("422 shows the first field message", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    ok({ error: { code: "validation_error", message: "Invalid input", details: [{ field: "password", message: "Password must be at least 8 characters and contain a number" }] } }, 422),
  );
  await expect(
    auth.register({ email: "a@b.com", password: "x", name: "", accept_terms: true, consent_recording: true }),
  ).rejects.toThrow(/at least 8 characters/);
});

test("session list comes only from the server (no local cache fallback)", async () => {
  setAccessToken("t");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(err(405, "method_not_allowed"));
  await expect(api.listSessions()).rejects.toMatchObject({ status: 405 });
});

test("session list passes page and size", async () => {
  setAccessToken("t");
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(ok({ items: [], page: 2, size: 5, total: 0 }));
  const page = await api.listSessions(2, 5);
  expect(page.total).toBe(0);
  expect(String(spy.mock.calls[0][0])).toBe("/api/v1/sessions?page=2&size=5");
});
