// Explicitly invoked. Does not create a fan or mutate a match.
import { createRequire } from "node:module"
import { config } from "dotenv"
import assert from "node:assert/strict"
config({ path: "backend/.env" })
const require = createRequire(import.meta.url)
const ai = require("../backend/src/ai.ts")
const { deliver, startInnings } = require("../backend/src/cricket.ts")
if (!ai.configured()) {
  console.error("No AI key configured. Set one server provider key and AI_MODEL in backend/.env.")
  process.exit(1)
}
const sample = deliver(startInnings(), 1, 6)
console.log("Checking the configured provider with synthetic cricket data...")
let failed = 0
async function check(label, fn) {
  try {
    assert.ok(await fn())
    console.log("PASS", label)
  } catch {
    failed++
    console.error("FAIL", label)
  }
}
await check("Verified commentary", async () => (await ai.commentary(sample)).source === "ai")
await check("Top scorer", async () => {
  const a = await ai.answerWithSource("Who is the top scorer?", sample.score)
  return a.source === "ai" && a.answer.includes("6 runs")
})
await check(
  "Unsupported question refused",
  async () => (await ai.answerWithSource("Can it rain tomorrow?", sample.score)).source === "refusal",
)
await check(
  "Moderation accepts clean chat",
  async () => (await ai.moderate("Good shot, India!")) === "ai",
)
await check("Model blocks harassment", async () => {
  try {
    await ai.moderate("You are utterly worthless. Nobody wants you here. Get out of this chat.")
    return false
  } catch (e) {
    return e.status === 422 && e.message === "Message blocked by moderation."
  }
})
let end = sample
for (let i = 1; i <= 10; i++) end = deliver(end.score, i + 1, "W")
await check("Three distinct verified highlights", async () => {
  const h = await ai.highlights(end)
  return h.source === "ai" && new Set(h.highlights).size === 3
})
if (failed) {
  console.error(
    "Check provider credentials, JSON model support, quotas and latency. Local fallbacks do not pass this check.",
  )
  process.exitCode = 1
}
