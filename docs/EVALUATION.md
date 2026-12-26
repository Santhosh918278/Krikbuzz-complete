# Submission checklist

| Requirement | Main implementation | How to verify |
| --- | --- | --- |
| M1 · Authentication and roles | `backend/src/auth.ts` | Contract suite signs up with an attempted admin role, verifies FAN, exercises 401, 403 and successful admin simulation |
| M2 · Score and stored feed | `cricket.ts`, `db.ts`, Prisma schema and SQL | Unit suite, restart and ball history tests. Compare legal balls and totals with the Scorecard tab |
| M3 · Fan-out and replay | `hub.ts`, `frontend/src/live.ts` | Run `npm run test:load` at the evaluation URL. Inspect missing, repeated and unordered sequences plus maximum latency |
| M4 · Picks and ranking | `predict` and `tick` in `db.ts`, `Fans.tsx` | Race two identical submissions, open with a wide, then complete six legal balls and check points |
| M5 · Fan chat | `app.ts`, `ai.ts` and `RateWindow` | Contract suite checks chat on a second instance, 422 and 429. Confirm provider decisions with a live key |
| M6 · AI | `ai.ts`, `workers.ts` | Unit tests exercise malformed and invented responses. Follow [AI verification](AI_GUARDRAILS.md) with real credentials |
| M7 · Responsive UI | `frontend/src` | Browser suite covers desktop, mobile, signup, chat, picks, scorecard, ask, offline and reconnect. Check keyboard behavior and contrast on your target devices |
| G1 · Redis | `hub.ts`, `compose.yaml` | Run the pair profile and test clients against both origins |
| G2 · Highlights | `workers.ts`, `ai.ts` | Wait for an innings to end. Verify three distinct highlights on Scorecard |
| Bonus · PWA | `frontend/public/sw.js` and `live.ts` | Offline reload and reconnection covered by the browser suite |
| Bonus · Notifications | `scripts/push.mjs` and `workers.ts` | Configure VAPID, grant permission, wait for a wicket, then unsubscribe. Device delivery needs a live manual check |
| Bonus · Voice | `Fans.tsx` | On a compatible browser review voice transcript, send it and play audio. Microphone and speech services need a manual check |
| Engineering | `backend/tests`, `scripts`, `.github/workflows` and `docs` | Review test results, perform your own meaningful commits and verify your public deployment |

## Scoring mode

The home page always runs the demo. Use /scorer for human scoring. Both use the same prediction and AI services. The [release tests](TESTING.md) include the combined build.

## Before handing in

- Use your own repository, Git history and a live always-on URL. The archive contains source and deployment instructions only.
- Configure a real LLM and prove its status. Test both success and failure behavior.
- Run the public 50-client test, verify sub-second delivery and inspect reconnect results.
- Verify at least one bonus on the deployed host. Offline reload is the simplest to demonstrate.
- Review [the walkthrough](SCALING.md) and [measurements](TESTING.md). No marks or deployment results are assumed.

