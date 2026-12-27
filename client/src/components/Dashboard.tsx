import { useState } from "react";
import {
  Activity,
  BarChart3,
  Home,
  LogOut,
  MessageCircle,
  Radio,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { useLiveMatch } from "../hooks/useLiveMatch";
import type { AuthUser } from "../types";
import { LiveScorecard } from "./LiveScorecard";
import { BallFeed } from "./BallFeed";
import { PredictionPanel } from "./PredictionPanel";
import { Leaderboard } from "./Leaderboard";
import { FanChat } from "./FanChat";
import { AskMatch } from "./AskMatch";
import { MatchCentre } from "./MatchCentre";

type Props = {
  user: AuthUser;
  token: string;
  onLogout: () => void;
};

export function Dashboard({ user, token, onLogout }: Props) {
  const live = useLiveMatch(token);
  const [toast, setToast] = useState("");

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2_500);
  }

  if (live.loading) {
    return <main className="page-state"><div className="spinner" /><p>Loading live match…</p></main>;
  }
  if (!live.match) {
    return <main className="page-state"><p role="alert">{live.error ?? "The demo match is unavailable."}</p><button onClick={() => window.location.reload()}>Retry</button></main>;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#live" aria-label="Krikbuzz Live home"><Activity aria-hidden="true" /><span>Krikbuzz <b>Live</b></span></a>
        <nav aria-label="Main navigation">
          <a href="#live">Live</a><a href="#matches">Matches</a><a href="#predictions">Predictions</a><a href="#leaderboard">Leaderboard</a><a href="#fan-zone">Fan Zone</a>
        </nav>
        <div className="user-actions">
          <span className="connection"><Radio aria-hidden="true" /> {live.connected ? "Connected" : "Reconnecting"}</span>
          <span className="user-chip">{user.name}<small>{user.role}</small></span>
          {user.role === "ADMIN" && <ShieldCheck aria-label="Admin" />}
          <button onClick={onLogout} aria-label="Log out"><LogOut aria-hidden="true" /></button>
        </div>
      </header>
      <main>
        {live.error && <div className="error-banner" role="alert">{live.error}</div>}
        <section className="hero">
          <p className="eyebrow">Live match centre</p>
          <h1>Feel every ball.</h1>
          <p>Real-time cricket, fan predictions, and grounded match AI.</p>
        </section>
        <MatchCentre
          match={live.match}
          score={live.score}
          balls={live.currentBalls}
          connected={live.connected}
        />
        <div className="dashboard-grid">
          <div className="primary-column">
            <LiveScorecard match={live.match} score={live.score} balls={live.currentBalls} connected={live.connected} />
            <BallFeed balls={live.currentBalls} />
          </div>
          <aside>
            <PredictionPanel match={live.match} score={live.score} balls={live.currentBalls} onToast={showToast} />
            <Leaderboard matchId={live.match.id} currentUserId={user.id} version={live.leaderboardVersion} />
            <AskMatch matchId={live.match.id} />
          </aside>
          <FanChat matchId={live.match.id} currentUserId={user.id} liveMessages={live.chatMessages} onToast={showToast} />
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <a href="#live"><Home aria-hidden="true" /><span>Live</span></a>
        <a href="#matches"><BarChart3 aria-hidden="true" /><span>Matches</span></a>
        <a href="#predictions"><Activity aria-hidden="true" /><span>Predict</span></a>
        <a href="#leaderboard"><Trophy aria-hidden="true" /><span>Ranks</span></a>
        <a href="#fan-zone"><MessageCircle aria-hidden="true" /><span>Chat</span></a>
      </nav>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
