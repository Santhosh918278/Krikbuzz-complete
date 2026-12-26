# Architecture and cricket rules

```mermaid
flowchart TD
  Browser[React match centre] -->|HTTP| API[Express API]
  API -->|Auth and chat| DB[(PostgreSQL)]
  API -->|Predict| Lock[Lock match row]
  Timer[Simulator timer] --> Lock
  Lock -->|Atomic changes| DB
  DB -->|Committed deliveries| Hub[WebSocket hub]
  DB -->|Leased jobs| Worker[Background workers]
  Worker --> Provider[Configured LLM]
  Worker -->|Verified results| DB
  Worker --> Hub
  Hub --> Redis[Redis pub/sub]
  Redis --> Peer[Other hubs]
  Hub -->|Live and replay| Browser
```

## Follow a delivery

1. `server.ts` starts the HTTP and WebSocket server. The admin enters observed deliveries in the separate manual room. For the always-on demo `app.ts` runs a timer and replicas check the due timestamp. The PostgreSQL match row lock serializes all writes.
2. `db.ts` reads the saved state, calls the pure function in `cricket.ts`, assigns the next sequence and stores a sequenced delivery snapshot. It updates the score, settles any completed over and inserts jobs in the same transaction.
3. Once the transaction commits, `hub.ts` immediately sends the ball and publishes to other instances. Workers append commentary later. The direct send path never awaits the model.
4. `frontend/src/live.ts` applies only the next sequence. The React views share that data. Public snapshots use local storage. The session token is limited to the browser tab's session storage.

## Cricket rules

India bats first in each fictional T20. The chase ends at target, ten wickets or 120 legal balls. A tied chase remains a tie. The next delivery starts a new cycle under the same match ID. India has odd innings numbers and Australia even ones. The sequence always increases.

The simulator supports dots, singles, doubles, triples, fours, sixes, one-run wides, one-run no-balls, free hits and bowled dismissals. Extras count toward team and over totals. Wides and no-balls do not advance the legal-ball count. Only wides are excluded from batter balls faced in this model. A no-ball carries the free hit past any further illegal deliveries. Each bowler bowls at most four overs. Odd runs and a completed over each change the strike. The simulator omits complex dismissals and byes. The separate manual engine supports run-outs, bowled, caught, LBW, stumped, wides, no-balls, byes and leg-byes. It uses a simplified maximum of ceil(overs/5) overs per bowler and forbids consecutive overs. It assumes completed runs determine strike at a run-out. The admin can swap ends to correct crossing.

Overs display the completed overs and remaining legal deliveries. At 32 legal balls the display reads 5.2. Run rate is `runs × 6 / legalBalls`, shown as zero before the first legal delivery.

## Prediction race

A pick and a delivery lock the same match row. The pick must target the exact upcoming over. The first delivery locks it even if it is a wide. Concurrent duplicate inserts also encounter a composite primary key. Each pending prediction receives 10, 3 or 0 points according to its distance from the actual bucket. Only a completed over is scored. All stranded pending predictions for a finished innings become void. The leaderboard sums stored points and breaks ties by exact hits, name, then ID.

## Authentication

Passwords use bcrypt with cost 12. User lookup after JWT verification makes the saved role authoritative. The public signup validator ignores any requested role. The admin chooses each delivery in manual mode. The scheduler always runs for demo. The manual revision rejects simultaneous or repeated entries after a delivery has been saved.

