import { useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Gauge,
  Radio,
  Sparkles,
  Target,
} from "lucide-react";
import type { Ball, Match, Score } from "../types";

type Props = {
  match: Match;
  score: Score;
  balls: Ball[];
  connected: boolean;
};

export function MatchCentre({ match, score, balls, connected }: Props) {
  const [expanded, setExpanded] = useState(false);
  const recent = balls.slice(-6);
  const currentOver = Math.floor(score.legalBalls / 6);
  const currentOverBalls = balls.filter((ball) => ball.overNumber === currentOver);
  const momentum = useMemo(() => {
    const runs = recent.reduce((sum, ball) => sum + ball.totalRuns, 0);
    const boundaries = recent.filter((ball) => ball.runs >= 4).length;
    return { runs, boundaries };
  }, [recent]);
  const lastBall = balls.at(-1);
  const overProgress = score.legalBalls % 6;
  const overLabel = overProgress === 0 && score.legalBalls > 0 ? "Over complete" : `${overProgress}/6 balls`;

  function watchLive() {
    document.getElementById("live")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="match-centre" id="matches" aria-labelledby="match-centre-title">
      <header className="section-heading">
        <div>
          <p className="eyebrow">Match centre</p>
          <h2 id="match-centre-title">What&apos;s happening now</h2>
        </div>
        <span className="match-count"><Activity aria-hidden="true" /> 1 live match</span>
      </header>

      <article className="match-feature-card">
        <div className="match-feature-top">
          <div className="match-live-label">
            <span className={connected ? "live-dot" : "live-dot offline"} />
            {connected ? "Live now" : "Reconnecting"}
          </div>
          <span className="match-format">T20 · Automatic demo</span>
        </div>

        <div className="featured-teams">
          <div className="featured-team">
            <span className="featured-logo">{match.teamA.slice(0, 2).toUpperCase()}</span>
            <div><small>Batting · Innings {match.currentInnings}</small><strong>{match.teamA}</strong></div>
          </div>
          <div className="featured-score">
            <strong>{score.runs}<small>/{score.wickets}</small></strong>
            <span>{score.overs} overs</span>
          </div>
          <div className="featured-team reverse">
            <div><small>Opponent</small><strong>{match.teamB}</strong></div>
            <span className="featured-logo">{match.teamB.slice(0, 2).toUpperCase()}</span>
          </div>
        </div>

        <div className="match-metrics">
          <div><Gauge aria-hidden="true" /><span><small>Run rate</small><strong>{score.runRate.toFixed(2)}</strong></span></div>
          <div><Clock3 aria-hidden="true" /><span><small>Current over</small><strong>{overLabel}</strong></span></div>
          <div><Target aria-hidden="true" /><span><small>Last ball</small><strong>{lastBall ? `${lastBall.totalRuns} run${lastBall.totalRuns === 1 ? "" : "s"}` : "Waiting"}</strong></span></div>
          <div><Sparkles aria-hidden="true" /><span><small>Recent momentum</small><strong>{momentum.runs} runs · {momentum.boundaries} fours+</strong></span></div>
        </div>

        <div className="over-strip" aria-label={`${overLabel} in current over`}>
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const ball = currentOverBalls[index];
            return (
              <span
                key={index}
                className={ball ? `over-ball ${ball.isWicket ? "wicket" : ball.runs >= 4 ? "boundary" : ""}` : "over-ball empty"}
                title={ball ? `${ball.totalRuns} runs${ball.isWicket ? ", wicket" : ""}` : "Upcoming ball"}
              >
                {ball ? (ball.isWicket ? "W" : ball.totalRuns) : "·"}
              </span>
            );
          })}
          <span className="over-progress">
            <i style={{ width: `${Math.min(100, (overProgress / 6) * 100)}%` }} />
          </span>
        </div>

        <div className={`match-detail-drawer ${expanded ? "open" : ""}`}>
          <div>
            <span>Legal deliveries</span><strong>{score.legalBalls}</strong>
          </div>
          <div>
            <span>Innings</span><strong>{match.currentInnings} / 2</strong>
          </div>
          <div>
            <span>Current batter</span><strong>{lastBall?.batsman ?? "Waiting"}</strong>
          </div>
          <div>
            <span>Current bowler</span><strong>{lastBall?.bowler ?? "Waiting"}</strong>
          </div>
        </div>

        <div className="match-card-actions">
          <button className="secondary-button" onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Hide details" : "Match details"}
            {expanded ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
          </button>
          <button className="primary-button watch-button" onClick={watchLive}>
            Watch live <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </article>
    </section>
  );
}
