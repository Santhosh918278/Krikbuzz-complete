import { useState, useEffect } from "react"
import { createRoot } from "react-dom/client"
import {
  Radio,
  Table2,
  Target,
  MessagesSquare,
  Sparkles,
  Bell,
  BellRing,
  Moon,
  Sun,
  LogOut,
  RefreshCcw,
  ShieldCheck,
} from "lucide-react"
import { Hero, Feed, Scorecard } from "./Match"

import { ManualControls, ManualRoot } from "./ManualPage"
import { Ask, Chat, Predictions, Leaders, Login } from "./Fans"
import { request, useMatch, read, type Session } from "./live"
import "./style.css"
import "./scorer.css"
const tabs = [
  ["Live", Radio],
  ["Scorecard", Table2],
  ["Predict", Target],
  ["Fan chat", MessagesSquare],
  ["Ask AI", Sparkles],
] as const
function App({ id }: { id: string }) {
  const manual = id !== "demo"
  const [session, save] = useState<Session | null>(() => read(sessionStorage, "account")),
    [show, toggle] = useState(false)
  const [dark, theme] = useState(localStorage.getItem("theme") === "dark")
  const [operations, changeOps] = useState<{
    connections: number
    redis: string
    queue: number
    interval: number
    ai: boolean
    metrics: { calls: number; failures: number; local: number }
  } | null>(null)
  const [tab, view] = useState("Live"),
    [alert, notice] = useState(""),
    [ring, setRing] = useState(false)
  const live = useMatch(id, session?.token)
  const match = live.match
  const { snapshot: d, status, error, retry } = live
  const props = { live, session, signIn: () => toggle(true) }
  function login(user: Session | null) {
    changeOps(null)
    save(user)
    if (user) sessionStorage.setItem("account", JSON.stringify(user))
    else sessionStorage.removeItem("account")
    toggle(false)
    notice("")
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light"
    localStorage.setItem("theme", dark ? "dark" : "light")
  }, [dark])
  useEffect(() => {
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((sw) => sw.pushManager?.getSubscription())
        .then(async (sub) => {
          if (sub && session && id) {
            const status = await request<{ active: boolean }>(
              match + "/push/status",
              { endpoint: sub.endpoint },
              session.token,
            )
            setRing(status.active)
          } else setRing(false)
        })
        .catch(() => {})
    if (session)
      void request("/api/me", undefined, session.token).catch((e) => {
        if (e.message.includes("expired") || e.message.includes("Invalid token")) login(null)
      })
  }, [session?.token])
  async function push() {
    if (!session) return toggle(true)
    if (!d?.pushKey || !import.meta.env.PROD)
      return notice("Wicket alerts need a production build and server push keys.")
    if (!("PushManager" in window) || !("serviceWorker" in navigator))
      return notice("This browser does not support push notifications.")
    try {
      const sw = await navigator.serviceWorker.ready
      const old = await sw.pushManager.getSubscription()
      if (old && ring) {
        await request(match + "/push", { endpoint: old.endpoint }, session.token, "DELETE")
        await old.unsubscribe()
        setRing(false)
        notice("Wicket alerts off.")
      } else {
        const permission = await Notification.requestPermission()
        if (permission !== "granted")
          return notice("Allow notifications in your browser to get wicket alerts.")
        const next =
          old ??
          (await sw.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: d.pushKey,
          }))
        try {
          await request(match + "/push", next.toJSON(), session.token)
        } catch (e) {
          if (!old) await next.unsubscribe()
          throw e
        }
        setRing(true)
        notice("Wicket alerts on for this match on this browser.")
      }
    } catch (e: any) {
      notice(e.message)
    }
  }
  useEffect(() => {
    const expired = () => {
      login(null)
      notice("Session expired. Sign in to continue.")
    }
    window.addEventListener("session-expired", expired)
    return () => window.removeEventListener("session-expired", expired)
  }, [])
  async function statusPage() {
    try {
      changeOps(await request("/api/admin/status", undefined, session?.token))
    } catch (e: any) {
      notice(e.message)
    }
  }
  const side =
    tab === "Predict" ? (
      <Chat {...props} />
    ) : (
      <>
        <Predictions {...props} />
        <Leaders {...props} />
      </>
    )
  return (
    <>
      <header>
        <div className="wrap top">
          <button className="brand" aria-label="Krikbuzz home" onClick={() => view("Live")}>
            <img src="/ball.svg" width="34" height="34" alt="" />
            krikbuzz<span>LIVE</span>
          </button>
          <div className="head-tools">
            {session?.user.role === "ADMIN" && (
              <button
                className="icon"
                aria-label="Admin controls"
                title="Admin controls"
                onClick={statusPage}
              >
                <ShieldCheck />
              </button>
            )}
            <button
              className="icon"
              aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
              aria-pressed={dark}
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {id && (
              <button className="icon" aria-label="Wicket alerts" aria-pressed={ring} onClick={push}>
                {ring ? <BellRing /> : <Bell />}
              </button>
            )}
            {session ? (
              <button className="login" aria-label="Sign out" onClick={() => login(null)}>
                <span>{session.user.name.slice(0, 12)}</span> <LogOut size={16} />
              </button>
            ) : (
              <button className="login" onClick={() => toggle(true)}>
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="switcher" role="group" aria-label="Matches">
          <a href="/" aria-current={!manual ? "page" : undefined}>
            <Radio size={16} /> Live demo
          </a>
          <a href="/scorer" aria-current={manual ? "page" : undefined}>
            <ShieldCheck size={16} /> Manual match
          </a>
        </div>
        {operations && session?.user.role === "ADMIN" && (
          <section className="panel padded admin">
            <div className="row">
              <h2>
                <ShieldCheck />
                Server status
              </h2>
              <button onClick={() => changeOps(null)}>Close</button>
            </div>
            <p>
              Interval {operations.interval} ms · Connections {operations.connections} · Redis{" "}
              {operations.redis} · Jobs {operations.queue} · AI {operations.ai ? "configured" : "local"}
            </p>
            <p>
              AI calls on this server {operations.metrics.calls} · Errors {operations.metrics.failures} ·
              Local commentary lines {operations.metrics.local}
            </p>
            <a href="/scorer">Open manual scorer</a>
            <div className="row">
              <button onClick={statusPage}>Refresh status</button>
            </div>
          </section>
        )}
        {alert && (
          <div className="notice" role="status">
            {alert} <button onClick={() => notice("")}>Dismiss</button>
          </div>
        )}
        {error && (
          <div className="notice" role="alert">
            {error}{" "}
            <button onClick={retry}>
              <RefreshCcw size={14} /> Retry
            </button>
          </div>
        )}
        {manual && !id ? (
          <ManualControls
            data={null}
            session={session}
            signIn={props.signIn}
            status="Live"
            retry={retry}
          />
        ) : !d ? (
          <section className="panel padded loader" role="status">
            {status} · Loading match…
          </section>
        ) : (
          <>
            {status !== "Live" && (
              <div className="notice">
                Saved score ·{" "}
                {d.balls[0] ? new Date(d.balls[0].timestamp).toLocaleString() : "No deliveries yet"}
              </div>
            )}
            <Hero data={d} status={status} open={() => view("Scorecard")} />
            {manual && session?.user.role === "ADMIN" && (
              <ManualControls
                data={d}
                session={session}
                signIn={props.signIn}
                status={status}
                retry={retry}
              />
            )}
            <nav aria-label="Match centre">
              {tabs.map(([name, Icon]) => (
                <button
                  key={name}
                  onClick={() => view(name)}
                  aria-current={tab === name ? "page" : undefined}
                >
                  <Icon size={18} />
                  {name}
                </button>
              ))}
            </nav>
            <div className="columns">
              <div className="stack">
                {tab === "Live" ? (
                  <Feed data={d} />
                ) : tab === "Scorecard" ? (
                  <Scorecard data={d} />
                ) : tab === "Predict" ? (
                  <>
                    <Predictions {...props} />
                    <Leaders {...props} />
                  </>
                ) : tab === "Fan chat" ? (
                  <Chat {...props} />
                ) : (
                  <Ask {...props} />
                )}
              </div>
              <aside className="stack">{side}</aside>
            </div>
            <footer>
              Krikbuzz Live · {manual ? "Manual match" : "Simulated T20 cricket"}{" "}
              <span>
                {d.ai ? "AI provider configured" : "Local commentary & rules"} · #{d.seq}
              </span>
            </footer>
          </>
        )}
      </main>
      {show && <Login close={() => toggle(false)} save={login} />}
    </>
  )
}
createRoot(document.getElementById("root")!).render(
  location.pathname.replace(/\/+$/, "") === "/scorer" ? (
    <ManualRoot render={(id) => <App key={id} id={id} />} />
  ) : (
    <App id="demo" />
  ),
)
