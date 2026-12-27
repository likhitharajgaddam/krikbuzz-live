import { Zap } from "lucide-react";
import type { Ball } from "../types";

export function BallFeed({ balls }: { balls: Ball[] }) {
  return (
    <article className="panel ball-feed" id="matches">
      <header className="panel-heading">
        <div><p className="eyebrow">Every delivery</p><h2>Ball-by-ball</h2></div>
        <Zap aria-hidden="true" />
      </header>
      <div className="feed-list" aria-live="polite">
        {balls.length === 0 && <p className="empty-state">Waiting for the first delivery…</p>}
        {[...balls].reverse().slice(0, 30).map((ball) => (
          <div className={`feed-item ${ball.isWicket ? "wicket" : ""}`} key={ball.id}>
            <div className="ball-number">{ball.overNumber}.{ball.ballNumber}</div>
            <div>
              <strong>{ball.isWicket ? "WICKET" : `${ball.totalRuns} RUN${ball.totalRuns === 1 ? "" : "S"}`}</strong>
              <p>{ball.commentary ?? `${ball.batsman} · ${ball.bowler}`}</p>
              <small>{ball.isLegal ? "Legal" : "Extra"} · {ball.extras > 0 ? `${ball.extras} extra` : "No extras"}{ball.dismissalType ? ` · ${ball.dismissalType}` : ""}</small>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}
