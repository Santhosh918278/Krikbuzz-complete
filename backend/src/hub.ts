import type { Server } from "node:http"
import { randomUUID } from "node:crypto"
import { WebSocketServer, WebSocket } from "ws"
import Redis from "ioredis"
import { db, publicBall, isMatch } from "./db"
import type { Ball } from "./cricket"
type Peer = { ws: WebSocket; id: string; cursor: number; live: boolean; alive: boolean }
type Event = { type: string; matchId: string; [k: string]: unknown }
export function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  origins: string[],
) {
  if (!origin) return true
  const normalized = origin.replace(/\/+$/, "")
  return (
    origins.map((o) => o.replace(/\/+$/, "")).includes(normalized) ||
    (Boolean(host) && (normalized === `https://${host}` || normalized === `http://${host}`))
  )
}
export function createHub(server: Server, origins: string[]) {
  const clients = new Set<Peer>()
  const rooms = new Map<string, number>()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  const redisUrl = process.env.REDIS_URL
  const options = { enableOfflineQueue: false, maxRetriesPerRequest: 1 }
  const pub = redisUrl ? new Redis(redisUrl, options) : null
  const sub = redisUrl ? new Redis(redisUrl, options) : null
  const channel = process.env.REDIS_CHANNEL || "krikbuzz-live-v1"
  const node = randomUUID()
  const logError = () => console.warn("Redis unavailable. Ball recovery uses PostgreSQL.")
  pub?.on("error", logError)
  sub?.on("error", logError)
  sub?.on("ready", () => {
    void sub.subscribe(channel).catch(logError)
  })
  function send(p: Peer, body: string) {
    if (p.ws.readyState !== WebSocket.OPEN) return false
    if (p.ws.bufferedAmount > 2 * 1024 * 1024) {
      p.ws.close(1013, "Please reconnect")
      return false
    }
    p.ws.send(body)
    return true
  }
  // Slow network or Redis recovery can put many fans at the same cursor.
  // Share only in-flight reads, never a cache of possibly outdated commentary.
  type Page = { seq: number; encoded: string }[]
  const pages = new Map<string, Promise<Page>>()
  function pageAfter(id: string, cursor: number, high: number) {
    const end = Math.min(high, cursor + 64)
    const key = JSON.stringify([id, cursor, end])
    const waiting = pages.get(key)
    if (waiting) return waiting
    const page = db.ball
      .findMany({
        where: { matchId: id, seq: { gt: cursor, lte: end } },
        orderBy: { seq: "asc" },
      })
      .then((rows) => rows.map((b) => ({ seq: b.seq, encoded: JSON.stringify(publicBall(b)) })))
      .finally(() => pages.delete(key))
    pages.set(key, page)
    return page
  }
  // Replay in bounded pages. A room watermark is advanced even while a subscriber
  // is reading history. The transition to live has no await between comparison and assignment.
  async function replay(p: Peer) {
    p.live = false
    try {
      while (p.ws.readyState === WebSocket.OPEN) {
        const high = rooms.get(p.id) ?? p.cursor
        if (high <= p.cursor) {
          p.live = true
          return
        }
        if (p.ws.bufferedAmount > 512 * 1024) {
          await new Promise((resolve) => setTimeout(resolve, 30))
          continue
        }
        const page = await pageAfter(p.id, p.cursor, high)
        if (!page.length) throw Error("gap")
        for (const b of page) {
          if (b.seq !== p.cursor + 1) throw Error("unordered replay")
          if (!send(p, b.encoded)) return
          p.cursor = b.seq
        }
      }
    } catch {
      p.ws.close(1011, "Replay interrupted")
    }
  }
  function accept(e: Event) {
    const id = e.matchId
    if (e.type === "ball") rooms.set(id, Math.max(rooms.get(id) || 0, Number(e.seq)))
    const body = JSON.stringify(e)
    for (const p of clients) {
      if (p.id !== id) continue
      if (e.type !== "ball") {
        if (p.live) send(p, body)
        continue
      }
      const seq = Number(e.seq)
      if (!p.live || seq <= p.cursor) continue
      if (seq !== p.cursor + 1) void replay(p)
      else if (send(p, body)) p.cursor = seq
    }
  }
  sub?.on("message", (_, body) => {
    try {
      const msg = JSON.parse(body)
      if (msg.node !== node) accept(msg.event)
    } catch {
      console.warn("Invalid Redis event")
    }
  })
  function publish(event: Event) {
    accept(event)
    if (pub?.status === "ready")
      void pub.publish(channel, JSON.stringify({ node, event })).catch(logError)
  }
  function ball(b: Ball) {
    publish({ ...b })
  }
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy())
    let url: URL
    try {
      url = new URL(req.url || "/", "http://localhost")
    } catch {
      socket.destroy()
      return
    }
    const id = url.searchParams.get("matchId"),
      value = url.searchParams.get("since") || "0"
    const cursor = Number(value)
    if (
      url.pathname !== "/ws" ||
      !id ||
      !isMatch(id) ||
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(cursor) ||
      clients.size >= 5000 ||
      !isAllowedOrigin(req.headers.origin, req.headers.host, origins)
    ) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n")
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const p = { ws, id, cursor, live: false, alive: true }
      clients.add(p)
      ws.on("close", () => clients.delete(p))
      ws.on("error", () => ws.terminate())
      ws.on("pong", () => {
        p.alive = true
      })
      ws.on("message", () => ws.close(1008, "Read only"))
      db.match
        .findUnique({ where: { id }, select: { seq: true } })
        .then((m) => {
          if (!m || cursor > m.seq) return ws.close(1008, "Invalid match or cursor")
          rooms.set(id, Math.max(rooms.get(id) || 0, m.seq))
          return replay(p)
        })
        .catch(() => ws.close(1011, "Unavailable"))
    })
  })
  const heartbeat = setInterval(() => {
    for (const p of clients) {
      if (!p.alive) p.ws.terminate()
      else {
        p.alive = false
        p.ws.ping()
      }
    }
  }, 20000)
  // A missed publish or a crash after COMMIT cannot leave a silent hole.
  let polling = false
  const repair = setInterval(async () => {
    if (!clients.size || polling) return
    polling = true
    try {
      const ids = [...new Set([...clients].map((p) => p.id))]
      const watermarks = await db.match.findMany({
        where: { id: { in: ids } },
        select: { id: true, seq: true },
      })
      for (const { id, seq } of watermarks) {
        rooms.set(id, Math.max(seq, rooms.get(id) || 0))
        for (const p of clients) if (p.id === id && p.live && p.cursor < seq) void replay(p)
      }
    } catch {
      console.warn("Watermark query failed")
    } finally {
      polling = false
    }
  }, 350)
  return {
    ball,
    publish,
    stats: () => ({ connections: clients.size, redis: sub?.status || "disabled" }),
    close() {
      clearInterval(heartbeat)
      clearInterval(repair)
      pub?.disconnect()
      sub?.disconnect()
      for (const p of clients) p.ws.terminate()
      wss.close()
    },
  }
}
export type Hub = ReturnType<typeof createHub>
