# Persistence

The source of truth is `backend/prisma/schema.prisma`. The initial SQL is checked into `backend/prisma/migrations`. Run `npm run db:deploy` to apply it to a fresh database.

```mermaid
erDiagram
  USER ||--o{ PREDICTION : places
  USER ||--o{ CHAT : writes
  USER ||--o{ SUBSCRIPTION : subscribes
  MATCH ||--o{ BALL : stores
  MATCH ||--o{ PREDICTION : scores
  MATCH ||--o{ CHAT : groups
  MATCH ||--o{ SUMMARY : concludes
```

`Match.state` is a transactional JSON scorecard. Each `Ball.payload` carries the delivery and the score at that exact sequence, so replay never needs to recompute the innings. The demo uses TypeScript rosters. Manual rosters live in the match JSON. The private _scorer row points to the latest game with an integer revision. Storing full snapshots trades additional disk use for simple replay. The delivery primary key is `(matchId,seq)`. A second index covers innings and over queries.

`Prediction` is keyed by user, match, innings and over. `Summary` is keyed by match and innings. `Job` is a transactional outbox for commentary, summaries and push attempts. A unique job ID includes match, sequence and kind. A worker leases a job for 60 seconds with row-level locking and skips other workers' claims. Database failures leave it eligible for retry, up to five claims. Investigate exhausted records before requeuing.

`RateWindow` holds recent request timestamps per user or IP. A row lock makes the rolling limit shared across instances even when Redis is down. Old windows are periodically removed. Redis handles live events. Database storage preserves ball history across restarts.

Before altering an existing production database, back it up and review the migration SQL. For development changes, use `npx prisma migrate dev --name change_name` from the backend workspace and commit the generated migration.

