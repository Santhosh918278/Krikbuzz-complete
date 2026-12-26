// Run against one URL, or pass two comma-separated origins to exercise Redis fan-out.
import WebSocket from "ws"
import { setTimeout as sleep } from "node:timers/promises"
import assert from "node:assert/strict"
const origins = (process.env.BASE_URL || "http://localhost:5000")
  .split(",")
  .map((v) => v.replace(/\/$/, ""))
const count = 50
const clients = []
let duplicate = 0,
  missing = 0,
  unordered = 0,
  socketErrors = 0
const timings = []
const worstByBall = new Map()
const path = "/api/matches/demo"
async function latest() {
  const response = await fetch(origins[0] + path, { signal: AbortSignal.timeout(6000) })
  assert(response.ok)
  return (await response.json()).seq
}
async function waitUntil(condition, ms = 25000) {
  const until = Date.now() + ms
  while (!condition()) {
    if (Date.now() > until) throw Error("Timed out waiting for ordered delivery")
    await sleep(20)
  }
}
function connect(c) {
  c.connected = false
  const socket = (c.socket = new WebSocket(
    origins[c.id % origins.length].replace(/^http/, "ws") + "/ws?matchId=demo&since=" + c.last,
  ))
  socket.on("open", () => {
    c.connected = true
  })
  socket.on("error", () => socketErrors++)
  socket.on("message", (buffer) => {
    const b = JSON.parse(String(buffer))
    if (b.type !== "ball") return
    if (b.seq === c.last) {
      duplicate++
      return
    }
    if (b.seq < c.last) {
      unordered++
      return
    }
    if (b.seq > c.last + 1) missing += b.seq - c.last - 1
    c.last = b.seq
    c.times.set(b.seq, Date.now() - b.timestamp)
  })
}
async function phase(start, n, subscribers) {
  const end = start + n
  await waitUntil(() => subscribers.every((c) => c.last >= end))
  for (const c of subscribers)
    for (let seq = start + 1; seq <= end; seq++) {
      const time = c.times.get(seq)
      if (!Number.isFinite(time)) missing++
      else {
        timings.push(time)
        worstByBall.set(seq, Math.max(worstByBall.get(seq) ?? -Infinity, time))
      }
    }
}
try {
  const first = await latest()
  for (let id = 0; id < count; id++) {
    const c = { id, last: first, times: new Map() }
    clients.push(c)
    connect(c)
  }
  await waitUntil(() => clients.every((c) => c.connected))
  const start = await latest()
  await phase(start, 5, clients)
  const reconnect = clients.slice(0, 10)
  for (const c of reconnect) c.socket.terminate()
  const cut = Math.max(...clients.map((c) => c.last))
  await phase(cut, 3, clients.slice(10))
  const watermark = await latest()
  for (const c of reconnect) connect(c)
  await waitUntil(() => reconnect.every((c) => c.connected && c.last >= watermark))
  const replayed = reconnect.filter((c) => [1, 2, 3].every((n) => c.times.has(cut + n))).length
  const resume = await latest()
  await phase(resume, 4, clients)
  timings.sort((a, b) => a - b)
  const pct = (p) => timings[Math.ceil(p * timings.length) - 1]
  const summary = {
    clients: count,
    instances: origins.length,
    allClientBalls: 9,
    partialGroupBalls: 3,
    expectedLive: 570,
    receivedLive: timings.length,
    missing,
    duplicate,
    unordered,
    socketErrors,
    reconnected: replayed,
    replaySuccessPercent: (100 * replayed) / reconnect.length,
    maximumBySequenceMs: Object.fromEntries(worstByBall),
    ms: {
      average: +(timings.reduce((a, b) => a + b, 0) / timings.length).toFixed(2),
      min: timings[0],
      p95: pct(0.95),
      p99: pct(0.99),
      max: pct(1),
    },
  }
  console.log(JSON.stringify(summary, null, 2))
  assert.equal(missing + duplicate + unordered + socketErrors, 0)
  assert.equal(timings.length, 570)
  assert.equal(replayed, 10)
  assert(timings[0] >= 0 && pct(1) < 1000, "Latency target missed or clocks not synchronized")
} finally {
  for (const c of clients) c.socket.terminate()
}
