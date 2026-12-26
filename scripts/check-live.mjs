import assert from "node:assert/strict"
const url = new URL(process.argv[2] || process.env.BASE_URL || "http://localhost:5000")
const root = url.origin
async function get(path) {
  const res = await fetch(root + path, { signal: AbortSignal.timeout(10000) })
  assert.equal(res.status, 200, path + " returned " + res.status)
  return res.json()
}
try {
  assert.deepEqual(await get("/api/health"), { status: "ok" })
  assert((await get("/api/matches")).matches.some((m) => m.id === "demo"))
  const m = "/api/matches/demo"
  const start = await get(m)
  await new Promise((r) => setTimeout(r, 7800))
  const fresh = await get(m)
  const { balls } = await get(m + "/balls?since=" + start.seq)
  assert(fresh.seq >= start.seq + 2, "Demo is not advancing")
  assert(balls.length >= fresh.seq - start.seq, "Incomplete history")
  balls.forEach((b, i) => {
    assert(b.type === "ball" && b.seq === start.seq + i + 1, "Sequence gap")
    if (i) assert(b.timestamp - balls[i - 1].timestamp <= 3000, "Simulator gap exceeds 3 seconds")
  })
  console.log("PASS • health, match list, advancing demo and ordered history on", root)
  const recent = fresh.balls.slice(1, 11)
  const verified = recent.filter((b) => b.source === "ai").length
  console.log("Verified AI commentary on " + verified + " of " + recent.length + " recent deliveries")
  if (!verified) {
    console.warn("Provider-backed commentary unconfirmed. Configure a working server key.")
    if (process.env.REQUIRE_AI === "true") process.exitCode = 1
  }
} catch (err) {
  console.error("FAIL", err.message)
  process.exitCode = 1
}
