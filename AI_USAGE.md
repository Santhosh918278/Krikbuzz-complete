# AI usage log

## Development assistance

This codebase was prepared with ChatGPT / Codex assistance. The following describes the work done with that assistance. It is not a claim of independent authorship or a log of real provider calls.

| Task | How AI was used | Verification |
| --- | --- | --- |
| Requirement review | Mapped the supplied contract, evaluation rubric and manual-scoring request to features and tests | Compared routes and UI with the supplied assignment |
| Implementation | Generated and revised React, Express, Prisma, scoring, replay, worker and deployment code | TypeScript, production build, unit and isolated database tests |
| Manual scoring | Separated automatic scheduling from human scoring. Added revisions, undo and per-match fan tools | Scoring and prediction tests, two-browser manual workflow |
| AI safeguards | Designed prompts, constrained output validation, refusals and failure handling | Fake responses include invented statistics, malformed outputs, negative moderation and provider failure |
| Quality and documentation | Helped diagnose build errors, refine mobile layout, author tests and document operational limits | Browser and load tests on a local stack. Hosted checks remain separate. |

## Runtime model use

The backend reads the chosen key and model from environment variables. A provider can return JSON for commentary on a delivery, a phrasing of a verified answer, a moderation decision or three innings highlights. All statistics come from stored data. The server validates output before displaying it. Unsupported questions receive a refusal. See [guardrails](docs/AI_GUARDRAILS.md).

- Commentary, stored chat and summaries carry their source. Ask replies include `seq` and `source`. Local fallbacks are labeled separately.
- Provider requests can contain names, delivery facts, questions and submitted messages. Never include secrets or confidential personal information in the chat. No credentials belong in this file.
- Automated tests use local or mocked model responses. No live provider verification was performed while packaging. Run `npm run check:ai` with real configuration and record the date, model, outcome and any corrective work here before submission.
