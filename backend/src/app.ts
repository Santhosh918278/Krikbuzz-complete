import { manualRouter, initScorer, currentRoom } from "./manual-routes"
import express, { type ErrorRequestHandler } from "express"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { existsSync } from "node:fs"
import helmet from "helmet"
import cors from "cors"
import { Prisma } from "@prisma/client"
import { z } from "zod"
import { auth, admin, seedAdmin, requireUser } from "./auth"
import {
  getMatch,
  db,
  initMatch,
  tick,
  limit,
  rankings,
  publicBall,
  predict,
  Failure,
  interval,
  isMatch,
  type ManualEntry,
} from "./db"
import { buckets } from "./cricket"
import { configured, moderate, answerWithSource, metrics } from "./ai"
import { createHub } from "./hub"
import { worker, validEndpoint, pushKey } from "./workers"

const chatSelect = { id: true, text: true, createdAt: true, user: { select: { id: true, name: true } } }
const base = "/api/matches/:id"
const cursor = z.coerce.number().int().min(0).max(2147483647)
export async function createApp(auto = true) {
  await initMatch()
  await initScorer()
  await seedAdmin()
  const app = express(),
    server = createServer(app)
  const origins = (process.env.FRONTEND_URL || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean)
  const hub = createHub(server, origins)
  const hops = Number(process.env.TRUST_PROXY_HOPS)
  if (Number.isInteger(hops) && hops > 0) app.set("trust proxy", hops)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { "connect-src": ["'self'", "wss:", "ws:"], "img-src": ["'self'", "data:"] },
      },
    }),
  )
  app.use(cors({ origin: origins }), express.json({ limit: "12kb" }))

  let requests = 0,
    errors = 0,
    totalMs = 0,
    lastTick = 0
  app.use((req, res, next) => {
    const start = performance.now(),
      requestId = randomUUID()
    res.setHeader("x-request-id", requestId)
    if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store")
    res.on("finish", () => {
      const ms = Math.round(performance.now() - start)
      requests++
      totalMs += ms
      if (res.statusCode >= 500) errors++
      if (process.env.LOG_HTTP === "true")
        console.log(JSON.stringify({ requestId, method: req.method, status: res.statusCode, ms }))
    })
    next()
  })
  async function step(id: string, force: boolean, entry?: ManualEntry) {
    const b = await tick(id, force, undefined, entry)
    if (!b) return
    hub.ball(b)
    if (process.env.LOG_HTTP === "true")
      console.log(
        JSON.stringify({ event: "ball", seq: b.seq, commitAndPublishMs: Date.now() - b.timestamp }),
      )
    lastTick = Date.now()
    if (b.overComplete || b.score.finished) {
      void rankings(id)
        .then((leaderboard) => hub.publish({ type: "leaderboard", matchId: id, leaderboard }))
        .catch(() => console.warn("Ranking refresh failed"))
    }
    return b
  }
  app.get("/api/health", (_, res) => res.json({ status: "ok" }))
  auth(app)
  app.use("/api/scorer", manualRouter(hub))
  app.param("id", (_, __, next, id) => {
    if (!isMatch(id)) next(new Failure(404, "Match not found"))
    else next()
  })
  app.get("/api/matches", async (_, res) => {
    const { id } = await currentRoom()
    res.json({ matches: await Promise.all((id ? ["demo", id] : ["demo"]).map((m) => getMatch(m))) })
  })
  app.get(base, async (req, res) => {
    const id = String(req.params.id)
    const snapshot = await db.$transaction(
      async (t) => {
        const match = await getMatch(id, t)
        const balls = (
          await t.ball.findMany({ where: { matchId: id }, orderBy: { seq: "desc" }, take: 50 })
        )
          .map(publicBall)
          .filter((b) => !b.voided)
        const previous = await t.ball.findFirst({
          where: {
            matchId: id,
            innings: match.score.innings - 1,
            ...(match.score.manual ? { seq: { in: match.score.manual.history } } : {}),
          },
          orderBy: { seq: "desc" },
        })
        const summary = await t.summary.findFirst({
          where: { matchId: id },
          orderBy: { innings: "desc" },
        })
        return { ...match, balls, previous: previous ? publicBall(previous).score : null, summary }
      },
      { isolationLevel: "RepeatableRead" },
    )
    res.json({ ...snapshot, pushKey, ai: configured() })
  })
  app.get(base + "/balls", async (req, res) => {
    const matchId = String(req.params.id)
    const since = cursor.parse(req.query.since ?? 0)
    const { seq } = await getMatch(matchId)
    // Stream a fixed watermark in pages without buffering the whole match in RAM.
    res.type("json").write('{"balls":[')
    let position = since
    while (position < seq && !res.destroyed) {
      const rows = await db.ball.findMany({
        where: { matchId, seq: { gt: position, lte: seq } },
        orderBy: { seq: "asc" },
        take: 100,
      })
      if (!rows.length) throw Error("Missing ball")
      const chunk =
        (position === since ? "" : ",") + rows.map((row) => JSON.stringify(publicBall(row))).join(",")
      position = rows.at(-1)!.seq
      if (!res.write(chunk))
        await new Promise<void>((resolve) => {
          function done() {
            res.off("drain", done)
            res.off("close", done)
            resolve()
          }
          res.once("drain", done)
          res.once("close", done)
        })
    }
    res.end("]}")
  })
  app.post(base + "/predictions", requireUser, async (req, res) => {
    const input = z
      .object({
        innings: z.number().int().positive(),
        over: z.number().int().min(1).max(50),
        bucket: z.enum(buckets),
      })
      .parse(req.body)
    const prediction = await predict(String(req.params.id), res.locals.user.id, input)
    res.status(201).json({ prediction })
  })
  app.get(base + "/predictions", requireUser, async (req, res) => {
    await getMatch(String(req.params.id))
    const predictions = await db.prediction.findMany({
      where: { matchId: String(req.params.id), userId: res.locals.user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    })
    res.json({ predictions })
  })
  app.get(base + "/leaderboard", async (req, res) => {
    await getMatch(String(req.params.id))
    res.json({ leaderboard: await rankings(String(req.params.id)) })
  })
  app.get(base + "/chat", async (req, res) => {
    await getMatch(String(req.params.id))
    const messages = await db.chat.findMany({
      where: { matchId: String(req.params.id) },
      orderBy: { createdAt: "desc" },
      take: 75,
      select: chatSelect,
    })
    res.json({ messages: messages.reverse() })
  })
  app.post(base + "/chat", requireUser, async (req, res) => {
    const userId = res.locals.user.id,
      matchId = String(req.params.id)
    await limit("chat:" + userId, 5, 10000)
    await getMatch(matchId)
    const { text } = z.object({ text: z.string().trim().min(1).max(320) }).parse(req.body)
    const source = await moderate(text)
    const message = await db.chat.create({ data: { text, source, userId, matchId }, select: chatSelect })
    hub.publish({ type: "chat", matchId, message })
    res.status(201).json({ message, source })
  })
  app.post(base + "/ask", async (req, res) => {
    await limit("ask:" + req.ip, 20, 60000)
    const { question } = z.object({ question: z.string().trim().min(1).max(240) }).parse(req.body)
    const { score, seq } = await getMatch(String(req.params.id))
    res.json({ ...(await answerWithSource(question, score)), seq })
  })
  const outcome = z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(6),
    z.enum(["W", "Wd", "Nb"]),
  ])
  const manualEntry = z.object({
    outcome,
    expectedSeq: z.number().int().min(0),
    bowler: z.number().int().min(0).max(10).optional(),
  })
  app.post(base + "/deliveries", requireUser, admin, async (req, res) => {
    const entry = manualEntry.parse(req.body)
    res.status(201).json({ ball: await step(String(req.params.id), true, entry) })
  })
  // Keep the original endpoint for clients that already use it.
  app.post(base + "/simulate", requireUser, admin, async (req, res) => {
    if (req.body?.outcome !== undefined) {
      res
        .status(201)
        .json({ ball: await step(String(req.params.id), true, manualEntry.parse(req.body)) })
    } else {
      res.json({ ball: await step(String(req.params.id), true) })
    }
  })
  app.get("/api/admin/status", requireUser, admin, async (_, res) => {
    res.json({
      ...hub.stats(),
      interval,
      queue: await db.job.count(),
      ai: configured(),
      metrics,
      requests,
      errors,
      avgMs: Math.round(totalMs / (requests || 1)),
      lastLocalTick: lastTick,
    })
  })
  app.post(base + "/push", requireUser, async (req, res) => {
    if (!pushKey) throw new Failure(503, "Push is not configured")
    await getMatch(String(req.params.id))
    const { endpoint, keys } = z
      .object({
        endpoint: z.string().max(2048).refine(validEndpoint),
        keys: z.object({
          p256dh: z.string().regex(/^[a-zA-Z0-9_-]{87}$/),
          auth: z.string().regex(/^[a-zA-Z0-9_-]{22}$/),
        }),
      })
      .parse(req.body)
    const data = { userId: res.locals.user.id, matchId: String(req.params.id), keys }
    await db.subscription.upsert({ where: { endpoint }, create: { ...data, endpoint }, update: data })
    res.sendStatus(204)
  })
  app.post(base + "/push/status", requireUser, async (req, res) => {
    const sub = await db.subscription.findFirst({
      where: {
        matchId: String(req.params.id),
        userId: res.locals.user.id,
        endpoint: z.string().max(2048).parse(req.body?.endpoint),
      },
      select: { userId: true },
    })
    res.json({ active: Boolean(sub) })
  })
  app.delete(base + "/push", requireUser, async (req, res) => {
    const endpoint = z.string().max(2048).parse(req.body?.endpoint)
    await db.subscription.deleteMany({
      where: { userId: res.locals.user.id, matchId: String(req.params.id), endpoint },
    })
    res.sendStatus(204)
  })
  app.use("/api", (_, res) => res.status(404).json({ error: "Route not found" }))
  const dir = join(__dirname, "../../frontend/dist")
  if (existsSync(join(dir, "index.html"))) {
    app.use(express.static(dir))
    app.get("/{*path}", (_, res) => res.sendFile(join(dir, "index.html")))
  }
  const handler: ErrorRequestHandler = (err, req, res, _next) => {
    if (res.headersSent) {
      res.destroy()
      return
    }
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0].path.join(".") + " " + err.issues[0].message })
      return
    }
    if (err instanceof Failure) {
      res.status(err.status).json({ error: err.message })
      return
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({
        error: req.path.endsWith("signup")
          ? "Email already registered."
          : "You already picked this over.",
      })
      return
    }
    if (err.status === 400 || err.status === 413) {
      res.status(err.status).json({ error: "Invalid body" })
      return
    }
    console.error(
      JSON.stringify({
        event: "server_error",
        code: err.code || err.name,
        requestId: res.getHeader("x-request-id"),
      }),
    )
    res.status(500).json({ error: "Request failed. Please try again." })
  }
  app.use(handler)
  const stop = worker(hub)
  // Sleep until the next due time. Contending replicas back off without
  // continuously locking the prediction row. The DB still makes the decision.
  let active = false,
    wakeAt = 0
  const timer = auto
    ? setInterval(async () => {
        if (active || performance.now() < wakeAt) return
        active = true
        const started = performance.now()
        try {
          const sent = await step("demo", false)
          if (sent) wakeAt = started + interval
          else {
            const [row] = await db.$queryRaw<
              { delay: bigint }[]
            >`SELECT due-floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS delay FROM "Match" WHERE id='demo'`
            wakeAt = performance.now() + Math.max(0, Math.min(interval, Number(row.delay)))
          }
        } catch (e: any) {
          console.error("Simulation failed", e.code || e.name)
        } finally {
          active = false
        }
      }, 50)
    : null
  const clean = setInterval(() => {
    void db.rateWindow
      .deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - 3600000) } } })
      .catch(() => {})
  }, 3600000)
  return {
    server,
    hub,
    step,
    async close() {
      if (timer) clearInterval(timer)
      clearInterval(clean)
      stop()
      hub.close()
      server.closeAllConnections()
      if (server.listening) await new Promise<void>((done) => server.close(() => done()))
    },
  }
}
