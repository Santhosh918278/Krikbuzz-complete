import { rate, predictionWindow, type Score, type Delivery } from "./cricket"
export type Setup = {
  teams: [string, string]
  players: [string[], string[]]
  overs: number
  venue: string
}
export type Extra = "none" | "wide" | "no_ball" | "bye" | "leg_bye"
export type Wicket = "none" | "bowled" | "caught" | "lbw" | "run_out" | "stumped"
export type Entry = {
  runs: number
  extra: Extra
  extraRuns: number
  wicket: Wicket
  outPlayer: "striker" | "nonStriker"
  boundary: boolean
  nextBatter?: number
}
type Batter = {
  name: string
  runs: number
  balls: number
  fours: number
  sixes: number
  out: boolean
  played: boolean
  dismissal: string
}
type Bowler = { name: string; balls: number; runs: number; wickets: number; maidens: number }
export type Innings = {
  number: number
  batting: 0 | 1
  runs: number
  wickets: number
  legalBalls: number
  extras: number
  striker: number
  nonStriker: number
  bowler: number
  lastBowler: number | null
  overStarted: boolean
  overRuns: number
  count: number
  partnership: number
  lastOver: number | null
  overConceded: number
  freeHit: boolean
  batters: Batter[]
  bowlers: Bowler[]
}
export type ManualState = {
  configured: true
  config: Setup
  current: Innings
  previous: Innings | null
  phase: "live" | "innings_break" | "complete"
  target: number | null
  result: string
  revision: number
  archived?: boolean
  history: number[]
  recent: string[]
}
export type State = ManualState | { configured: false }

function innings(config: Setup, number: number): Innings {
  const batting = (number - 1) as 0 | 1
  return {
    number,
    batting,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    striker: 0,
    nonStriker: 1,
    bowler: 0,
    lastBowler: null,
    overRuns: 0,
    count: 0,
    partnership: 0,
    lastOver: null,
    overStarted: false,
    overConceded: 0,
    freeHit: false,
    batters: config.players[batting].map((name, i) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      played: i < 2,
      dismissal: "",
    })),
    bowlers: config.players[1 - batting].map((name) => ({
      name,
      balls: 0,
      runs: 0,
      wickets: 0,
      maidens: 0,
    })),
  }
}

export function setupMatch(config: Setup): ManualState {
  return {
    configured: true,
    revision: 1,
    config,
    current: innings(config, 1),
    previous: null,
    phase: "live",
    target: null,
    result: "",
    history: [],
    recent: [],
  }
}
export function startChase(state: ManualState): ManualState {
  if (state.phase !== "innings_break") throw Error("The first innings must finish first.")
  const s = structuredClone(state)
  s.previous = s.current
  s.target = s.current.runs + 1
  s.current = innings(s.config, 2)
  s.result = ""
  s.phase = "live"
  s.recent = []
  return s
}
export function bowlerLimit(config: Setup) {
  return Math.ceil(config.overs / 5) * 6
}
// For n overs left after this choice, the last bowler can bowl at most
// floor(n/2) and each other bowler at most ceil(n/2).
function canFinishSchedule(s: ManualState, bowler: number) {
  const c = s.current
  const remaining = s.config.overs - Math.floor(c.legalBalls / 6) - 1
  return (
    c.bowlers.reduce((sum, b, i) => {
      const capacity = Math.floor((bowlerLimit(s.config) - b.balls) / 6) - Number(bowler === i)
      return (
        sum + Math.min(capacity, i === bowler ? Math.floor(remaining / 2) : Math.ceil(remaining / 2))
      )
    }, 0) >= remaining
  )
}
export function selectPlayers(
  state: ManualState,
  striker: number,
  nonStriker: number,
  bowler: number,
): ManualState {
  if (state.phase !== "live") throw Error("The innings is not active.")
  const s = structuredClone(state),
    c = s.current
  if (
    striker === nonStriker ||
    !c.batters[striker] ||
    !c.batters[nonStriker] ||
    c.batters[striker].out ||
    c.batters[nonStriker].out
  )
    throw Error("Choose two different available batters.")
  if (
    !c.bowlers[bowler] ||
    c.bowlers[bowler].balls >= bowlerLimit(s.config) ||
    (c.overStarted && bowler !== c.bowler) ||
    (!c.overStarted && bowler === c.lastBowler)
  )
    throw Error("Choose an eligible bowler at the start of an over.")
  if (!c.overStarted && !canFinishSchedule(s, bowler))
    throw Error(
      "Choose a different bowler so the remaining overs can be completed without consecutive overs.",
    )
  if (c.legalBalls || c.overStarted || c.wickets || c.runs) {
    if (![c.striker, c.nonStriker].includes(striker) || ![c.striker, c.nonStriker].includes(nonStriker))
      throw Error("Swap the active pair or use the incoming batter selector after a wicket.")
  } else
    c.batters.forEach((b) => {
      b.played = false
    })
  c.striker = striker
  c.nonStriker = nonStriker
  c.bowler = bowler
  c.batters[striker].played = true
  c.batters[nonStriker].played = true
  return s
}

export function recordBall(state: ManualState, entry: Entry, seq: number): ManualState {
  if (state.phase !== "live") throw Error("Start the next innings or set up a new match.")
  const { runs, extra, extraRuns, wicket, outPlayer, nextBatter, boundary } = entry
  if (
    !Number.isInteger(runs) ||
    runs < 0 ||
    runs > 6 ||
    !Number.isInteger(extraRuns) ||
    extraRuns < 0 ||
    extraRuns > 7
  )
    throw Error("Invalid run count.")
  if (
    (extra === "none" && extraRuns !== 0) ||
    (extra !== "none" && extraRuns < 1) ||
    (extra !== "none" && extra !== "no_ball" && runs !== 0)
  )
    throw Error("Check batter runs and extras.")
  if (extra === "no_ball" && extraRuns > 1 && runs > 0)
    throw Error("Use either batter runs or additional extras on a no-ball.")
  if (boundary && runs !== 4 && runs !== 6) throw Error("A boundary must be four or six.")
  const s = structuredClone(state),
    c = s.current
  if (!c.overStarted && c.lastBowler === c.bowler)
    throw Error("Select a different bowler for this over.")
  if (c.bowlers[c.bowler].balls >= bowlerLimit(s.config)) throw Error("Bowler has reached the limit.")
  const legal = extra !== "wide" && extra !== "no_ball"
  if (
    wicket !== "none" &&
    wicket !== "run_out" &&
    (runs !== 0 || (extra !== "none" && !(extra === "wide" && wicket === "stumped")) || c.freeHit)
  )
    throw Error("That dismissal is unavailable for this delivery.")
  const dismissed = outPlayer === "striker" ? c.striker : c.nonStriker
  if (wicket !== "none" && wicket !== "run_out" && outPlayer !== "striker")
    throw Error("Only the striker can be dismissed this way.")
  const striker = c.batters[c.striker],
    bowler = c.bowlers[c.bowler]
  const total = runs + extraRuns
  if (wicket === "run_out" && boundary) throw Error("A completed boundary cannot also be a run-out.")
  if (wicket === "stumped" && extra === "wide" && extraRuns !== 1)
    throw Error("A stumping on a wide adds one penalty run.")
  if (s.target !== null && c.runs + total >= s.target && wicket !== "none")
    throw Error("The chase ends once the target is reached. Remove the wicket.")
  if (s.target !== null && c.runs + 1 === s.target && !legal && total > 1)
    throw Error("The penalty run already wins this match.")
  c.overRuns += total
  c.partnership += total
  c.count++
  const completed =
    runs + (extra === "wide" || extra === "no_ball" ? Math.max(0, extraRuns - 1) : extraRuns)
  const conceded = runs + (extra === "wide" || extra === "no_ball" ? extraRuns : 0)
  c.runs += total
  c.extras += extraRuns
  c.overStarted = true
  c.overConceded += conceded
  bowler.runs += conceded
  if (extra !== "wide") striker.balls++
  striker.runs += runs
  if (boundary && runs === 4) striker.fours++
  if (boundary && runs === 6) striker.sixes++
  if (legal) {
    c.legalBalls++
    bowler.balls++
  }
  if (extra === "no_ball") c.freeHit = true
  else if (legal) c.freeHit = false

  if (completed % 2) [c.striker, c.nonStriker] = [c.nonStriker, c.striker]
  if (wicket !== "none") {
    c.wickets++
    c.partnership = 0
    c.batters[dismissed].out = true
    c.batters[dismissed].dismissal = wicket
    if (wicket !== "run_out") bowler.wickets++
    if (c.wickets < c.batters.length - 1 && c.legalBalls < s.config.overs * 6) {
      const available = c.batters.map((b, i) => ({ b, i })).filter(({ b }) => !b.played && !b.out)
      const incoming = nextBatter ?? available[0]?.i
      if (incoming === undefined || !available.some((v) => v.i === incoming))
        throw Error("Choose an unused incoming batter.")
      if (c.striker === dismissed) c.striker = incoming
      else c.nonStriker = incoming
      c.batters[incoming].played = true
    }
  }
  const won = s.target !== null && c.runs >= s.target
  const ended = won || c.wickets >= c.batters.length - 1 || c.legalBalls >= s.config.overs * 6
  if (legal && c.legalBalls % 6 === 0) {
    if (c.overConceded === 0) bowler.maidens++
    c.lastOver = c.overRuns
    c.overRuns = 0
    c.count = 0
    c.overConceded = 0
    c.overStarted = false
    c.lastBowler = c.bowler
    if (!ended) {
      ;[c.striker, c.nonStriker] = [c.nonStriker, c.striker]
      const eligible = c.bowlers
        .map((b, i) => ({ b, i }))
        .filter(
          ({ b, i }) => i !== c.lastBowler && b.balls < bowlerLimit(s.config) && canFinishSchedule(s, i),
        )
        .sort((a, b) => a.b.balls - b.b.balls)
      c.bowler = eligible[0]?.i ?? c.bowler
    }
  }
  if (ended) {
    s.phase = c.number === 1 ? "innings_break" : "complete"
    if (c.number === 1) s.result = s.config.teams[1] + " need " + (c.runs + 1) + " runs to win"
    if (c.number === 2) {
      const first = s.previous!
      s.result = won
        ? s.config.teams[1] + " won by " + (c.batters.length - 1 - c.wickets) + " wickets"
        : c.runs === first.runs
          ? "Match tied"
          : s.config.teams[0] + " won by " + (first.runs - c.runs) + " runs"
    }
  }
  s.history.push(seq)

  const label =
    wicket !== "none"
      ? "W"
      : extra === "none"
        ? String(runs)
        : (total === 1 ? "" : String(total)) +
          { wide: "Wd", no_ball: "Nb", bye: "B", leg_bye: "Lb" }[extra]
  s.recent = [...s.recent, label].slice(-12)
  return s
}

export function overs(balls: number) {
  return Math.floor(balls / 6) + "." + (balls % 6)
}

// A normalized score lets both modes use the same predictions, AI and scorecard.
export function asScore(m: ManualState): Score {
  const c = m.current
  return {
    manual: m,
    innings: c.number,
    cycle: 1,
    batting: c.batting === 0 ? "IND" : "AUS",
    bowling: c.batting === 0 ? "AUS" : "IND",
    target: m.target,
    runs: c.runs,
    wickets: c.wickets,
    legalBalls: c.legalBalls,
    overs: overs(c.legalBalls),
    runRate: rate(c.runs, c.legalBalls),
    extras: c.extras,
    partnership: c.partnership,
    striker: c.striker,
    nonStriker: c.nonStriker,
    bowler: c.bowler,
    lastBowler: c.lastBowler,
    overRuns: c.overRuns,
    deliveriesInOver: c.count,
    freeHit: c.freeHit,
    batters: c.batters,
    bowlers: c.bowlers,
    finished: m.phase !== "live",
    result: m.result,
    lastOver: c.lastOver,
    recent: m.recent,
  }
}
export function manualBall(
  old: ManualState,
  entry: Entry,
  seq: number,
  matchId: string,
  timestamp: number,
): Delivery {
  const m = recordBall(old, entry, seq)
  m.revision = old.revision + 1
  const s = asScore(m),
    prev = old.current
  const over = Math.floor(prev.legalBalls / 6) + 1,
    ballNumber = (prev.legalBalls % 6) + 1
  const totalRuns = entry.runs + entry.extraRuns
  const isLegal = entry.extra !== "wide" && entry.extra !== "no_ball"
  const isWicket = entry.wicket !== "none"
  const victim = prev.batters[entry.outPlayer === "striker" ? prev.striker : prev.nonStriker].name
  return {
    type: "ball",
    matchId,
    seq,
    timestamp,
    entry,
    innings: s.innings,
    over,
    ballNumber,
    ball: over - 1 + "." + ballNumber,
    batter: prev.batters[prev.striker].name,
    nonStriker: prev.batters[prev.nonStriker].name,
    bowler: prev.bowlers[prev.bowler].name,
    batterRuns: entry.runs,
    extraRuns: entry.extraRuns,
    totalRuns,
    runs: totalRuns,
    extraType: entry.extra === "none" ? null : entry.extra,
    label: m.recent.at(-1)!,
    isLegal,
    isWicket,
    ...(isWicket ? { dismissed: victim } : {}),
    dismissalType: isWicket ? entry.wicket : null,
    overTotal: prev.overRuns + totalRuns,
    overComplete: isLegal && ballNumber === 6,
    score: s,
    next: predictionWindow(s),
  }
}
