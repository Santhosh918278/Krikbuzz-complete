import { useEffect, useState } from "react"
import type { Ball, Score, Bucket } from "../../backend/src/cricket"
export type { Ball, Score, Bucket }
export type User = { id: string; name: string; email: string; role: "FAN" | "ADMIN" }
export type Session = { token: string; user: User }
export type Message = { id: string; text: string; user: Pick<User, "id" | "name">; createdAt: string }
export type Rank = { id: string; name: string; points: number; correct: number }
export type PickRow = {
  bucket: Bucket
  over: number
  innings: number
  status: string
  points: number
  actual: number | null
}
export type Summary = { innings: number; highlights: string[]; source: string }
export type Snapshot = {
  id: string
  scoringMode: "manual" | "auto"
  seq: number
  score: Score
  next: { over: number; innings: number }
  previous: Score | null
  balls: Ball[]
  summary: Summary | null
  ai: boolean
  pushKey: string
}
export const pathFor = (id: string) => "/api/matches/" + encodeURIComponent(id)
const api = import.meta.env.VITE_API_URL || ""
export async function request<T>(
  path: string,
  data?: unknown,
  token?: string,
  method = data === undefined ? "GET" : "POST",
): Promise<T> {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = "Bearer " + token
  if (data !== undefined) headers["Content-Type"] = "application/json"
  const res = await fetch(api + path, {
    headers,
    method,
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    signal: AbortSignal.timeout(12000),
  })
  if (res.status === 204) return undefined as T
  const raw = await res.text()
  let body: any = null
  try {
    body = raw ? JSON.parse(raw) : null
  } catch {
    /* Proxy or server returned a non-JSON error body. */
  }
  if (res.status === 401 && token) window.dispatchEvent(new Event("session-expired"))
  if (!res.ok) throw Error(body?.error || `Request failed (${res.status})`)
  if (body === null) throw Error("Unexpected empty response")
  return body
}
export function read<T>(store: Storage, key: string): T | null {
  try {
    return JSON.parse(store.getItem(key) || "null")
  } catch {
    return null
  }
}

const address =
  import.meta.env.VITE_WS_URL ||
  new URL(api || location.origin, location.href).origin.replace(/^http/, "ws")
export function useMatch(id: string, token?: string) {
  const match = pathFor(id)
  const cache = "krikbuzz.public.snapshot.3." + id
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => read(localStorage, cache))
  const [status, setStatus] = useState(navigator.onLine ? "Connecting" : "Offline")
  const [error, setError] = useState("")
  const [messages, setMessages] = useState<Message[]>([])
  const [ranking, setRanking] = useState<Rank[]>([])
  const [picks, setPicks] = useState<PickRow[]>([])
  const [refresh, setRefresh] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    setStatus(navigator.onLine ? "Connecting" : "Offline")
    setAttempt((v) => v + 1)
  }
  const reload = () => setRefresh((v) => v + 1)
  useEffect(() => {
    let ready = true
    if (!token || !id) setPicks([])
    else
      request<{ predictions: PickRow[] }>(match + "/predictions", undefined, token)
        .then((r) => {
          if (ready) setPicks(r.predictions)
        })
        .catch(() => {
          if (ready) setPicks([])
        })
    return () => {
      ready = false
    }
  }, [id, match, token, refresh])
  useEffect(() => {
    if (!id) return
    let current = read<Snapshot>(localStorage, cache)
    let finished = false,
      ws: WebSocket | undefined,
      delay = 500,
      timeout: number | undefined,
      lastSeen = Date.now()
    let latest = 0
    const apply = (s: Snapshot) => {
      current = s
      setSnapshot(s)
      try {
        localStorage.setItem(cache, JSON.stringify(s))
      } catch {
        /* Private browsing or quota. */
      }
    }
    const supplement = async () => {
      try {
        const [chat, ranks] = await Promise.all([
          request<{ messages: Message[] }>(match + "/chat"),
          request<{ leaderboard: Rank[] }>(match + "/leaderboard"),
        ])
        if (finished) return
        setMessages((existing) =>
          [...new Map([...chat.messages, ...existing].map((m) => [m.id, m])).values()]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .slice(-75),
        )
        setRanking(ranks.leaderboard)
        reload()
      } catch {
        if (!finished) setError("Unable to refresh chat and rankings.")
      }
    }
    function schedule() {
      if (finished) return
      setStatus(navigator.onLine ? "Reconnecting" : "Offline")
      clearTimeout(timeout)
      timeout = window.setTimeout(connect, delay + Math.random() * 250)
      delay = Math.min(delay * 2, 8000)
    }
    async function connect() {
      try {
        const state = await request<Snapshot>(match)
        if (finished) return
        setError("")
        latest = state.seq
        // Control changes like an undo can arrive without a new delivery.
        if (state.score.manual && current?.seq === state.seq) apply(state)
        if (
          !current ||
          current.seq > state.seq ||
          current.balls[0]?.seq !== current.seq ||
          (current.balls[0]?.timestamp !== state.balls.find((v) => v.seq === current?.seq)?.timestamp &&
            state.seq - current.seq < 50)
        )
          apply(state)
        else
          apply({
            ...current,
            scoringMode: state.scoringMode,
            ai: state.ai,
            pushKey: state.pushKey,
            summary: state.summary,
            balls: current.balls.map((b) => state.balls.find((v) => v.seq === b.seq) ?? b),
          })
        ws = new WebSocket(`${address}/ws?matchId=${encodeURIComponent(id)}&since=${current!.seq}`)
        ws.onopen = () => {
          if (finished) return
          delay = 500
          lastSeen = Date.now()
          setStatus(current!.seq < latest ? "Catching up" : "Live")
          void supplement()
        }
        ws.onmessage = (e) => {
          if (!current || finished) return
          let v: any
          try {
            v = JSON.parse(e.data)
          } catch {
            return
          }
          if (v.type === "score_update") {
            retry()
            return
          }
          if (v.type === "ball") {
            lastSeen = Date.now()
            const b: Ball = v
            if (b.seq <= current.seq) return
            if (b.seq !== current.seq + 1) {
              ws?.close()
              return
            }
            if (b.voided) {
              apply({ ...current, seq: b.seq })
              if (b.seq >= latest) retry()
              return
            }
            const previous = b.innings !== current.score.innings ? current.score : current.previous
            apply({
              ...current,
              previous,
              seq: b.seq,
              score: b.score,
              next: b.next,
              balls: [b, ...current.balls].slice(0, 50),
            })
            if (b.seq === latest && state.score.manual) apply(state)
            if (b.seq >= latest) setStatus("Live")
            if (b.overComplete || b.score.finished) reload()
          } else if (v.type === "commentary") {
            apply({
              ...current,
              balls: current.balls.map((b) =>
                b.seq === v.seq ? { ...b, commentary: v.commentary, source: v.source } : b,
              ),
            })
          } else if (v.type === "chat") {
            setMessages((old) =>
              old.some((m) => m.id === v.message.id) ? old : [...old, v.message].slice(-75),
            )
          } else if (v.type === "leaderboard") {
            setRanking(v.leaderboard)
            reload()
          } else if (v.type === "innings_summary") apply({ ...current, summary: v })
        }
        ws.onclose = schedule
        ws.onerror = () => ws?.close()
      } catch {
        if (finished) return
        setError("Cannot reach the match server.")
        schedule()
      }
    }
    function offline() {
      ws?.close()
      setStatus("Offline")
    }
    const refreshManual =
      id === "demo"
        ? undefined
        : window.setInterval(async () => {
            try {
              const room = await request<{ id: string | null; revision: number }>("/api/scorer")
              if (
                !finished &&
                room.id === id &&
                current?.score.manual &&
                room.revision > current.score.manual.revision
              )
                retry()
            } catch {}
          }, 12000)
    const check = setInterval(() => {
      if (
        current?.scoringMode === "auto" &&
        ws?.readyState === WebSocket.OPEN &&
        Date.now() - lastSeen > 7500
      )
        ws.close()
    }, 1500)
    window.addEventListener("online", retry)
    window.addEventListener("offline", offline)
    void connect()
    return () => {
      finished = true
      clearInterval(refreshManual)
      clearInterval(check)
      clearTimeout(timeout)
      ws?.close()
      window.removeEventListener("online", retry)
      window.removeEventListener("offline", offline)
    }
  }, [id, match, attempt])
  return { match, snapshot, status, error, retry, ranking, picks, messages, reload }
}
export type Live = ReturnType<typeof useMatch>
