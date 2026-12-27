import { Radio } from "lucide-react";
import type { Ball, Match, Score } from "../types";

type Props = {
  match: Match;
  score: Score;
  balls: Ball[];
  connected: boolean;
};

export function LiveScorecard({ match, score, balls, connected }: Props) {
  const last = balls.at(-1);
  return (
    <article className="panel scorecard" id="live">
      <header className="panel-heading">
        <div>
          <p className="eyebrow">{match.name}</p>
          <h2>Live scorecard</h2>
        </div>
        <span className={connected ? "live-pill" : "live-pill offline"}>
          <Radio aria-hidden="true" /> {connected ? "LIVE" : "RECONNECTING"}
        </span>
      </header>
      <div className="team-row">
        <div className="team">
          <div className="team-logo">{match.teamA.slice(0, 2).toUpperCase()}</div>
          <div><strong>{match.teamA}</strong><span>Innings {match.currentInnings}</span></div>
        </div>
        <div className="score">
          <strong>{score.runs}<small>/{score.wickets}</small></strong>
          <span>{score.overs} overs · RR {score.runRate.toFixed(2)}</span>
        </div>
        <div className="team away">
          <div><strong>{match.teamB}</strong><span>Chasing</span></div>
          <div className="team-logo">{match.teamB.slice(0, 2).toUpperCase()}</div>
        </div>
      </div>
      <div className="match-detail-row">
        <span><small>On strike</small>{last?.batsman ?? "Waiting"}</span>
        <span><small>Bowling</small>{last?.bowler ?? "Waiting"}</span>
        <span><small>Innings</small>{match.currentInnings}</span>
      </div>
    </article>
  );
}
