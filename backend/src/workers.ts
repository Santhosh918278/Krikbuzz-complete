import webpush from "web-push"
import { db, publicBall, lock, readScore } from "./db"
import { commentary, highlights } from "./ai"
import type { Hub } from "./hub"
import { teamName, type Ball } from "./cricket"
import type { Job } from "@prisma/client"

export const pushKey =
  process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_SUBJECT
    ? process.env.VAPID_PUBLIC_KEY
    : ""
if (pushKey) webpush.setVapidDetails(process.env.VAPID_SUBJECT!, pushKey, process.env.VAPID_PRIVATE_KEY!)
export function validEndpoint(url: string) {
  try {
    const u = new URL(url)
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        u.hostname,
      )
    )
  } catch {
    return false
  }
}
async function notify(b: Ball) {
  if (!pushKey) return
  const subs = await db.subscription.findMany({ where: { matchId: b.matchId } })
  const body = JSON.stringify({
    seq: b.seq,
    url: b.score.manual ? "/scorer" : "/",
    title: `Wicket! ${teamName(b.score)} ${b.score.runs}/${b.score.wickets}`,
    body: `${b.dismissed ?? b.batter} · ${b.dismissalType?.replaceAll("_", " ") || "out"} • ${b.score.overs} overs`,
  })
  for (let i = 0; i < subs.length; i += 20) {
    await Promise.all(
      subs.slice(i, i + 20).map(async (sub) => {
        if (!validEndpoint(sub.endpoint)) return
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys as { p256dh: string; auth: string } },
            body,
            { TTL: 60, timeout: 5000, topic: "wicket-" + b.seq },
          )
        } catch (e: any) {
          if ([404, 410].includes(e.statusCode))
            await db.subscription.deleteMany({ where: { endpoint: sub.endpoint } })
          else console.warn("Push failed", e.statusCode)
        }
      }),
    )
  }
}
// Postgres job leases survive a crash. SKIP LOCKED lets replicas share the work.
async function processJob(hub: Hub) {
  const [job] = await db.$queryRaw<
    Job[]
  >`UPDATE "Job" SET due=NOW()+interval '60 seconds', attempts=attempts+1
 WHERE id=(SELECT id FROM "Job" WHERE due<=NOW() AND attempts<5 ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`
  if (!job) return
  const { matchId, seq, kind } = job
  const where = { matchId_seq: { matchId, seq } }
  const b = publicBall(await db.ball.findUniqueOrThrow({ where }))
  if (b.voided) {
    await db.job.deleteMany({ where: { id: job.id } })
    return
  }
  if (kind === "commentary" && !b.commentary) {
    const data = await commentary(b)
    await db.ball.update({ where, data })
    hub.publish({ type: "commentary", matchId, seq, ...data })
  } else if (kind === "summary") {
    const { innings } = b
    const data = await highlights(b)
    const valid = await db.$transaction(async (t) => {
      if (b.score.manual && !readScore(await lock(t, matchId)).manual?.history.includes(seq))
        return false
      await t.summary.upsert({
        where: { matchId_innings: { matchId, innings } },
        create: { matchId, innings, ...data },
        update: data,
      })
      return true
    })
    if (valid) hub.publish({ type: "innings_summary", matchId, innings, ...data })
  } else if (kind === "push") await notify(b)
  await db.job.deleteMany({ where: { id: job.id } })
}
export function worker(hub: Hub) {
  let busy = 0
  const timer = setInterval(() => {
    if (busy >= 4) return
    busy++
    void processJob(hub)
      .catch(() => console.warn("Worker error. Pending job will be retried."))
      .finally(() => busy--)
  }, 250)
  return () => clearInterval(timer)
}
