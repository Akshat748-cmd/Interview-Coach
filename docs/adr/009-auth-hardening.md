# ADR-009: Auth hardening (multi-tab refresh, session lifetime, CSRF, key rotation)

- **Status:** Accepted
- **Date:** 2026-12-10
- **Related:** ADR-004 (JWT access token + rotating refresh cookie), ADR-007 (SSO)

## 1. Context

An external architecture review of ADR-004 found four gaps:

1. Two tabs refreshing at the same moment send the same refresh token. Strict reuse detection
   treated the second request as theft and logged the user out everywhere.
2. Rotation reset the 30-day expiry on every refresh, so an active session never ended.
3. Cookie-authenticated endpoints relied only on SameSite=Lax against CSRF.
4. One JWT secret with no way to rotate it without logging everyone out.

## 2. Requirements and constraints

- Keep refresh tokens opaque, hashed and rotated (ADR-004); keep theft detection.
- No new infrastructure; works on SQLite (tests) and PostgreSQL.
- Migration must be safe on a table that already holds tokens.

## 3. Options considered

- Multi-tab: (a) client-only lock, (b) server grace window, (c) both. Chosen: (c). Web Locks
  removes the race in modern browsers; the grace window covers older browsers and network retries.
- Lifetime: sliding only vs absolute cap. Chosen: absolute cap from the original login.
- CSRF: synchroniser token vs Origin/Referer check. Chosen: Origin check; the endpoints take no
  user input and SameSite=Lax already blocks most cross-site requests.
- Keys: asymmetric keys (RS256/JWKS) vs ordered shared secrets with `kid`. Chosen: shared secrets
  with `kid`; one service issues and verifies tokens, so JWKS is not needed yet.

## 4. Decision

- `refresh_tokens` gains `family_id`, `session_started_at`, `revoke_reason`, `rotated_at`,
  `replaced_by_id`. A token revoked by rotation is accepted for `REFRESH_REUSE_GRACE_SECONDS`
  (default 30) only while its family still has a live token; the server rotates that live token
  and returns the next one. Anything else is reuse: all of the user's sessions are revoked and
  `refresh_reuse_detected` is audited.
- Logout revokes the whole family. Password reset revokes every family of the user.
- `SESSION_MAX_DAYS` (default 30) caps a family; cookie max-age never exceeds it.
- `/auth/refresh` and `/auth/logout` require a trusted Origin/Referer (`bad_origin`), except
  header-less requests in local/test.
- `JWT_SECRETS` ordered list; `kid` = first 12 hex chars of SHA-256 of the key.
- Frontend: Web Locks around refresh, BroadcastChannel to log out every tab.

## 5. Consequences

- A stolen token replayed within 30 seconds while the family is alive yields a session. The window
  is short and the legitimate user's next refresh still works; accepted for usability.
- Users must log in again at least every 30 days.
- Key rotation needs a config change and redeploy, no downtime.

## 6. Security and failure handling

- Grace applies only to `revoke_reason = rotated`; logout and reset are never revived.
- Unknown `kid` is rejected; tokens without `kid` (issued before this change) try every key.

## 7. Validation

`tests/test_auth.py`: `test_concurrent_refresh_within_grace_window_succeeds`,
`test_logout_revoked_token_never_accepted_even_within_grace`,
`test_refresh_replay_after_grace_window_logs_reuse`, `test_refresh_rotates_and_detects_reuse`,
`test_absolute_session_lifetime_expires`, `test_csrf_origin_check_on_refresh_and_logout`,
`test_jwt_key_rotation_kid_and_previous_key_verifies`. Migration verified on PostgreSQL with
existing rows and on SQLite (upgrade and downgrade).

## 8. Revisit conditions

- Another service needs to verify tokens: move to RS256 with a JWKS endpoint.
- Product needs "remember me" longer than 30 days.
