# Technical walkthrough

## If a fan disconnects at sequence 105

The client persists that sequence with its scorecard. On reconnect it asks for `since=105`. The server reads all later deliveries in ascending order from PostgreSQL. While those pages are being sent, the room watermark can increase. Once both are equal the connection switches to direct delivery with no asynchronous gap. If two clients need the same page concurrently, they share one in-flight query. Each client keeps its own cursor and backpressure limits.

## How the answers stay grounded

The model has a narrow job. The backend computes facts from the scorecard at one sequence. Only complete responses matching those facts pass. The app refuses unsupported requests. Both scores and commentary carry delivery references, so it is possible to audit a decision after the match has moved on.

## What breaks first at 100,000 viewers?

The first likely constraints are connection limits, memory and network fan-out. The current process deliberately caps its WebSocket connections at 5,000. Capacity per server must be measured. For illustration, sending a 3 KiB payload every 2.4 seconds to 100,000 viewers is roughly 128 MB/s or 1.02 Gbit/s before TLS, TCP, chat, replay and retries. A burst after a mobile outage could put more pressure on PostgreSQL than normal streaming.

1. Measure send queue depths, memory per socket, file descriptors, event loop delay, egress and P99 latency. Run geographic tests against the actual deployment.
2. Distribute sockets across a load balancer and multiple dedicated hubs. Forward one publish per instance and fan out locally. Consider smaller incremental payloads with periodic authoritative snapshots.
3. Coalesce replay page reads, add bounded shared caches, apply reconnect jitter and route historical reads to appropriately synchronized replicas. Preserve the ball log and monotonic sequence.
4. At high prediction volume, the single match lock becomes a bottleneck. Measure contention before partitioning picks by over and introducing a separate transactional opening and closing record.
5. Limit expensive chat and AI work. Generate commentary once per ball regardless of viewer count. Monitor provider quotas, worker age, exhausted jobs and database growth.
6. A Redis interruption can delay chat or leaderboard updates. Ball recovery uses the database. For reliable delivery of other event types, add a durable event stream and replay cursors for those types.

These are capacity planning considerations. The included load test uses 50 clients.

