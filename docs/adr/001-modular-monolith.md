# ADR-001: Modular monolith + async workers

- **Status:** Accepted
- **Date:** 2026-12-08

## Decision

One FastAPI service with background workers instead of microservices. R1 traffic (500 concurrent interviews) does not justify the operational cost of microservices. AI work runs in workers so slow LLM calls never block the API. Revisit if separate teams own separate domains or a component needs independent scaling beyond workers.
