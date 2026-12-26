# Live protocol and replay

Connect via a native WebSocket to `ws://localhost:5000/ws?matchId=demo&since=105`. Use `wss` for TLS. The cursor is the last successfully applied delivery. It must be a non-negative integer no higher than the server sequence. No Socket.IO handshake is used. Clients receive events and send no application frames.

A shortened example delivery looks like this.

```json
{"type":"ball","matchId":"demo","seq":106,"innings":1,"over":17,"ballNumber":2,"isLegal":true,"isWicket":false,"totalRuns":4,"label":"4","score":{"runs":120,"wickets":3,"overs":"16.2"}}
```

A real payload also includes the scorecard, prediction window, current over total and millisecond timestamp. Only **ball events** advance the cursor. `commentary` carries the referenced sequence. `chat` carries an approved message. `leaderboard` carries fresh rankings. `innings_summary` carries three highlights. Ball replay includes any commentary already stored.

```mermaid
sequenceDiagram
  participant F as Fan
  participant H as Hub
  participant P as PostgreSQL
  F->>H: Connect with since 105
  H->>H: Register replaying client
  H->>P: Read committed sequence
  P-->>H: Watermark 108
  H->>P: Read 106 through 108
  H->>H: Live 109 raises watermark
  P-->>H: Ordered page
  H-->>F: Balls 106 through 108
  H->>P: Read through 109
  P-->>H: Ball 109
  H-->>F: Ball 109
  H->>H: Cursor caught up, enable live
  H-->>F: Live ball 110
```

The room tracks a high watermark while PostgreSQL holds the buffered events. The hub reads bounded pages of 64. The final cursor check and transition to live are synchronous. Duplicate events at or below a cursor are ignored. A jump triggers replay. The client also reconnects on any gap. It stores score and cursor together. New users start from a consistent snapshot so they do not download the entire demo history.

Each active instance checks committed watermarks every 350 ms to repair dropped Redis notifications. Ping/pong detects stale sockets. Slow consumers are throttled during replay and closed at the hard send-buffer limit. The client retries with jittered exponential backoff. Chat and rankings are refreshed separately on reconnect. Only ball events have a complete ordered replay guarantee.


## Scorer revisions

The manual match ID comes from `GET /api/scorer`. Manual deliveries follow the same ball sequence protocol. An admin edit to players, undo or innings transition triggers a separate `score_update` notification. The client fetches the authoritative snapshot for these changes. Manual clients also refresh on revision mismatch. A correction preserves sequence ordering by marking the affected historical delivery void. Clients must skip its effect and reconcile with the latest snapshot. Setup changes the current manual game ID. The browser checks the pointer periodically and switches match when it changes.
