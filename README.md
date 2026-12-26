# Krikbuzz Live

Watch a simulated T20, predict the next over, chat with fans and ask about the current innings. An admin can also score a separate match. The simulator stays active while the scorer works.

## Run on Windows

Use Node.js 22.13 or newer with npm and Docker Desktop running Linux containers. Unzip to a fresh directory and open the folder containing this file and the root `package.json`. If you have an older Krikbuzz demo on port 5000, first run `npm run stop` in its original folder. This release has its own Compose project and database volume. It will not import your old database.

Double-click **Start-Krikbuzz.cmd** or run the following in the VS Code terminal.

```powershell
npm run demo
```

Docker installs the pinned dependencies, builds both workspaces, migrates PostgreSQL and waits for the health check. The launcher creates a private `backend/.env` only on the first run. Give the first build time to download its images.

| Open in your browser | What to expect |
| --- | --- |
| [Live demo](http://localhost:5000/) | India vs Australia. A new delivery about every 2.4 seconds, even without viewers. |
| [Manual match](http://localhost:5000/scorer) | Admin setup and scoring. Other viewers see the match and fan tabs. |
| [Health](http://localhost:5000/api/health) | `{"status":"ok"}` |
| [Demo snapshot](http://localhost:5000/api/matches/demo) | Increasing sequence, scorecard, latest deliveries and next prediction window. |

Port 5173 is only used by the separate Vite development server. The old `SCORING_MODE` flag has no effect in this release.

## Test logins

| Role | How to sign in |
| --- | --- |
| Viewer | Open either match. Watching and asking questions are public. |
| Fan | Select **Sign in → New here? Create an account**. Use a unique email, display name and a password of 8–72 bytes. Sign out and log back in to verify persistence. |
| Local admin | Use **Sign in** with the generated `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env`. This account is created at startup. |
| Hosted evaluator | Offer self-service fan signup. Provide temporary admin details through a private channel if requested. Never publish privileged credentials. |

For an existing environment, set both admin variables before startup, using an unused email and a strong password of 12–72 bytes. Restart the server. Startup never promotes an existing fan or changes an existing admin password. Use a fresh admin email if necessary. Keep the private environment file when restarting the same Docker volume.

## Try a complete match in two windows

1. Sign in as admin at `/scorer`. Enter two team names, 5–11 distinct players per side, venue and 1–50 overs. Team 1 bats first. Choose one over to test quickly.
2. Open the same page in an incognito window. Create a fan account. Predict the first over before the admin scores the first delivery.
3. Choose the opening pair and bowler, then **Apply players**. Select runs, extras or a dismissal and press **Save delivery**. Extras include the penalty. A no-ball hit for four uses 4 batter runs plus 1 extra. Check the boundary toggle for all-run fours or sixes.
4. After six legal balls, inspect the leaderboard. Undo reverses points for the affected over. Re-enter the corrected delivery and start the chase. Starting a new match archives the old one with its own ID.
5. Ask “Who is the top scorer?” and “What is the weather?” Compare the first answer with the scorecard and check the refusal. After an innings, open **Scorecard** for three highlights.

The same fan features work on the continuous demo and the manual match. The demo only simulates the outcomes described in [Architecture](ARCHITECTURE.md). Manual scoring covers the entered runs, dismissal and extras. The scorer can swap ends to correct run-out crossing. There is no DLS, super over, retirement, penalty-only event or official data feed.

## Enable real AI before evaluation

1. In `backend/.env` set exactly one of `GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY`. Set `AI_MODEL` to a JSON-capable model available on that account. The server has defaults, and provider access can change. The [environment template](backend/.env.example) contains names only.
2. Run `npm run demo` again. After a few balls, look for `source: "ai"` on completed commentary entries. The newest one may still be pending. The admin shield shows provider calls, failures and local commentary counts for the serving instance.
3. To check all four provider features on this computer, run `npm ci`, `npm run db:generate`, then `npm run check:ai`. This explicit check sends five synthetic requests. It fails when the provider is absent, rejects a request or returns unusable output.

The keyless build has local text, a word filter, computed answers and three local highlights. This helps development but does not satisfy the live LLM requirement. A configured provider that fails during chat moderation returns 503. The delivery stream continues independently. At 2.4 seconds per ball, the demo schedules about 36,000 commentary requests per day, even without viewers. Check provider limits and spending before enabling it. User messages, questions, player names and score facts may reach the configured provider. See [AI usage log](AI_USAGE.md) and [guardrails](docs/AI_GUARDRAILS.md).

## Feature status

| Area | Included | Live checks outstanding |
| --- | --- | --- |
| M1–M2 | JWT, bcrypt, server roles, PostgreSQL ball log and scorecard, legal balls, run rate and infinite demo | Check persisted state after a hosted restart |
| M3, G1 | Ordered replay, WebSocket fan-out, Redis support for two instances, 50-client test | Run the load test against the public URL |
| M4 | Atomic over lock, database uniqueness, 10/3/0 scoring and live ranking | Try a prediction in a fresh browser |
| M5 | Match chat, five attempts in ten seconds, 422 moderation and 429 throttling | Check model-backed moderation with a real account |
| M6, G2 | Background commentary, supported current-innings questions, refusals and three verified highlights | Verify real provider outputs |
| M7 | Mobile tabs, live-region updates, keyboard controls, errors, reconnect and empty screens | Review with your target screen reader |
| Bonuses | Offline scorecard PWA, Web Push for wickets, voice input and read-aloud where supported | Test device permissions and delivery over HTTPS |

## Bonus features

- **Offline**. Use the production build. Visit online, wait for a delivery, disable the network and reload the scorecard. It shows the last saved score. Reconnect to recover. The site caches static assets and public score data only.
- **Voice**. In Ask AI, select the microphone on a compatible browser. Review the transcript and submit it. The speaker icon reads answers. Text controls are always available. Speech services depend on browser permissions and network access.
- **Wicket notifications**. With dependencies installed and a generated environment, run `npm run push:keys -- mailto:you@example.com` using your own contact. Restart with `npm run demo`. On localhost or HTTPS, sign in, select the bell and grant permission. A browser subscription follows one selected match. Watch for a wicket and press the bell again to unsubscribe. A delivered notification cannot be recalled by undo.

## Commands from the project root

| Command | Use |
| --- | --- |
| `npm run setup` | Create private local settings, without starting Docker |
| `npm run demo` | Build and start the combined service at port 5000 |
| `npm run demo:pair` | Also start the second instance at port 5001 |
| `npm run stop` | Stop local containers and keep the database |
| `docker compose --env-file backend/.env logs --tail 80 api` | Diagnose startup and migration problems |
| `npm ci` then `npm run build` | Install host dependencies, generate Prisma client, compile server and build React |
| `npm run lint` and `npm test` | Formatting and unit tests |
| `npm run test:api` | Contract tests in a temporary PostgreSQL schema |
| `npm run check:live` and `npm run test:load` | Verify sequence progress and 50 subscribers |
| `npm run test:ui` and `npm run test:scorer` | Browser flows on a disposable instance. Read [Testing](docs/TESTING.md) first. |

For hot reload after stopping the Docker app, use `npm ci`, `npm run setup`, `npm run infra`, `npm run db:generate`, `npm run db:deploy` and `npm run dev`, in order. Open [Vite](http://localhost:5173/). The development proxy forwards the API and WebSocket to port 5000. Use Docker or the built frontend for offline testing.

## Submit

Use [Deployment](docs/DEPLOYMENT.md) and [Submission checklist](docs/SUBMISSION.md). This archive contains source and deployment configuration. Publish to your own GitHub repository and provision a public, always-on host. Keep the project online through 31 January 2027. Record real URLs after verifying them.

[Architecture and data model](ARCHITECTURE.md) · [HTTP API](docs/API.md) · [WebSockets](docs/WEBSOCKET.md) · [AI usage](AI_USAGE.md) · [Tests](docs/TESTING.md) · [Scaling walkthrough](docs/SCALING.md) · [Requirement mapping](docs/EVALUATION.md)
