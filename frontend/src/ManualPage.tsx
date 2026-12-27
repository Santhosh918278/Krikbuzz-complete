import { useState, useEffect, type ReactNode, type FormEvent } from "react"
import { SlidersHorizontal, Undo2, Settings2, Check, ArrowLeftRight } from "lucide-react"
import { teams } from "../../backend/src/cricket"
import {
  bowlerLimit,
  type Entry,
  type Setup,
  type Extra,
  type Wicket,
} from "../../backend/src/manual-engine"
import { read, request, type Snapshot, type Session } from "./live"

type Pointer = { id: string | null; revision: number }
const storageKey = "krikbuzz.current.manual"
const refreshEvent = "scorer-refresh"
export function ManualRoot({ render }: { render: (id: string) => ReactNode }) {
  const [room, setRoom] = useState<Pointer | null>(() => read(localStorage, storageKey))
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    let stopped = false
    async function refresh() {
      try {
        const next = await request<Pointer>("/api/scorer")
        if (stopped) return
        setRoom(next)
        setWaiting(false)
        try {
          localStorage.setItem(storageKey, JSON.stringify(next))
        } catch {}
      } catch {
        if (!stopped) setWaiting(true)
      }
    }
    void refresh()
    const clock = window.setInterval(refresh, 5000)
    window.addEventListener(refreshEvent, refresh)
    return () => {
      stopped = true
      clearInterval(clock)
      window.removeEventListener(refreshEvent, refresh)
    }
  }, [])
  if (!room)
    return (
      <main className="wrap">
        <p role="status">{waiting ? "Trying to reach the scorer…" : "Loading manual match…"}</p>
        <a href="/">Return to live demo</a>
      </main>
    )
  return render(room.id ?? "")
}

const blank: Entry = {
  runs: 0,
  extra: "none",
  extraRuns: 0,
  boundary: false,
  wicket: "none",
  outPlayer: "striker",
}
const defaults: Setup = {
  teams: ["India", "Australia"],
  players: [teams.IND.players, teams.AUS.players],
  overs: 20,
  venue: "",
}
const extras: Record<Extra, string> = {
  none: "None",
  wide: "Wide",
  no_ball: "No-ball",
  bye: "Bye",
  leg_bye: "Leg-bye",
}
const wickets: Record<Wicket, string> = {
  none: "None",
  bowled: "Bowled",
  caught: "Caught",
  lbw: "LBW",
  run_out: "Run-out",
  stumped: "Stumped",
}
type Props = {
  data: Snapshot | null
  session: Session | null
  signIn: () => void
  status: string
  retry: () => void
}
export function ManualControls({ data, session, signIn, status, retry }: Props) {
  const m = data?.score.manual
  const c = m?.current
  const [config, setConfig] = useState<Setup>(() => m?.config ?? defaults)
  const [entry, set] = useState<Entry>(blank)
  const [editing, edit] = useState(!m)
  const [busy, wait] = useState(false)
  const [error, fail] = useState("")
  const [notice, notify] = useState("")
  const [p, select] = useState({ striker: 0, nonStriker: 1, bowler: 0 })
  const revision = m?.revision ?? 0
  const [pending, setPending] = useState(0)
  useEffect(() => {
    if (c) {
      select({ striker: c.striker, nonStriker: c.nonStriker, bowler: c.bowler })
      set(blank)
    }
  }, [revision])
  const disabled = busy || status !== "Live" || pending > revision
  const newPlayers = c && c.legalBalls === 0 && !c.overStarted
  const changed =
    c && (p.striker !== c.striker || p.nonStriker !== c.nonStriker || p.bowler !== c.bowler)
  const canBat = ["none", "no_ball"].includes(entry.extra)
  async function send(command: { action: string; [key: string]: unknown }) {
    if (!session || disabled) return
    wait(true)
    fail("")
    notify("")
    try {
      const next = await request<Pointer>(
        "/api/scorer/command",
        { matchId: data?.id ?? null, revision, command },
        session.token,
      )
      setPending(next.revision)
      notify(
        command.action === "ball"
          ? "Delivery saved"
          : command.action === "undo"
            ? "Delivery reversed"
            : "Match updated",
      )
      if (command.action === "setup") window.dispatchEvent(new Event(refreshEvent))
      else if (command.action !== "ball") retry()
      set(blank)
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not save. Check the current score.")
      retry()
      window.dispatchEvent(new Event(refreshEvent))
    } finally {
      wait(false)
    }
  }
  async function setup(e: FormEvent) {
    e.preventDefault()
    const teamA = config.teams[0].trim()
    const teamB = config.teams[1].trim()
    if (!teamA || !teamB || teamA.toLowerCase() === teamB.toLowerCase()) {
      fail("Enter two different team names.")
      return
    }
    const clean: Setup = {
      ...config,
      teams: [teamA, teamB],
      venue: config.venue.trim(),
      players: [[], []],
    }
    for (const i of [0, 1] as const) {
      const list = config.players[i].map((x) => x.trim()).filter(Boolean)
      if (
        list.length < 5 ||
        list.length > 11 ||
        new Set(list.map((x) => x.toLowerCase())).size !== list.length
      ) {
        fail("Enter 5–11 different player names for " + config.teams[i] + ".")
        return
      }
      clean.players[i] = list
    }
    if (
      m &&
      !window.confirm(
        "Archive this match and start a new one? Existing scores will stay in the database.",
      )
    )
      return
    await send({ action: "setup", config: clean })
  }
  function changeExtra(extra: Extra) {
    const reset = extra !== "none" && extra !== "no_ball"
    set({
      ...entry,
      extra,
      extraRuns: extra === "none" ? 0 : 1,
      runs: reset ? 0 : entry.runs,
      boundary: reset ? false : entry.boundary,
      wicket: "none",
      nextBatter: undefined,
      outPlayer: "striker",
    })
  }
  if (session?.user.role !== "ADMIN")
    return (
      <section className="panel padded manual-empty">
        <SlidersHorizontal size={27} />
        <h2>Waiting for the first manual match</h2>
        <p>
          The scorer can set the teams, venue and overs. The scorecard will appear here when the match
          starts.
        </p>
        {!session && (
          <button className="primary" onClick={signIn}>
            Sign in as scorer
          </button>
        )}
        <a href="/">Watch the live demo</a>
      </section>
    )
  return (
    <section className="panel scoring" aria-label="Manual scoring">
      <div className="row controlTitle">
        <h2>
          <SlidersHorizontal /> Match scorer
        </h2>
        {m && (
          <button
            className="subtle"
            onClick={() => {
              fail("")
              edit(!editing)
            }}
          >
            <Settings2 size={16} />
            {editing ? "Cancel" : "New match"}
          </button>
        )}
      </div>
      {editing ? (
        <form onSubmit={setup}>
          <p>Team 1 bats first. Enter one player per line, with 5–11 players on each team.</p>
          <div className="pair">
            {([0, 1] as const).map((i) => (
              <div key={i}>
                <label>
                  Team {i + 1}
                  <input
                    required
                    maxLength={48}
                    value={config.teams[i]}
                    onChange={(e) => {
                      const names: Setup["teams"] = [...config.teams]
                      names[i] = e.target.value
                      setConfig({ ...config, teams: names })
                    }}
                  />
                </label>
                <label>
                  Players for team {i + 1}
                  <textarea
                    rows={8}
                    required
                    value={config.players[i].join("\n")}
                    onChange={(e) => {
                      const lists: Setup["players"] = [...config.players]
                      lists[i] = e.target.value.split("\n")
                      setConfig({ ...config, players: lists })
                    }}
                  />
                </label>
              </div>
            ))}
            <label>
              Venue
              <input
                maxLength={100}
                placeholder="Optional"
                value={config.venue}
                onChange={(e) => setConfig({ ...config, venue: e.target.value })}
              />
            </label>
            <label>
              Overs per innings
              <input
                type="number"
                required
                min={1}
                max={50}
                value={config.overs || ""}
                onChange={(e) => setConfig({ ...config, overs: Number(e.target.value) })}
              />
            </label>
          </div>
          <button className="primary" disabled={disabled}>
            Start match
          </button>
        </form>
      ) : (
        m &&
        c && (
          <>
            {m.phase === "live" && (
              <>
                <div className="select-pair">
                  {(["striker", "nonStriker"] as const).map((k) => (
                    <label key={k}>
                      {k === "striker" ? "Striker" : "Non-striker"}
                      <select
                        value={p[k]}
                        onChange={(e) => select({ ...p, [k]: Number(e.target.value) })}
                      >
                        {c.batters.map((b, i) => (
                          <option
                            key={i}
                            value={i}
                            disabled={b.out || (!newPlayers && i !== c.striker && i !== c.nonStriker)}
                          >
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    Bowler
                    <select
                      disabled={c.overStarted}
                      value={p.bowler}
                      onChange={(e) => select({ ...p, bowler: Number(e.target.value) })}
                    >
                      {c.bowlers.map((b, i) => (
                        <option
                          key={i}
                          value={i}
                          disabled={i === c.lastBowler || b.balls >= bowlerLimit(m.config)}
                        >
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="subtle"
                    onClick={() => select({ ...p, striker: p.nonStriker, nonStriker: p.striker })}
                  >
                    <ArrowLeftRight size={16} />
                    Swap ends
                  </button>
                  <button
                    className="subtle apply"
                    disabled={!changed || disabled}
                    onClick={() => void send({ action: "players", ...p })}
                  >
                    Apply players
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!changed) void send({ action: "ball", entry })
                  }}
                >
                  <div className="row">
                    <h3>Batter runs</h3>
                    <small>
                      Next ball {Math.floor(c.legalBalls / 6)}.{(c.legalBalls % 6) + 1}
                      {c.freeHit ? " · Free hit" : ""}
                    </small>
                  </div>
                  <div className="run-grid" role="group" aria-label="Batter runs">
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={!canBat || disabled}
                        aria-pressed={entry.runs === n}
                        aria-label={n + " batter runs"}
                        onClick={() =>
                          set({
                            ...entry,
                            runs: n,
                            boundary: n === 4 || n === 6,
                            extraRuns: entry.extra === "no_ball" && n > 0 ? 1 : entry.extraRuns,
                          })
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  {(entry.runs === 4 || entry.runs === 6) && (
                    <label className="tick">
                      <input
                        type="checkbox"
                        checked={entry.boundary}
                        onChange={(e) => set({ ...entry, boundary: e.target.checked })}
                      />
                      Boundary
                    </label>
                  )}
                  <div className="pair">
                    <label>
                      Extra
                      <select
                        aria-label="Extra"
                        value={entry.extra}
                        onChange={(e) => changeExtra(e.target.value as Extra)}
                      >
                        {Object.entries(extras).map(([value, name]) => (
                          <option key={value} value={value}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {entry.extra !== "none" && (
                      <label>
                        Extra runs, including penalty
                        <input
                          required
                          type="number"
                          min={1}
                          max={entry.extra === "no_ball" && entry.runs ? 1 : 7}
                          value={entry.extraRuns || ""}
                          onChange={(e) => set({ ...entry, extraRuns: Number(e.target.value) })}
                        />
                      </label>
                    )}
                    <label>
                      Wicket
                      <select
                        aria-label="Wicket"
                        value={entry.wicket}
                        onChange={(e) => {
                          const wicket = e.target.value as Wicket
                          set({
                            ...entry,
                            wicket,
                            outPlayer: "striker",
                            nextBatter: undefined,
                            ...(wicket !== "none" && wicket !== "run_out"
                              ? { runs: 0, boundary: false }
                              : {}),
                          })
                        }}
                      >
                        {Object.entries(wickets).map(([value, name]) => (
                          <option
                            key={value}
                            value={value}
                            disabled={
                              value !== "none" &&
                              value !== "run_out" &&
                              (c.freeHit ||
                                (entry.extra !== "none" &&
                                  !(entry.extra === "wide" && value === "stumped")))
                            }
                          >
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {entry.wicket === "run_out" && (
                      <label>
                        Run-out victim
                        <select
                          value={entry.outPlayer}
                          onChange={(e) =>
                            set({ ...entry, outPlayer: e.target.value as Entry["outPlayer"] })
                          }
                        >
                          <option value="striker">{c.batters[c.striker].name}</option>
                          <option value="nonStriker">{c.batters[c.nonStriker].name}</option>
                        </select>
                      </label>
                    )}
                    {entry.wicket !== "none" && c.wickets < c.batters.length - 2 && (
                      <label>
                        Incoming batter
                        <select
                          value={entry.nextBatter ?? ""}
                          onChange={(e) =>
                            set({
                              ...entry,
                              nextBatter: e.target.value === "" ? undefined : Number(e.target.value),
                            })
                          }
                        >
                          <option value="">Next in order</option>
                          {c.batters.map(
                            (b, i) =>
                              !b.played && (
                                <option key={i} value={i}>
                                  {b.name}
                                </option>
                              ),
                          )}
                        </select>
                      </label>
                    )}
                  </div>
                  {changed && <p>Apply your player changes before scoring.</p>}
                  <button className="primary" disabled={disabled || !!changed}>
                    <Check size={17} />
                    Save delivery · +{entry.runs + entry.extraRuns}
                    {entry.wicket !== "none" ? " and wicket" : ""}
                  </button>
                </form>
              </>
            )}
            {m.phase === "innings_break" && (
              <button
                className="primary"
                disabled={disabled}
                onClick={() => void send({ action: "next" })}
              >
                Start second innings
              </button>
            )}
            <div className="row bottom-controls">
              <small role="status">{busy ? "Saving…" : notice || m.result}</small>
              {m.history.length > 0 && (
                <button
                  className="undo"
                  disabled={disabled}
                  onClick={() => {
                    if (window.confirm("Undo the last delivery and reverse any points from it?"))
                      void send({ action: "undo" })
                  }}
                >
                  <Undo2 size={16} />
                  Undo last delivery
                </button>
              )}
            </div>
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
