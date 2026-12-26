# Krikbuzz Live architecture

A long-running Node process serves the compiled React app, Express API, HTTP upgrades for native WebSockets and leased background jobs. PostgreSQL is the source of truth. Both Node instances can advance the demo, but only one transaction can commit a delivery for a given due time.

```mermaid
flowchart TD
  Fans[React and offline scorecard] -->|HTTP and WS| Edge[HTTPS proxy]
  Edge --> API1[Express and WS hub A]
  Edge --> API2[Express and WS hub B]
  API1 <--> Redis[Redis pub/sub]
  Redis <--> API2
  API1 <--> DB[(PostgreSQL)]
  API2 <--> DB
  Clock[Demo timers] --> Lock[Locked match update]
  Admin[Admin scorer] --> Lock
  Lock --> DB
  DB --> Jobs[Leased worker jobs]
  Jobs --> Provider[LLM or Web Push]
  Provider --> Check[Validate model output]
  Check --> DB
```

## Data model

| Table | Identity and responsibility |
| --- | --- |
| User | UUID, unique normalized email, password hash and server-enforced role |
| Match | ID, latest sequence, next due time, JSON state. The private `_scorer` metadata row holds the current manual match ID and revision. |
| Ball | Composite key of match and sequence. Stores outcome, legal status, wickets, over, score snapshot, commentary and source. |
| Prediction | Unique by fan, match, innings and over. Bucket, pending/scored/void state, actual runs and awarded points |
| Chat | Per-match messages with author, moderation source and creation time |
| Job | Unique kind per match and delivery, due time and lease attempts |
| Summary | Unique match and innings with three validated highlights |
| RateWindow | Locked list of recent attempt timestamps for an identity |
| Subscription | Browser endpoint with push keys and current user and match |

[Schema](backend/prisma/schema.prisma) · [SQL migration](backend/prisma/migrations/20261222000000_foundation/migration.sql) · [Entity diagram](docs/DATABASE.md)

## Write paths

- **Automatic match.** `demo` continuously loops fictional 20-over India and Australia innings. The first transaction that sees an expired due timestamp advances the shared row. The default interval is 2,400 ms. Wides and no-balls add runs but do not advance the over. Only legal deliveries update the rate denominator. The score engine handles strike changes, free hits, bowled dismissals, the chase, all-out, tie and a new cycle.
- **Manual match.** Admin setup creates a new game ID, archives the previous score and isolates new predictions and chat. The server locks the private pointer, then the game. A stale revision returns 409. Only actual deliveries increment the sequence. Lineup changes, innings changes and undo advance the revision and trigger a refresh. Undo restores the private before-image, marks the delivery voided, removes obsolete jobs and highlights and rolls back prediction settlement. Already delivered alerts are external side effects.
- **Predictions.** Submissions and deliveries lock the same match row. The first delivery, even a wide, closes the over. A database key prevents duplicate picks. A complete over gives 10, 3 or 0 points according to bucket distance. Unplayed or incomplete overs are void when the innings ends.
- **Fan-out.** Ball, snapshot, jobs and points commit together. The local hub publishes immediately, then Redis distributes across processes. Reconnect resumes after the last applied sequence. Replay pages and an increasing high watermark preserve order, including during new deliveries. The client retains the last 50 deliveries for display. The full log remains queryable.
- **AI.** Workers lease jobs in PostgreSQL with SKIP LOCKED. Chat waits for moderation, but no model call blocks the score transaction. Commentary and summary results are validated before broadcast. Questions only expose verified answers from the saved current innings.

## Trade-offs and operating limits

Full snapshots simplify reconnect and undo at the cost of storage. At 2.4 seconds per delivery the demo records approximately 36,000 deliveries daily. Budget disk, provider quotas and backups accordingly. The single row lock provides predictable prediction closure but may queue at an over boundary. Redis pub/sub is transient. A 350 ms database check repairs missing ball notifications, while reconnect refreshes chat, summaries and rankings. Worker retries can repeat external effects. The browser push topic reduces duplicate notifications.

One hub caps connections at 5,000. For 100,000 fans, measure socket memory, network throughput, reconnect reads, event-loop delay and database lock contention. Spread connections over additional hubs with shared pub/sub, reduce payload sizes and backfill from durable storage. See [capacity walkthrough](docs/SCALING.md), [replay](docs/WEBSOCKET.md) and [cricket rules](docs/ARCHITECTURE.md).
