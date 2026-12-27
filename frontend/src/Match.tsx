import {
  battingTeamIndex,
  economy,
  overs,
  requiredRunRate,
  strikeRate,
  teamName,
  maxBalls,
} from "../../backend/src/cricket"
import { useState } from "react"
import { ArrowRight, Radio, Star, ChevronRight } from "lucide-react"
import type { Score, Snapshot, Ball } from "./live"
function Flag({ india }: { india: boolean }) {
  return (
    <svg className="flag" viewBox="0 0 36 24" aria-hidden="true">
      {india ? (
        <>
          <rect width="36" height="24" fill="#fff" />
          <rect width="36" height="8" fill="#ff9533" />
          <rect width="36" height="8" y="16" fill="#169053" />
          <circle cx="18" cy="12" r="3.2" fill="none" stroke="#17417f" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d="M18 9v6"
              stroke="#17417f"
              strokeWidth=".28"
              transform={`rotate(${i * 15} 18 12)`}
            />
          ))}
        </>
      ) : (
        <>
          <rect width="36" height="24" fill="#154296" />
          <path d="M0 0l17 11M0 11L17 0" stroke="white" strokeWidth="2.3" />
          <path d="M0 0l17 11M0 11L17 0" stroke="#ff4148" strokeWidth=".8" />
          <path d="M8.5 0v11M0 5.5H17" stroke="white" strokeWidth="3.8" />
          <path d="M8.5 0v11M0 5.5H17" stroke="#ff4148" strokeWidth="2" />
          {[
            [8, 17],
            [26, 4],
            [22, 10],
            [27, 19],
            [32, 9],
          ].map(([x, y], i) => (
            <path
              key={i}
              d="M0-2L.6-.6L2 0L.6.6L0 2L-.6.6L-2 0L-.6-.6Z"
              fill="white"
              transform={`translate(${x} ${y}) scale(${i ? 0.9 : 1.55})`}
            />
          ))}
        </>
      )}
    </svg>
  )
}
function Stadium() {
  return (
    <svg
      className="stadium"
      aria-hidden="true"
      viewBox="0 0 650 260"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <radialGradient id="sky" cx=".72" cy=".52" r=".63">
          <stop stopColor="#238882" />
          <stop offset="1" stopColor="#082e35" />
        </radialGradient>
        <radialGradient id="flare">
          <stop stopColor="#fdffe7" stopOpacity=".96" />
          <stop offset=".25" stopColor="#e6ffca" stopOpacity=".48" />
          <stop offset="1" stopColor="#8bfff0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="turf" x2=".25" y2="1">
          <stop stopColor="#9bd433" />
          <stop offset="1" stopColor="#0b6046" />
        </linearGradient>
        <pattern id="seats" width="33" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 2h33M0 9h33" stroke="#15616b" />
          {Array.from({ length: 34 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 47) % 33}
              cy={(i * i * 29) % 13}
              r={i % 3 ? 0.85 : 1.4}
              fill={["#accfb8", "#17505c", "#79b5b3", "#e0da72", "#2d7a88"][i % 5]}
            />
          ))}
        </pattern>
        <pattern id="grid" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="5.7" height="5.7" rx="1.6" fill="#fbfff7" />
        </pattern>
        <pattern
          id="stripes"
          width="100"
          height="10"
          patternUnits="userSpaceOnUse"
          patternTransform="skewX(-55)"
        >
          <rect width="50" height="10" fill="#c9f577" opacity=".21" />
        </pattern>
      </defs>
      <path fill="url(#sky)" d="M0 0H650V260H0z" />
      {[
        [515, 72, 1, -13],
        [290, 104, 0.56, -5],
      ].map(([x, y, z, a]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${z}) rotate(${a})`}>
          <path d="M-7 129L-3 10L3 10L7 129Z" fill="#06313a" stroke="#5c9a94" strokeWidth="1.5" />
          <path d="M-3 11L4 27L-4 43L4 59L-5 75L6 91L-7 107L7 123" stroke="#4b8382" fill="none" />
          <rect x="-43" y="-17" width="86" height="34" rx="2" fill="#24515a" stroke="#7fb2a4" />
          <ellipse rx="129" ry="101" fill="url(#flare)" />
          <rect x="-42" y="-14" width="84" height="28" fill="url(#grid)" />
        </g>
      ))}
      <path d="M0 138Q350 178 690 75V260H0" fill="#072733" />
      <path d="M0 134Q350 176 690 69L690 78Q350 185 0 142Z" fill="#61a7a6" />
      <path d="M0 137Q350 178 690 71" fill="none" stroke="#f5fadf" strokeWidth="2" />
      <path d="M0 150Q350 190 690 89V260H0" fill="url(#seats)" />
      <path d="M0 177Q370 196 680 121" stroke="#0d3b48" strokeWidth="15" fill="none" />
      <path
        d="M0 177Q370 196 680 121"
        stroke="#acecc7"
        strokeWidth="4"
        strokeDasharray="35 3"
        fill="none"
      />
      <path d="M0 202Q410 213 685 156" stroke="#d1efd4" strokeWidth="4" fill="none" />
      <ellipse cx="185" cy="274" rx="605" ry="71" fill="url(#turf)" stroke="#063f48" strokeWidth="8" />
      <ellipse cx="185" cy="274" rx="605" ry="71" fill="url(#stripes)" />
      <ellipse cx="180" cy="284" rx="563" ry="74" fill="none" stroke="#c5f3b2" strokeWidth="2" />
      <path
        d="M218 241Q346 5 568 108"
        stroke="#eaffce"
        strokeWidth="2"
        strokeDasharray="4 7"
        fill="none"
        opacity=".85"
      />
      <g transform="translate(569 108) rotate(18)">
        <circle r="12" fill="#e3ff65" />
        <path d="M-5 -11Q2 0 -5 11M1 -12Q8 0 1 12" stroke="#285337" strokeWidth="1.4" fill="none" />
      </g>
    </svg>
  )
}
function Chip({ label }: { label: string }) {
  return <span className={"chip c" + label}>{label === "0" ? "•" : label}</span>
}
function dataMode(d: Snapshot) {
  return d.scoringMode === "auto" ? "AUTO DEMO" : "MANUAL SCORING"
}
export function Hero({ data: d, status, open }: { data: Snapshot; status: string; open: () => void }) {
  const s = d.score,
    b = s.batters[s.striker],
    other = s.batters[s.nonStriker],
    bow = s.bowlers[s.bowler]
  return (
    <section className="board" aria-label="Live scoreboard">
      <div className="hero">
        <Stadium />
        <div className="fade"></div>
        <div className="score-area">
          <div className="eyebrow">
            <span className={"live " + (status === "Live" ? "" : "stale")}>
              <i />
              {status}
            </span>{" "}
            {s.manual ? s.manual.config.overs + " OV" : "T20"} <em /> {dataMode(d)} <em />{" "}
            {s.manual ? s.manual.config.venue || "Innings " + s.innings : "MATCH " + s.cycle}
          </div>
          <div className="versus">
            {!s.manual && <Flag india />}
            {teamName(s, 0)}
            <span>vs</span>
            {!s.manual && <Flag india={false} />}
            {teamName(s, 1)}
          </div>
          <div className="score" aria-live="polite" aria-atomic="true">
            <b>{s.manual ? teamName(s).slice(0, 3).toUpperCase() : s.batting}</b>
            <strong>
              {s.runs}
              <span>/</span>
              {s.wickets}
            </strong>
            <div>
              <b>{s.overs}</b> / {maxBalls(s) / 6} ov
            </div>
          </div>
          <div className="meta">
            {s.finished ? (
              s.result
            ) : (
              <>
                {s.target ? (
                  <>
                    {s.freeHit ? "Free hit · " : ""}Need <b>{s.target - s.runs}</b> off{" "}
                    <b>{maxBalls(s) - s.legalBalls}</b>
                    <em /> RRR{" "}
                    <b>
                      {requiredRunRate(s.target, s.runs, maxBalls(s) - s.legalBalls)?.toFixed(2) ?? "—"}
                    </b>
                  </>
                ) : (
                  <>
                    1st innings <em /> {s.freeHit ? "Free hit" : teamName(s) + " batting"}
                  </>
                )}{" "}
                <em /> CRR <b>{s.runRate.toFixed(2)}</b>
              </>
            )}
          </div>
        </div>
        <div className="recent">
          <div>Recent balls</div>
          <div className="chips">
            {s.recent.slice(-6).map((label, i) => (
              <Chip key={i} label={label} />
            ))}
            {s.recent.length === 0 ? "Awaiting first ball" : null}
          </div>
        </div>
      </div>
      <button className="players" onClick={open} aria-label="Open detailed scorecard">
        {[b, other].map((p, i) => (
          <span key={p.name}>
            <small>{s.finished ? "Batter" : !i ? "On strike" : "Non-striker"}</small>
            <span>
              {p.name}{" "}
              <b>
                {p.runs}
                {!i && !p.out ? "*" : ""} <span>({p.balls})</span>
              </b>
            </span>
          </span>
        ))}
        <span>
          <small>Bowler</small>
          <span>
            {bow.name}{" "}
            <b>
              {bow.wickets}/{bow.runs} <span>({overs(bow.balls)})</span>
            </b>
          </span>
        </span>
        <ChevronRight size={20} />
      </button>
    </section>
  )
}
export function Feed({ data }: { data: Snapshot }) {
  const [filter, setFilter] = useState("All")
  const rows = data.balls.filter(
    (b) =>
      filter === "All" ||
      (filter === "Wickets" ? b.isWicket : b.entry ? b.entry.boundary : b.batterRuns >= 4),
  )
  return (
    <section className="panel feed">
      <div className="section-title">
        <h2>
          <Radio />
          Ball by ball
        </h2>
        <div className="filters" role="group" aria-label="Filter deliveries">
          {["All", "Boundaries", "Wickets"].map((v) => (
            <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 && <p className="empty">No matching deliveries in the latest 50 balls.</p>}
      {rows.map((b: Ball, i) => (
        <div key={b.seq}>
          {(b.overComplete || b.score.finished) && (
            <div className="over">
              {b.score.finished ? b.score.result : `End of over ${b.over} · ${b.overTotal} runs`}{" "}
              <b>
                {teamName(b.score)} {b.score.runs}/{b.score.wickets}
              </b>
            </div>
          )}
          <article className="delivery" data-seq={b.seq}>
            <time>{b.ball}</time>
            <Chip label={b.label} />
            <div>
              <h3>
                {b.bowler}
                <ArrowRight size={14} />
                {b.batter} {i === 0 && filter === "All" && <small>Latest</small>}
              </h3>
              <p>
                {b.commentary || "Commentary pending…"}{" "}
                {b.source === "ai" && <small className="ai-credit">AI</small>}
              </p>
            </div>
            <strong>
              {b.score.runs}/{b.score.wickets}
            </strong>
          </article>
        </div>
      ))}
    </section>
  )
}
function Table({ s }: { s: Score }) {
  return (
    <section className="panel tables">
      <div className="section-title">
        <h2>{teamName(s)}</h2>
        <b>
          {s.runs}/{s.wickets} ({s.overs} ov)
        </b>
      </div>
      <table>
        <caption className="sr-only">{teamName(s)} batting scorecard</caption>
        <thead>
          <tr>
            <th scope="col">Batter</th>
            <th scope="col">R</th>
            <th scope="col">B</th>
            <th scope="col">4s</th>
            <th scope="col">6s</th>
            <th scope="col">SR</th>
          </tr>
        </thead>
        <tbody>
          {s.batters
            .filter((p) => p.played)
            .map((p) => (
              <tr key={p.name}>
                <th scope="row">
                  {p.name}
                  <small>
                    {p.out
                      ? s.manual?.current.batters
                          .find((b) => b.name === p.name)
                          ?.dismissal.replaceAll("_", " ") || "bowled"
                      : "not out"}
                  </small>
                </th>
                <td>
                  <b>{p.runs}</b>
                </td>
                <td>{p.balls}</td>
                <td>{p.fours}</td>
                <td>{p.sixes}</td>
                <td>{p.balls ? strikeRate(p.runs, p.balls).toFixed(1) : "—"}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p>
        Extras <b>{s.extras}</b> · Run rate <b>{s.runRate.toFixed(2)}</b>
        {s.target ? ` · Target ${s.target}` : ""}
      </p>
      <table>
        <caption className="sr-only">{teamName(s)} bowling figures</caption>
        <thead>
          <tr>
            <th scope="col">Bowler</th>
            <th scope="col">O</th>
            <th scope="col">M</th>
            <th scope="col">R</th>
            <th scope="col">W</th>
            <th scope="col">Eco</th>
          </tr>
        </thead>
        <tbody>
          {s.bowlers
            .filter((p) => p.balls || p.runs)
            .reverse()
            .map((p) => (
              <tr key={p.name}>
                <th scope="row">{p.name}</th>
                <td>{overs(p.balls)}</td>
                <td>{p.maidens}</td>
                <td>{p.runs}</td>
                <td>
                  <b>{p.wickets}</b>
                </td>
                <td>{p.balls ? economy(p.runs, p.balls).toFixed(1) : "—"}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  )
}
export function Scorecard({ data: d }: { data: Snapshot }) {
  return (
    <>
      <Table s={d.score} />
      {d.previous && d.previous.cycle === d.score.cycle && <Table s={d.previous} />}
      {d.summary && (
        <section className="panel padded">
          <h2>
            <Star />
            Innings highlights
          </h2>
          <p>
            Match {Math.ceil(d.summary.innings / 2)} ·{" "}
            {teamName(d.score, battingTeamIndex(d.summary.innings))} ·{" "}
            {d.summary.source === "ai" ? "AI" : "Scorecard"}
          </p>
          {d.summary.highlights.map((line, i) => (
            <p key={i}>
              <b>{i + 1}.</b> {line}
            </p>
          ))}
        </section>
      )}
    </>
  )
}
