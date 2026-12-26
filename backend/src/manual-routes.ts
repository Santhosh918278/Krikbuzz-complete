import { Router } from "express"
import { z } from "zod"
import { Prisma } from "@prisma/client"
import { db, Failure, lock, storeDelivery, readScore, roomKey, rankings } from "./db"
import { randomUUID } from "node:crypto"
import type { Score, Delivery } from "./cricket"
import { requireUser, admin } from "./auth"
import type { Hub } from "./hub"
import {
  type ManualState,
  asScore,
  manualBall,
  setupMatch,
  startChase,
  selectPlayers,
} from "./manual-engine"

const json = (value: unknown) => value as Prisma.InputJsonValue
const name = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[^\u0000-\u001f\u007f]+$/u)
const roster = z
  .array(name)
  .min(5)
  .max(11)
  .refine((a) => new Set(a.map((v) => v.toLowerCase())).size === a.length, "Use unique player names.")
const setup = z.object({
  teams: z.tuple([name, name]).refine((a) => a[0].toLowerCase() !== a[1].toLowerCase()),
  players: z.tuple([roster, roster]),
  overs: z.number().int().min(1).max(50),
  venue: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^\u0000-\u001f\u007f]*$/u),
})
const entry = z.object({
  runs: z.number().int().min(0).max(6),
  extra: z.enum(["none", "wide", "no_ball", "bye", "leg_bye"]),
  extraRuns: z.number().int().min(0).max(7),
  wicket: z.enum(["none", "bowled", "caught", "lbw", "run_out", "stumped"]),
  outPlayer: z.enum(["striker", "nonStriker"]),
  boundary: z.boolean(),
  nextBatter: z.number().int().min(0).max(10).optional(),
})
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup"), config: setup }),
  z.object({ action: z.literal("ball"), entry }),
  z.object({
    action: z.literal("players"),
    striker: z.number().int().min(0).max(10),
    nonStriker: z.number().int().min(0).max(10),
    bowler: z.number().int().min(0).max(10),
  }),
  z.object({ action: z.literal("next") }),
  z.object({ action: z.literal("undo") }),
])
const body = z.object({
  matchId: z.string().nullable(),
  revision: z.number().int().nonnegative(),
  command: action,
})
export async function initScorer() {
  await db.match.upsert({
    where: { id: roomKey },
    update: {},
    create: { id: roomKey, state: { id: null, revision: 0 } },
  })
}
type Current = { id: string | null; revision: number }
export async function currentRoom() {
  const row = await db.match.findUniqueOrThrow({ where: { id: roomKey }, select: { state: true } })
  return row.state as unknown as Current
}
function validate<T>(callback: () => T) {
  try {
    return callback()
  } catch (e) {
    throw new Failure(400, e instanceof Error ? e.message : "Invalid entry")
  }
}
async function undo(t: Prisma.TransactionClient, matchId: string, m: ManualState) {
  const seq = m.history.at(-1)
  if (!seq) throw new Failure(409, "There is no delivery to undo.")
  const where = { matchId_seq: { matchId, seq } }
  const saved = await t.ball.findUniqueOrThrow({ where })
  const payload = saved.payload as unknown as Delivery & { _before: Score }
  const restored = payload._before.manual
  if (!restored || payload.voided) throw new Failure(409, "No restorable delivery.")
  await t.ball.update({ where, data: { payload: json({ ...payload, voided: true }) } })
  const { innings, over } = saved
  await t.job.deleteMany({ where: { matchId, seq } })
  if (payload.score.finished) await t.summary.deleteMany({ where: { matchId, innings } })
  // Restore void picks as well as points on the over just undone.
  await t.prediction.updateMany({
    where: { matchId, innings, over: { gte: over } },
    data: { status: "pending", actual: null, points: 0 },
  })
  return restored
}
export function manualRouter(hub: Hub) {
  const router = Router()
  router.get("/", async (_, res) => {
    res.json(await currentRoom())
  })
  router.post("/command", requireUser, admin, async (req, res) => {
    const { matchId, revision, command } = body.parse(req.body)
    const result = await db.$transaction(async (t) => {
      const ptr = (await lock(t, roomKey)).state as unknown as Current
      if (ptr.id !== matchId || ptr.revision !== revision)
        throw new Failure(409, "Score changed. Review the latest score before saving.")
      const old = matchId ? await lock(t, matchId) : null
      const previous = old ? readScore(old) : null
      const m = previous?.manual
      const fresh = revision + 1
      let delivery: Delivery | undefined
      let id = matchId
      if (command.action === "setup") {
        if (matchId && m) {
          m.archived = true
          await t.match.update({ where: { id: matchId }, data: { state: json(asScore(m)) } })
          await t.prediction.updateMany({
            where: { matchId, status: "pending" },
            data: { status: "void" },
          })
        }
        id = "game-" + randomUUID()
        const next = setupMatch(command.config)
        next.revision = fresh
        await t.match.create({ data: { id, state: json(asScore(next)) } })
      } else {
        if (!matchId || !m || !previous || !old) throw new Failure(409, "Create a match first.")
        if (command.action === "ball") {
          delivery = validate(() => manualBall(m, command.entry, old.seq + 1, matchId, Number(old.now)))
          await storeDelivery(t, delivery, old.now, previous)
        } else {
          const next =
            command.action === "undo"
              ? await undo(t, matchId, m)
              : command.action === "players"
                ? validate(() => selectPlayers(m, command.striker, command.nonStriker, command.bowler))
                : validate(() => startChase(m))
          next.revision = fresh
          await t.match.update({ where: { id: matchId }, data: { state: json(asScore(next)) } })
        }
      }
      const current = { id, revision: fresh }
      await t.match.update({ where: { id: roomKey }, data: { state: current } })
      return { current, delivery }
    })
    if (result.delivery) hub.ball(result.delivery)
    else if (matchId) hub.publish({ type: "score_update", matchId, ...result.current })
    res.json(result.current)
    if (
      matchId &&
      (result.delivery?.overComplete || result.delivery?.score.finished || command.action === "undo")
    ) {
      void rankings(matchId)
        .then((leaderboard) => hub.publish({ type: "leaderboard", matchId, leaderboard }))
        .catch(() => console.warn("Ranking refresh failed"))
    }
  })
  return router
}
