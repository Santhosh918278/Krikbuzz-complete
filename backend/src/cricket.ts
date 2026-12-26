import type { ManualState, Entry } from "./manual-engine"
export const buckets = ["0-5", "6-10", "11+"] as const
export type Bucket = (typeof buckets)[number]
export function bucketFor(runs: number) {
  return runs <= 5 ? buckets[0] : runs <= 10 ? buckets[1] : buckets[2]
}
export function points(bucket: Bucket, actual: number) {
  return [10, 3, 0][Math.abs(buckets.indexOf(bucket) - buckets.indexOf(bucketFor(actual)))]
}
export function overs(balls: number) {
  return Math.floor(balls / 6) + "." + (balls % 6)
}
export function rate(runs: number, balls: number) {
  return balls ? +((runs * 6) / balls).toFixed(2) : 0
}
export function strikeRate(runs: number, balls: number) {
  return balls ? +((runs * 100) / balls).toFixed(2) : 0
}
export function economy(runs: number, balls: number) {
  return rate(runs, balls)
}
export function requiredRunRate(target: number, runs: number, remainingBalls: number) {
  return remainingBalls > 0 ? +(((target - runs) * 6) / remainingBalls).toFixed(2) : null
}
export const teams = {
  IND: {
    name: "India",
    players: [
      "A. Mehra",
      "R. Dev",
      "V. Reddy",
      "S. Iyer",
      "K. Kapoor",
      "N. Patil",
      "A. Gill",
      "M. Rao",
      "D. Shah",
      "P. Sen",
      "J. Kumar",
    ],
  },
  AUS: {
    name: "Australia",
    players: [
      "L. Reid",
      "O. Blake",
      "C. Hayes",
      "N. Ford",
      "M. Clarke",
      "B. Hart",
      "S. Brooks",
      "T. Reed",
      "J. Hall",
      "R. Cole",
      "W. Lane",
    ],
  },
}
export type Team = keyof typeof teams
export type Outcome = 0 | 1 | 2 | 3 | 4 | 6 | "W" | "Wd" | "Nb"
export function randomBall(rng = Math.random): Outcome {
  const x = rng() * 100
  return x < 29
    ? 0
    : x < 61
      ? 1
      : x < 70
        ? 2
        : x < 71
          ? 3
          : x < 83
            ? 4
            : x < 89
              ? 6
              : x < 94
                ? "W"
                : x < 98
                  ? "Wd"
                  : "Nb"
}
export function startInnings(innings = 1, target: number | null = null) {
  const batting: Team = innings % 2 ? "IND" : "AUS",
    bowling: Team = batting === "IND" ? "AUS" : "IND"
  return {
    innings,
    cycle: Math.ceil(innings / 2),
    batting: batting as Team,
    bowling: bowling as Team,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
    extras: 0,
    partnership: 0,
    striker: 0,
    nonStriker: 1,
    bowler: 10,
    lastBowler: null as number | null,
    overRuns: 0,
    deliveriesInOver: 0,
    freeHit: false,
    batters: teams[batting].players.map((name, i) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      played: i < 2,
    })),
    bowlers: teams[bowling].players.map((name) => ({ name, balls: 0, runs: 0, wickets: 0, maidens: 0 })),
    finished: false,
    result: "",
    lastOver: null as number | null,
    recent: [] as string[],
  }
}
export type Score = ReturnType<typeof startInnings> & { manual?: ManualState }
export function battingTeamIndex(innings: number): 0 | 1 {
  return innings % 2 ? 0 : 1
}
export function teamName(s: Score, index = battingTeamIndex(s.innings)) {
  return s.manual?.config.teams[index] ?? (index === 0 ? "India" : "Australia")
}
export function maxBalls(s: Score) {
  return (s.manual?.config.overs ?? 20) * 6
}
export function closed(s: Score) {
  return (
    s.manual?.phase === "complete" ||
    s.manual?.archived ||
    !!(
      s.manual &&
      s.innings === 2 &&
      s.deliveriesInOver > 0 &&
      Math.floor(s.legalBalls / 6) + 1 >= s.manual.config.overs
    )
  )
}
export function predictionWindow(s: Score) {
  if (s.finished) return { innings: s.innings + 1, over: 1 }
  const over = Math.floor(s.legalBalls / 6) + 1 + Number(s.deliveriesInOver > 0)
  return over > maxBalls(s) / 6 ? { innings: s.innings + 1, over: 1 } : { innings: s.innings, over }
}
export function nextState(s: Score) {
  return s.finished ? startInnings(s.innings + 1, s.innings % 2 ? s.runs + 1 : null) : structuredClone(s)
}
export function deliver(
  previous: Score,
  seq: number,
  outcome: Outcome,
  matchId = "demo",
  now = Date.now(),
) {
  const s = nextState(previous)
  const batter = s.batters[s.striker],
    partner = s.batters[s.nonStriker],
    bowler = s.bowlers[s.bowler]
  const over = Math.floor(s.legalBalls / 6) + 1,
    ballNumber = (s.legalBalls % 6) + 1
  // In this simulator the only wicket is bowled. On a free hit that outcome becomes a dot.
  if (s.freeHit && outcome === "W") outcome = 0
  const legal = outcome !== "Wd" && outcome !== "Nb",
    wicket = outcome === "W"
  const batterRuns = typeof outcome === "number" ? outcome : 0,
    extraRuns = legal ? 0 : 1,
    totalRuns = batterRuns + extraRuns
  const label = String(outcome)
  s.recent = [...s.recent, label].slice(-12)
  s.deliveriesInOver++
  s.runs += totalRuns
  s.partnership += totalRuns
  s.extras += extraRuns
  s.overRuns += totalRuns
  bowler.runs += totalRuns
  if (outcome !== "Wd") batter.balls++
  if (outcome === "Nb") s.freeHit = true
  if (legal) {
    s.freeHit = false
    bowler.balls++
    s.legalBalls++
    batter.runs += batterRuns
    if (batterRuns === 4) batter.fours++
    if (batterRuns === 6) batter.sixes++
    if (wicket) {
      s.wickets++
      bowler.wickets++
      batter.out = true
      s.partnership = 0
    } else if (batterRuns % 2) [s.striker, s.nonStriker] = [s.nonStriker, s.striker]
  }
  s.overs = overs(s.legalBalls)
  s.runRate = rate(s.runs, s.legalBalls)
  s.finished =
    s.legalBalls === maxBalls(s) || s.wickets === 10 || (s.target !== null && s.runs >= s.target)
  if (wicket && !s.finished) {
    s.striker = s.wickets + 1
    s.batters[s.striker].played = true
  }
  const overComplete = legal && s.legalBalls % 6 === 0
  const overTotal = s.overRuns
  if (overComplete) {
    s.lastOver = s.overRuns
    if (s.overRuns === 0) bowler.maidens++
    s.overRuns = 0
    s.deliveriesInOver = 0
    if (!s.finished) {
      ;[s.striker, s.nonStriker] = [s.nonStriker, s.striker]
      s.lastBowler = s.bowler
      // Prefer the usual rotation, while respecting the T20 four-over limit.
      const preferred = 10 - (over % 5)
      const candidates = [preferred, ...s.bowlers.map((_, i) => i).reverse()]
      const available = candidates.find((i) => i !== s.lastBowler && s.bowlers[i].balls < 24)
      s.bowler = available ?? preferred
    }
  }
  if (s.finished) {
    s.result =
      s.target === null
        ? `Australia need ${s.runs + 1} runs to win`
        : s.runs >= s.target
          ? `Australia won by ${10 - s.wickets} wickets`
          : s.runs === s.target - 1
            ? "Match tied"
            : `India won by ${s.target - 1 - s.runs} runs`
  }
  return {
    type: "ball" as const,
    matchId,
    seq,
    innings: s.innings,
    over,
    ballNumber,
    ball: `${over - 1}.${ballNumber}`,
    batter: batter.name,
    nonStriker: partner.name,
    bowler: bowler.name,
    batterRuns,
    extraRuns,
    totalRuns,
    runs: totalRuns,
    extraType: legal ? null : label,
    label,
    isLegal: legal,
    isWicket: wicket,
    dismissalType: wicket ? "bowled" : null,
    overTotal,
    overComplete,
    score: s,
    next: predictionWindow(s),
    timestamp: now,
  }
}
export type Delivery = Omit<ReturnType<typeof deliver>, "score" | "batterRuns"> & {
  score: Score
  batterRuns: number
  entry?: Entry
  dismissed?: string
  voided?: boolean
}
export type Ball = Delivery & { commentary?: string | null; source?: string | null }
