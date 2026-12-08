# ADR-003: Provider-agnostic AI interface

- **Status:** Accepted
- **Date:** 2026-12-08

## Decision

All LLM and STT calls go through the AIClient protocol (app/ai/client.py). MockAI is deterministic and used by every test. Real providers are added as new implementations without touching services. Prompt and model versions are stored with every answer.
