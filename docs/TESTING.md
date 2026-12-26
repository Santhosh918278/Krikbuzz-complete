# Reproduce the release checks

The combined release was extracted to a separate directory on 24 December 2026. The local test environment used Linux, Node 24, an existing installation of the locked dependencies, PostgreSQL 19, Redis 8, two Node processes and headless Chromium. Tests ran against a new PostgreSQL schema. The local Docker configuration targets Node 22, PostgreSQL 16 and Redis 7. Windows, Docker Desktop, the hosted deployment, push delivery, microphone services and a real AI account were not available in this run.

| Check | Result |
| --- | --- |
| Formatting, Prisma generation, TypeScript, Vite and migration deploy | Passed |
| Unit tests | 17 passed, including 3,000 seeded deliveries, five-bowler scheduling across 1–50 overs and three mocked provider transports |
| PostgreSQL API and WebSocket tests | 8 subtests passed plus the parent test |
| Demo health and progress | Passed, including sequence order and delivery cadence during the sample |
| Desktop and phone browser | Signup, pick, chat, scorecard, Ask, offline reload and reconnection passed |
| Manual scorer browser | Separate scorer and viewer, lineups, six, undo, wide, catch, change of innings, win and highlights passed |
| AI | Local fallback and mocked success, invalid data and failure handling passed. Live AI requires a provider key. |
| Load | 50 clients across two local instances received 570/570 measured live messages. All ten reconnects recovered three missing deliveries each. No missing, repeated or unordered sequences. |

## Local run

Install Node 22.13+ and Docker Desktop. Open the root folder. For a fresh local environment use these commands in order.

```powershell
npm ci
npm run setup
npm run lint
npm run build
npm test
npm run demo:pair
npm run test:api
npm run check:live
npx playwright install chromium
npm run test:ui
```

The contract test creates a random isolated PostgreSQL schema and drops it after testing. It disables real model and push keys. The browser test adds a disposable fan, a pick and a message. Use a local test database. To run the optional second browser flow, use a disposable local instance. This test archives the active manual game and creates a one-over match. Use the generated local admin settings.

```powershell
$env:TEST_SCORER = "yes"
npm run test:scorer
Remove-Item Env:TEST_SCORER
$env:BASE_URL = "http://localhost:5000,http://localhost:5001"
npm run test:load
Remove-Item Env:BASE_URL
```

In Windows CMD, use `set "TEST_SCORER=yes"`, `set "TEST_SCORER="`, `set "BASE_URL=http://localhost:5000,http://localhost:5001"` and `set "BASE_URL="` instead of PowerShell environment commands. Use one origin for browser tests.

## How latency is measured

The 50-client check samples five deliveries on all sockets, disconnects ten for three deliveries and samples four more with everyone connected after replay. That is 570 live arrivals plus 30 catch-up deliveries. The maximum includes time from the database delivery timestamp through persistence, network transit and JSON parsing on the client. Synchronize the machine and database clocks. Replayed deliveries have older timestamps and are excluded from live timing. Missing, repeated or out-of-order events, socket errors, incomplete replays, negative latency or a maximum of 1,000 ms or more fail the test.

The [release measurement](load-results.json) had a mean of 22.33 ms, P95 of 42 ms, P99 of 49 ms and maximum of 50 ms. These are measurements on one machine. The same test must be run on the actual public URL.

## Hosted verification

On a machine with host dependencies installed, replace the example domain with the actual HTTPS origin that you operate. Do not include the scorer path.

```powershell
$env:BASE_URL = "https://your-domain.example"
$env:REQUIRE_AI = "true"
npm run check:live
npm run test:load
Remove-Item Env:BASE_URL
Remove-Item Env:REQUIRE_AI
```

For a direct provider check, configure one model and key in the local backend environment and run `npm run check:ai`. Use the same model and provider as production. This script sends synthetic test requests through the real adapter and fails if it only gets fallback results. Inspect the hosted app as well. Check the full flow with fresh accounts, independently confirm a blocked message returns 422, and test at least one bonus in an incognito session or on a phone.
