# ADR-007: Google and LinkedIn OIDC Sign-In (Authorization Code + PKCE)

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Candidates often prefer one-click sign-in with an existing Google or LinkedIn account over creating a new password. Our self-hosted auth stack (ADR-004) keeps tokens and user records inside our own PostgreSQL database, so social sign-in must integrate cleanly into the same `users`, `refresh_tokens`, `consents`, and `audit_logs` tables without handing session control to a paid auth vendor.

## Requirements and constraints

- Support Google and LinkedIn using standard OpenID Connect (OIDC) Authorization Code flow with PKCE (`S256`), `state`, and `nonce`.
- Store transient OAuth `state`, `nonce`, and `code_verifier` in a short-lived signed `httpOnly` cookie (10 min), never in URL query params or unverified client storage.
- Never place access or refresh tokens in redirect URLs; issue the standard `httpOnly` refresh cookie via `_issue_tokens` and let the SPA exchange it via `POST /api/v1/auth/refresh`.
- Prevent account takeover via unverified provider emails: only auto-link to an existing email when `email_verified=true`.
- Require explicit Terms acceptance (`POST /api/v1/me/consents`) before allowing interview endpoints for newly created SSO users.
- Gracefully disable each provider (`404 feature_disabled`) when its client ID/secret are unset.

## Options considered

1. **Managed Auth SaaS (Auth0 / Clerk / Supabase Auth)**: Rejected due to per-MAU pricing, external session ownership, and data residency coupling (ADR-004, ADR-006).
2. **Hand-rolled OAuth2 HTTP client + manual JWT/JWKS parsing**: Rejected because OIDC discovery caching, PKCE challenge generation, nonce binding, and JWKS key rotation are error-prone to maintain manually.
3. **Authlib Starlette OIDC client + signed `SessionMiddleware` cookie**: Selected. Uses standard OIDC discovery documents, handles `S256` PKCE, `state`, `nonce`, and JWKS ID token verification (`iss`, `aud`, `exp`, `nonce`), and maps directly into our existing `_issue_tokens` flow.

## Decision

We use `authlib.integrations.starlette_client.OAuth` backed by Starlette's `SessionMiddleware` (`oauth_state` cookie: `httpOnly`, `SameSite=Lax`, `max_age=600`, scoped to `/api/v1/auth`) and a dedicated `oauth_accounts` table (`unique(provider, provider_user_id)`).

- `GET /api/v1/auth/providers` reports `{"google": bool, "linkedin": bool}` so the frontend only enables configured providers.
- `GET /api/v1/auth/{provider}/start` redirects to the provider with `state`, `nonce`, and `S256` `code_challenge`.
- `GET /api/v1/auth/{provider}/callback` enforces rules (a)–(e): existing link login (`sso_login`), verified email link (`sso_account_linked`), unverified email rejection (`email_unverified_at_provider`), new user creation (`sso_signup` → `/welcome/consent`), and blocked-user denial (`account_blocked`).
- Interview routes enforce `require_terms_consent` (`403 consent_required`) until `POST /api/v1/me/consents` records granted terms consent.

## Consequences

- Zero vendor fees and full control over user records, consents, and audit trails.
- Requires `SessionMiddleware` secret key (`JWT_SECRET`) and sticky/shared secret across API replicas.
- Newly registered SSO users have a random unusable Argon2 password hash; they can still set a password anytime via `/forgot-password` if desired.

## Security and failure handling

- Missing/mismatched `state`, expired ID tokens, wrong `aud`, or `nonce` mismatches are rejected with `400 oauth_failed`.
- Unverified provider emails are never auto-linked (`302` to `/login?error=email_unverified_at_provider`).
- Blocked accounts (`status != "active"`) cannot sign in via SSO (`302` to `/login?error=account_blocked`).
- Missing provider credentials disable `/start` and `/callback` with `404 feature_disabled`.

## Validation

Covered in `backend/tests/test_oauth.py` (all provider HTTP mocked via `respx`) and `frontend/src/features/auth/AuthPages.test.tsx`:
- `test_providers_disabled_when_keys_missing` / `test_providers_enabled_when_keys_set`
- `test_start_redirects_with_state_nonce_and_pkce`
- `test_callback_rejects_missing_or_wrong_state`
- `test_callback_rejects_invalid_id_token` (`expired`, `wrong_aud`, `wrong_nonce`)
- `test_sso_rule_a_existing_oauth_account_logs_in`
- `test_sso_rule_b_verified_existing_email_links_and_logs_in`
- `test_sso_rule_c_unverified_email_does_not_auto_link`
- `test_sso_rule_d_new_user_requires_consent_and_blocks_interview_until_accepted`
- `test_sso_rule_e_blocked_user_cannot_login`

## Revisit conditions

- If multi-provider account linking/unlinking from the Profile settings page is added later, introduce explicit re-authentication before unlinking the last login method.
- If additional enterprise SAML/OIDC tenants are required in B2B recruiter tiers, introduce a tenant-scoped OIDC configuration table.
