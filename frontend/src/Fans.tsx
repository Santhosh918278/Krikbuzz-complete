import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  Trophy,
  Target,
  Send,
  MessagesSquare,
  Sparkles,
  Mic,
  MicOff,
  Volume2,
  Square,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
} from "lucide-react"
import { battingTeamIndex, teamName, closed } from "../../backend/src/cricket"
import { request, type Live, type Session, type Bucket } from "./live"
type Props = { live: Live; session: Session | null; signIn: () => void }
export function Login({ close, save }: { close: () => void; save: (s: Session) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [signup, mode] = useState(false),
    [show, toggle] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("")
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    fail("")
    try {
      save(await request<Session>("/api/auth/" + (signup ? "signup" : "login"), data))
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-label="Account"
    >
      <div className="row">
        <h2>{signup ? "Create account" : "Sign in"}</h2>
        <button aria-label="Close" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      <p>Join the fan chat and make your over predictions.</p>
      <form className="account" onSubmit={submit}>
        {signup && (
          <label>
            Display name
            <input name="name" autoComplete="nickname" required maxLength={48} />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <span className="password">
            <input
              type={show ? "text" : "password"}
              name="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={8}
              required
              placeholder="At least 8 characters"
            />
            <button
              className="icon"
              aria-label="Toggle password"
              type="button"
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </span>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        className="text"
        onClick={() => {
          mode(!signup)
          fail("")
        }}
      >
        {signup ? "Already a fan? Sign in" : "New here? Create an account"}
      </button>
    </dialog>
  )
}
export function Predictions({
  live,
  session,
  signIn,
}: {
  live: Live
  session: Session | null
  signIn: () => void
}) {
  const [pick, choose] = useState<Bucket | null>(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false)
  const next = live.snapshot!.next
  const score = live.snapshot!.score
  const existing = live.picks.find((row) => row.over === next.over && row.innings === next.innings)
  const last = live.picks.find((row) => row.status === "scored")
  useEffect(() => {
    choose(null)
    fail("")
  }, [next.over, next.innings, session?.user.id])
  async function submit() {
    if (!session) {
      signIn()
      return
    }
    if (!pick) return
    wait(true)
    fail("")
    try {
      await request(live.match + "/predictions", { ...next, bucket: pick }, session.token)
      live.reload()
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  if (closed(score))
    return (
      <section className="panel padded">
        <h2>
          <Target />
          Over prediction
        </h2>
        <p>Predictions closed for this match.</p>
        {last && (
          <p>
            Last pick · Over {last.over} · {last.actual} runs · +{last.points} pts
          </p>
        )}
      </section>
    )
  return (
    <section className="panel padded prediction">
      <div className="row">
        <h2>
          <Target />
          Over prediction
        </h2>
        <span className="tag">+10 pts</span>
      </div>
      <p>
        How many runs in{" "}
        <b>
          {teamName(score, battingTeamIndex(next.innings))} over {next.over}
        </b>
        ?
      </p>
      <div className="choices">
        {(["0-5", "6-10", "11+"] as const).map((bucket) => (
          <button
            key={bucket}
            disabled={!!existing || busy}
            aria-pressed={(existing?.bucket || pick) === bucket}
            onClick={() => choose(bucket)}
          >
            {bucket.replace("-", "–")}
          </button>
        ))}
      </div>
      {existing ? (
        <p className="saved">
          <CheckCircle2 size={18} />
          Prediction saved · {existing.bucket} runs
        </p>
      ) : (
        <button
          className="primary"
          onClick={submit}
          disabled={busy || (!!session && !pick) || live.status !== "Live"}
        >
          {busy ? "Saving…" : session ? "Lock prediction" : "Sign in to predict"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <small>
        {last
          ? `Over ${last.over} · ${last.actual} runs · +${last.points} pts`
          : "Exact pick +10 pts · Adjacent range +3 pts"}
      </small>
      {live.picks.length > 0 && (
        <details>
          <summary>My predictions</summary>
          {live.picks.map((row) => (
            <p key={row.innings + "-" + row.over}>
              #{Math.ceil(row.innings / 2)} · {teamName(score, battingTeamIndex(row.innings))} {row.over}{" "}
              · {row.bucket} · {row.status === "scored" ? `+${row.points} pts` : row.status}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}
export function Leaders({ live, session }: Props) {
  return (
    <section className="panel padded">
      <h2>
        <Trophy />
        Leaderboard
      </h2>
      <div className="ranks">
        {live.ranking.length === 0 ? (
          <p className="empty">Be the first to predict an over.</p>
        ) : (
          live.ranking.map((r, i) => (
            <div className={"rank " + (session?.user.id === r.id ? "me" : "")} key={r.id}>
              <span>{i + 1}</span>
              <b>
                {r.name}
                {session?.user.id === r.id ? " (you)" : ""}
              </b>
              <small>{r.correct} exact</small>
              <strong>{r.points} pts</strong>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
export function Chat({ live, session, signIn }: Props) {
  const [draft, set] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false)
  const log = useRef<HTMLDivElement>(null),
    bottom = useRef(true)
  useEffect(() => {
    if (bottom.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [live.messages])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!session) {
      signIn()
      return
    }
    if (!draft.trim()) return
    fail("")
    wait(true)
    try {
      await request(live.match + "/chat", { text: draft.trim() }, session.token)
      set("")
      bottom.current = true
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel padded chat">
      <div className="row">
        <h2>
          <MessagesSquare />
          Fan chat
        </h2>
        <small>Moderated</small>
      </div>
      <div
        role="log"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget
          bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
        className="conversation"
      >
        {!live.messages.length && (
          <p className="empty">Start the conversation. What did you think of that over?</p>
        )}
        {live.messages.map((m) => (
          <div key={m.id}>
            <b>{m.user.name}</b>{" "}
            <small>
              {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </small>
            <p>{m.text}</p>
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!session ? (
        <button className="primary" onClick={signIn}>
          Sign in to chat
        </button>
      ) : (
        <form onSubmit={submit} className="entry">
          <input
            placeholder="Say something…"
            aria-label="Message"
            maxLength={320}
            value={draft}
            onChange={(e) => set(e.target.value)}
            required
          />
          <button
            className="square"
            aria-label="Send message"
            disabled={busy || !draft.trim() || live.status !== "Live"}
          >
            <Send size={18} />
          </button>
        </form>
      )}
    </section>
  )
}
export function Ask({ live }: Props) {
  const [q, set] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [listening, listen] = useState(false),
    [speakingId, speak] = useState<number | null>(null)
  const [rows, save] = useState<
    { id: number; question: string; answer: string; seq: number; source?: string }[]
  >([])
  const nextId = useRef(0)
  const mic = useRef<any>(null)
  const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  const voice = "speechSynthesis" in window
  useEffect(
    () => () => {
      mic.current?.abort()
      if (voice) window.speechSynthesis.cancel()
    },
    [voice],
  )
  async function ask(question: string) {
    if (busy || !question.trim()) return
    wait(true)
    fail("")
    try {
      const reply = await request<{ answer: string; seq: number }>(live.match + "/ask", { question })
      save((r) => [{ id: ++nextId.current, question, ...reply }, ...r].slice(0, 10))
      set("")
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  function record() {
    if (listening) {
      mic.current?.stop()
      return
    }
    try {
      const m = (mic.current = new Recognition())
      m.lang = "en-IN"
      m.onresult = (e: any) => set(e.results[0][0].transcript)
      m.onerror = () => fail("Microphone unavailable. Type your question below.")
      m.onend = () => listen(false)
      m.start()
      listen(true)
      fail("")
    } catch {
      fail("Voice input is unavailable in this browser.")
    }
  }
  function readAloud(id: number, text: string) {
    window.speechSynthesis.cancel()
    if (speakingId === id) {
      speak(null)
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onend = utterance.onerror = () => speak((curr) => (curr === id ? null : curr))
    speak(id)
    window.speechSynthesis.speak(utterance)
  }
  return (
    <section className="panel padded ask">
      <h2>
        <Sparkles />
        Ask the match
      </h2>
      <p>Ask about this innings. Answers use the saved scorecard.</p>
      <div className="suggestions">
        {[
          "Who is the top scorer?",
          "What is the run rate?",
          "How many sixes?",
          "Who has taken the most wickets?",
          "Runs in the last over?",
        ].map((v) => (
          <button key={v} disabled={busy || live.status !== "Live"} onClick={() => ask(v)}>
            {v}
          </button>
        ))}
      </div>
      <form
        className="entry"
        onSubmit={(e) => {
          e.preventDefault()
          void ask(q)
        }}
      >
        <input
          aria-label="Question"
          placeholder={listening ? "Listening…" : "Ask a question…"}
          value={q}
          maxLength={240}
          onChange={(e) => set(e.target.value)}
        />
        {Recognition && (
          <button
            aria-label={listening ? "Stop recording" : "Voice question"}
            className="icon"
            type="button"
            onClick={record}
          >
            {listening ? <MicOff /> : <Mic />}
          </button>
        )}
        <button
          className="square"
          aria-label="Ask question"
          disabled={!q.trim() || busy || live.status !== "Live"}
        >
          <Send size={18} />
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {busy && <p>Checking the scorecard…</p>}
        {rows.map((r) => (
          <div className="answer" key={r.id}>
            <b>{r.question}</b>
            <p>{r.answer}</p>
            <small>
              Through delivery #{r.seq} ·{" "}
              {r.source === "ai" ? "AI verified" : r.source === "refusal" ? "Unavailable" : "Scorecard"}
            </small>
            {voice && (
              <button
                aria-label={speakingId === r.id ? "Stop audio" : "Read aloud"}
                className="icon"
                onClick={() => readAloud(r.id, r.answer)}
              >
                {speakingId === r.id ? <Square /> : <Volume2 />}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
