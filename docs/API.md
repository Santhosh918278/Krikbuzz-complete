# HTTP and WebSocket contract

All examples assume the combined server at `http://localhost:5000`. Send JSON with `Content-Type: application/json`. For authenticated calls send `Authorization: Bearer <token>`. All registered users start as `FAN`. Session JWTs expire in 12 hours.

| Method and path | Access | Body or result |
| --- | --- | --- |
| GET /api/health | Public | Exactly `{"status":"ok"}` |
| POST /api/auth/signup | Public | `{email,password,name}` → `{token,user}`, 201 |
| POST /api/auth/login | Public | `{email,password}` → `{token,user}` |
| GET /api/me | Signed in | Public user fields including role |
| GET /api/matches | Public | `{matches:[{id,seq,score,next,status,simulated}]}` |
| GET /api/matches/:id | Public | Snapshot, next prediction, latest 50 balls newest first, previous innings, highlights, public push key and AI configuration flag |
| GET /api/matches/:id/balls?since=7 | Public | `{balls:[...]}`, every seq greater than 7 in ascending order |
| GET /api/matches/:id/predictions | Signed in | `{predictions:[...]}`, your latest 20 picks |
| POST /api/matches/:id/predictions | Signed in | `{"innings":1,"over":2,"bucket":"6-10"}` → `{prediction}`, 201 |
| GET /api/matches/:id/leaderboard | Public | `{leaderboard:[{id,name,points,correct}]}`, top 100 |
| GET /api/matches/:id/chat | Public | `{messages:[...]}`, latest 75 approved messages in chronological order |
| POST /api/matches/:id/chat | Signed in | `{"text":"Great over!"}` → `{message,source}`, 201 |
| POST /api/matches/:id/ask | Public | `{"question":"Who is the top scorer?"}` → `{answer,seq,source}` |
| POST /api/matches/demo/deliveries | Admin | `{"outcome":4,"expectedSeq":12,"bowler":10}` → `{ball}`, 201. Bowler is optional and can change only at an over boundary |
| POST /api/matches/:id/simulate | Admin | Same demo delivery body, or `{}` to generate a random ball on the automatic demo |
| GET /api/admin/status | Admin | Connections, interval, worker queue, Redis and API metrics |
| POST /api/matches/:id/push | Signed in | Browser PushSubscription JSON, 204 |
| POST /api/matches/:id/push/status | Signed in | `{endpoint}` → `{active}` |
| DELETE /api/matches/:id/push | Signed in | `{endpoint}`, 204 |

Use `demo` as the match ID. Read `next.innings` and `next.over` from the snapshot immediately before predicting. Over numbers start at 1. `innings` continues across demo cycles. Only the upcoming over accepts `0-5`, `6-10` or `11+`.

Errors return `{error}`. Expect 400 for invalid fields, 401 for a missing or expired token, 403 for a fan calling the simulator, 404 for an unknown match on match lookup, 409 for an occupied pick or closed window, 422 for blocked chat, 429 for throttling and 503 for unavailable configured moderation.

## PowerShell walkthrough

```powershell
$root = "http://localhost:5000/api"
$match = "$root/matches/demo"
Invoke-RestMethod "$root/health"
$user = @{ name="Test Fan"; email="$(New-Guid)@example.org"; password="$(New-Guid)" }
$login = Invoke-RestMethod "$root/auth/signup" -Method Post -ContentType "application/json" -Body ($user | ConvertTo-Json)
$auth = @{ Authorization = "Bearer $($login.token)" }
$state = Invoke-RestMethod $match
$pick = @{ innings=$state.next.innings; over=$state.next.over; bucket="6-10" }
Invoke-RestMethod "$match/predictions" -Method Post -Headers $auth -ContentType "application/json" -Body ($pick | ConvertTo-Json)
Invoke-RestMethod "$match/ask" -Method Post -ContentType "application/json" -Body '{"question":"Who is the top scorer?"}'
Invoke-RestMethod "$match/balls?since=$($state.seq)"
```

If the over starts before the pick reaches the server, fetch a fresh snapshot. See [WebSocket](WEBSOCKET.md) for the live protocol.


Legacy demo admin outcomes are numbers `0, 1, 2, 3, 4, 6` or strings `"W", "Wd", "Nb"`. Read the current `seq` before submitting. A stale sequence returns 409. The server locks the match row while saving the ball.

## Additional human scoring interface

`GET /api/scorer` returns the active manual game ID and a monotonically increasing revision. Before the first setup it returns `{"id":null,"revision":0}`. To write, POST to `/api/scorer/command` with an admin bearer token. These are example data, not credentials.

```json
{
  "matchId": null,
  "revision": 0,
  "command": {
    "action": "setup",
    "config": {
      "teams": ["Falcons", "Knights"],
      "players": [["Ana","Bea","Cia","Dana","Eva"],["Jay","Sai","Raj","Arun","Liam"]],
      "venue": "City Ground",
      "overs": 5
    }
  }
}
```

Each accepted command returns the current `id` and `revision`. Use that ID as `matchId` and send the returned revision for the next command. A concurrent edit returns 409. Re-read the score before retrying. Setup archives the previous game and creates an isolated `game-<uuid>` ID.

| Command | Fields in the command object |
| --- | --- |
| `setup` | Two different teams, 5–11 unique players per side, venue and 1–50 overs |
| `players` | Zero-based `striker`, `nonStriker` and `bowler` indices. Choose openers before play, then swap the active pair. Change bowlers between overs. |
| `ball` | `entry` as shown below |
| `next` | Start the chase at the innings break |
| `undo` | Reverse the latest active delivery, associated points and affected summary |

```json
{"action":"ball","entry":{"runs":4,"extra":"no_ball","extraRuns":1,"wicket":"none","outPlayer":"striker","boundary":true}}
```

Enter 0–6 batter runs. Use an extra of `none`, `wide`, `no_ball`, `bye` or `leg_bye` with 0–7 extra runs including the penalty. Set `wicket` to `none`, `bowled`, `caught`, `lbw`, `run_out` or `stumped`. The run-out victim can be `striker` or `nonStriker`. The optional `nextBatter` index must identify an unused batter.

Use the returned game ID with the same match, WebSocket, prediction, chat, leaderboard and Ask paths as the demo. The demo-only `simulate` and `deliveries` commands cannot advance a manual game. An undone delivery retains its sequence and has `voided:true` in historical replay. The snapshot excludes voided entries. The private before-image never appears in public responses.
