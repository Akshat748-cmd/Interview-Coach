# ADR-004: JWT access token + rotating refresh cookie

- **Status:** Accepted
- **Date:** 2026-12-08

## Decision

Short-lived (15 min) JWT access token held in memory; long-lived refresh token in an httpOnly SameSite=Lax cookie, stored hashed and rotated on use with reuse detection. Chosen over third-party auth (Supabase/Firebase) for full control of data residency and no per-user fees. Trade-off: we own lockout, reset and token revocation logic, which is covered by tests TC-01 to TC-03.
