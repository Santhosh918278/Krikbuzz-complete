import "dotenv/config"
import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { once } from "node:events"
import { setTimeout as sleep } from "node:timers/promises"
import { PrismaClient } from "@prisma/client"
import WebSocket from "ws"
import type { AddressInfo } from "node:net"

async function until(f: () => boolean) {
  const stop = Date.now() + 8000
  while (!f()) {
    if (Date.now() > stop) throw Error("Timed out")
    await sleep(20)
  }
}
// Never clear real match data. Test the checked-in SQL in a random isolated schema.
test("HTTP and WebSocket contract against PostgreSQL", { timeout: 90000 }, async (t) => {
  const schema = "test_" + randomUUID().replaceAll("-", "")
  const url = new URL(process.env.DATABASE_URL!)
  const owner = new PrismaClient()
  await owner.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"')
  url.searchParams.set("schema", schema)
  const admin = { email: "admin@example.org", password: randomUUID() }
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    REDIS_CHANNEL: schema,
    JWT_SECRET: randomUUID(),
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD: admin.password,
    GEMINI_API_KEY: "",
    GROQ_API_KEY: "",
    OPENROUTER_API_KEY: "",
    VAPID_PRIVATE_KEY: "",
    SCORING_MODE: "auto",
  })
  const { db, tick } = await import("../src/db")
  const { createApp } = await import("../src/app")
  const apps: Awaited<ReturnType<typeof createApp>>[] = []
  const sockets: WebSocket[] = []
  t.after(async () => {
    for (const s of sockets) s.terminate()
    for (const a of apps) await a.close()
    await db.$disconnect()
    await owner.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE')
    await owner.$disconnect()
  })
  const sql = readFileSync("prisma/migrations/20261222000000_foundation/migration.sql", "utf8")
  for (const statement of sql.split(";")) if (statement.trim()) await db.$executeRawUnsafe(statement)
  async function start() {
    const app = await createApp(false)
    apps.push(app)
    app.server.listen(0, "127.0.0.1")
    await once(app.server, "listening")
    return "http://127.0.0.1:" + (app.server.address() as AddressInfo).port
  }
  let host = await start()
  const mirror = process.env.REDIS_URL ? await start() : host
  const m = "/api/matches/demo"
  async function call(path: string, body?: unknown, token?: string, base = host) {
    const res = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    })
    return { status: res.status, data: (await res.json()) as any }
  }
  async function open(since: number) {
    const ws = new WebSocket(mirror.replace("http:", "ws:") + "/ws?matchId=demo&since=" + since)
    sockets.push(ws)
    const events: any[] = []
    ws.on("message", (raw) => events.push(JSON.parse(String(raw))))
    await once(ws, "open")
    return events
  }
  const events = await open(0)
  let fan = "",
    adminToken = ""
  await t.test("health, signup, duplicate email, login, roles and mandatory demo", async () => {
    assert.deepEqual((await call("/api/health")).data, { status: "ok" })
    assert.equal((await call("/api/matches")).data.matches[0].id, "demo")
    const body = { name: "Tester", email: "Fan@example.org", password: randomUUID(), role: "ADMIN" }
    const user = await call("/api/auth/signup", body)
    assert.equal(user.status, 201)
    assert.equal(user.data.user.role, "FAN")
    assert(!("passwordHash" in user.data.user))
    assert.equal((await call("/api/auth/signup", body)).status, 409)
    fan = (await call("/api/auth/login", body)).data.token
    adminToken = (await call("/api/auth/login", admin)).data.token
    assert(fan && adminToken)
    assert.equal((await call(m + "/simulate", {})).status, 401)
    assert.equal((await call(m + "/simulate", {}, fan)).status, 403)
    assert.equal((await call(m + "/balls?since=-1")).status, 400)
  })
  await t.test("concurrent predictions, first wide closes over, correct settlement", async () => {
    const p = { innings: 1, over: 1, bucket: "6-10" }
    const req = () => call(m + "/predictions", p, fan)
    assert.deepEqual((await Promise.all([req(), req()])).map((r) => r.status).sort(), [201, 409])
    const first = await tick("demo", true, "Wd")
    assert(first)
    apps[0].hub.ball(first)
    assert.equal((await call(m + "/predictions", p, adminToken)).status, 409)
    for (let i = 0; i < 6; i++) await tick("demo", true, 1)
    const ranks = (await call(m + "/leaderboard")).data.leaderboard
    assert.equal(ranks[0].points, 10)
    assert.equal((await call(m + "/predictions", undefined, fan)).data.predictions[0].actual, 7)
    assert.equal((await call(m + "/predictions", { ...p, over: 2, bucket: "invalid" }, fan)).status, 400)
  })
  await t.test("replay during live delivery, admin simulation, no repeated points", async () => {
    const log = await open(2)
    const result = await call(m + "/deliveries", { outcome: 4, expectedSeq: 7 }, adminToken)
    assert.equal(result.status, 201)
    assert.equal(result.data.ball.seq, 8)
    const rest = (await call(m + "/balls?since=2")).data.balls
    assert.deepEqual(
      rest.map((v: any) => v.seq),
      [3, 4, 5, 6, 7, 8],
    )
    await until(() => log.some((e) => e.type === "ball" && e.seq === 8))
    assert.deepEqual(
      log.filter((v) => v.type === "ball").map((v) => v.seq),
      [3, 4, 5, 6, 7, 8],
    )
    assert.equal((await call(m + "/leaderboard")).data.leaderboard[0].points, 10)
    await until(() => events.some((e) => e.type === "commentary"))
  })
  await t.test("grounded ask and refusal", async () => {
    const ask = async (question: string) => (await call(m + "/ask", { question }, fan)).data.answer
    assert.match(await ask("Who is the top scorer?"), /Top scorer/)
    assert.match(await ask("What is the weather?"), /enough information/)
  })
  await t.test("approved cross-instance chat, 422, sliding 429", async () => {
    assert.equal((await call(m + "/chat", { text: "you idiot" }, fan)).status, 422)
    for (let i = 0; i < 4; i++)
      assert.equal(
        (await call(m + "/chat", { text: "Go team " + i }, fan, i % 2 ? mirror : host)).status,
        201,
      )
    assert.equal((await call(m + "/chat", { text: "Six!" }, fan)).status, 429)
    await until(() => events.filter((e) => e.type === "chat").length === 4)
    assert.equal((await call(m + "/chat")).data.messages.length, 4)
  })
  await t.test("duplicate due ticks serialize, persisted snapshot survives restart", async () => {
    await db.match.update({ where: { id: "demo" }, data: { due: 0 } })
    const rows = await Promise.all([tick(), tick()])
    assert.equal(rows.filter(Boolean).length, 1)
    await apps[0].close()
    const newHost = await start()
    host = newHost
    assert.equal((await call(m, undefined, undefined, newHost)).data.seq, 9)
  })
  await t.test("Admin-only manual matches, isolated fan tools, review and undo", async () => {
    const profile = {
      teams: ["Reds", "Blues"],
      players: [
        ["Ana", "Bea", "Cia", "Dana", "Eva"],
        ["Jay", "Sai", "Raj", "Arun", "Liam"],
      ],
      overs: 1,
      venue: "City Ground",
    }
    const initial = await call("/api/scorer")
    assert.deepEqual(initial.data, { id: null, revision: 0 })
    let matchId: string | null = null,
      revision = 0
    const cmd = (command: object, token = adminToken) =>
      call("/api/scorer/command", { matchId, revision, command }, token)
    const setup = { action: "setup", config: profile }
    assert.equal((await cmd(setup, fan)).status, 403)
    const created = await cmd(setup)
    assert.equal(created.status, 200)
    matchId = created.data.id
    revision = created.data.revision
    const path = "/api/matches/" + matchId
    const pick = { innings: 1, over: 1, bucket: "6-10" }
    assert.equal((await call(path + "/predictions", pick, fan)).status, 201)
    const b = (runs: number) => ({
      action: "ball",
      entry: {
        runs,
        boundary: runs === 4 || runs === 6,
        extra: "none",
        extraRuns: 0,
        wicket: "none",
        outPlayer: "striker",
      },
    })
    const race = await Promise.all([cmd(b(1)), cmd(b(1))])
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
    revision++
    assert.equal((await call(path + "/predictions", pick, adminToken)).status, 409)
    for (let i = 0; i < 5; i++) {
      assert.equal((await cmd(b(1))).status, 200)
      revision++
    }
    assert.equal((await call(path + "/leaderboard")).data.leaderboard[0].points, 10)
    const feed = (await call(path + "/balls?since=0")).data.balls
    assert.equal(feed.length, 6)
    assert.equal(feed[5].over, 1)
    assert(!("_before" in feed[0]))
    assert.match((await call(path + "/ask", { question: "Who is the top scorer?" })).data.answer, /Reds/)
    assert.equal((await cmd({ action: "undo" })).status, 200)
    revision++
    assert.equal((await call(path + "/leaderboard")).data.leaderboard[0].points, 0)
    assert.equal((await call(path + "/balls?since=5")).data.balls[0].voided, true)
    assert.equal((await cmd(b(6))).status, 200)
    revision++
    assert.equal((await call(path + "/leaderboard")).data.leaderboard[0].points, 3)
    const first = (await call(path)).data
    assert.equal(first.seq, 7)
    assert.equal(first.balls.length, 6)
    assert.equal(first.score.runs, 11)
    assert.equal(first.score.manual.phase, "innings_break")
    assert.equal((await cmd({ action: "next" })).status, 200)
    revision++
    assert.equal((await call(path)).data.score.target, 12)
    for (let i = 0; i < 2; i++) {
      assert.equal((await cmd(b(6))).status, 200)
      revision++
    }
    assert.equal((await call(path)).data.score.result, "Blues won by 4 wickets")
    assert.equal((await call(path + "/simulate", {}, adminToken)).status, 409)
    assert.equal((await call(path + "/predictions", { ...pick, innings: 3 }, fan)).status, 409)
    assert.equal((await cmd(setup)).status, 200)
    assert.equal((await call(path)).data.status, "archived")
    assert.equal((await call(m)).data.seq, 9)
  })
  await t.test("Admin can request a demo ball without specifying its outcome", async () => {
    const result = await call(m + "/simulate", {}, adminToken, host)
    assert.equal(result.status, 200)
    assert.equal(result.data.ball.type, "ball")
    assert.equal(result.data.ball.seq, 10)
  })
})
