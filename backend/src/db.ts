import "dotenv/config"
import { Prisma, PrismaClient } from "@prisma/client"
import {
  type Ball,
  type Score,
  type Outcome,
  type Bucket,
  deliver,
  points,
  buckets,
  randomBall,
  nextState,
  startInnings,
  predictionWindow,
  closed,
  type Delivery,
} from "./cricket"
export const db = new PrismaClient()
export class Failure extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg)
  }
}
export const interval = Math.min(2700, Math.max(200, Number(process.env.SIMULATOR_INTERVAL_MS) || 2400))
export const roomKey = "_scorer"
export const isMatch = (id: string) => id === "demo" || /^game-[a-f0-9-]{36}$/.test(id)
export const readScore = (row: { state: Prisma.JsonValue }) => row.state as unknown as Score
export const publicBall = (b: {
  payload: Prisma.JsonValue
  commentary: string | null
  source: string | null
}): Ball => {
  const { _before, ...payload } = b.payload as unknown as Record<string, unknown>
  return { ...payload, commentary: b.commentary, source: b.source } as unknown as Ball
}
export async function initMatch(id = "demo") {
  await db.match.upsert({ where: { id }, update: {}, create: { id, state: startInnings() } })
}
export async function getMatch(id: string, client: Prisma.TransactionClient = db) {
  if (!isMatch(id)) throw new Failure(404, "Match not found")
  const m = await client.match.findUnique({ where: { id } })
  if (!m) throw new Failure(404, "Match not found")
  const score = readScore(m)
  return {
    id,
    seq: m.seq,
    score,
    next: predictionWindow(score),
    status: score.manual?.archived ? "archived" : (score.manual?.phase ?? "live"),
    simulated: id === "demo",
    scoringMode: id === "demo" ? "auto" : "manual",
  }
}
// Both writers lock the same row before deciding whether this over has started.
export async function lock(t: Prisma.TransactionClient, id: string) {
  const [m] = await t.$queryRaw<
    { state: Prisma.JsonValue; seq: number; due: bigint; now: bigint }[]
  >`SELECT state, seq, due, floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now FROM "Match" WHERE id=${id} FOR UPDATE`
  if (!m) throw new Failure(404, "Match not found")
  return m
}
export async function predict(
  matchId: string,
  userId: string,
  input: { innings: number; over: number; bucket: Bucket },
) {
  return db.$transaction(async (t) => {
    const m = await lock(t, matchId)
    if (!isMatch(matchId)) throw new Failure(404, "Match not found")
    const score = readScore(m)
    if (closed(score)) throw new Failure(409, "Predictions closed for this match.")
    const open = predictionWindow(score)
    if (input.innings !== open.innings || input.over !== open.over)
      throw new Failure(409, "Predictions are open for the upcoming over only.")
    return t.prediction.create({ data: { userId, matchId, ...input } })
  })
}
export type ManualEntry = { outcome: Outcome; expectedSeq: number; bowler?: number }
export async function tick(matchId = "demo", force = false, outcome?: Outcome, entry?: ManualEntry) {
  return db.$transaction(async (t) => {
    if (matchId !== "demo") throw new Failure(409, "Only the demo can be simulated.")
    const m = await lock(t, matchId)
    if (!force && m.now < m.due) return
    if (entry && entry.expectedSeq !== m.seq)
      throw new Failure(409, "Score changed. Refresh before entering the next ball.")
    const previous = readScore(m)
    const next = nextState(previous)
    if (entry?.bowler !== undefined) {
      const atStart = next.deliveriesInOver === 0
      if (!atStart && entry.bowler !== next.bowler)
        throw new Failure(400, "Change the bowler only at the start of an over.")
      if (
        !next.bowlers[entry.bowler] ||
        next.bowlers[entry.bowler].balls >= 24 ||
        (atStart && entry.bowler === next.lastBowler)
      )
        throw new Failure(400, "Choose an eligible bowler who did not bowl the previous over.")
      next.bowler = entry.bowler
    }
    if (entry?.outcome === "W" && next.freeHit)
      throw new Failure(400, "Bowled is unavailable on a free hit. Select the actual outcome.")
    // next already starts a new innings if the previous one ended.
    const b = deliver(next, m.seq + 1, entry?.outcome ?? outcome ?? randomBall(), matchId, Number(m.now))
    await storeDelivery(t, b, m.now)
    return b
  })
}
export async function rankings(id: string) {
  return db.$queryRaw<
    { id: string; name: string; points: number; correct: number }[]
  >`SELECT u.id,u.name, SUM(p.points)::int AS points,
  COUNT(*) FILTER(WHERE p.points=10)::int AS correct
 FROM "Prediction" p JOIN "User" u ON p."userId"=u.id WHERE p."matchId"=${id}
 GROUP BY u.id,u.name ORDER BY points DESC, correct DESC, u.name ASC, u.id ASC LIMIT 100`
}
export async function limit(id: string, n: number, period: number) {
  const ok = await db.$transaction(async (t) => {
    await t.$executeRaw`INSERT INTO "RateWindow" (id,times,"updatedAt") VALUES (${id},'[]',NOW()) ON CONFLICT DO NOTHING`
    const [row] = await t.$queryRaw<
      { times: number[]; now: bigint }[]
    >`SELECT times, floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now FROM "RateWindow" WHERE id=${id} FOR UPDATE`
    const now = Number(row.now)
    const recent = row.times.filter((v) => v > now - period)
    if (recent.length >= n) return false
    await t.rateWindow.update({ where: { id }, data: { times: [...recent, now] } })
    return true
  })
  if (!ok) throw new Failure(429, "Too many requests. Please wait a few seconds.")
}

export async function storeDelivery(
  t: Prisma.TransactionClient,
  b: Delivery,
  now: bigint,
  before?: Score,
) {
  const { matchId } = b
  const { seq, innings, over, isLegal, isWicket, totalRuns } = b
  await t.ball.create({
    data: {
      matchId,
      seq,
      innings,
      over,
      isLegal,
      isWicket,
      totalRuns,
      payload: JSON.parse(JSON.stringify({ ...b, ...(before ? { _before: before } : {}) })),
    },
  })
  await t.match.update({
    where: { id: matchId },
    data: { seq, state: JSON.parse(JSON.stringify(b.score)), due: now + BigInt(interval) },
  })
  const pending = { matchId, innings, over, status: "pending" }
  if (b.overComplete) {
    for (const bucket of buckets) {
      await t.prediction.updateMany({
        where: { ...pending, bucket },
        data: { status: "scored", actual: b.overTotal, points: points(bucket, b.overTotal) },
      })
    }
  }
  // A chase or an all-out can strand a pick for an over that never starts.
  if (b.score.finished)
    await t.prediction.updateMany({
      where: { matchId, innings, status: "pending" },
      data: { status: "void" },
    })
  const kinds = ["commentary"]
  if (b.score.finished) kinds.push("summary")
  if (isWicket && process.env.VAPID_PRIVATE_KEY) kinds.push("push")
  await t.job.createMany({
    data: kinds.map((kind) => ({ matchId, seq, kind, id: `${matchId}:${seq}:${kind}` })),
  })
}
