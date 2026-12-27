import { useEffect, useMemo, useState } from "react";
import { Crown, Flame, RefreshCw, Trophy, UserRound } from "lucide-react";
import { api, getErrorMessage } from "../api";
import type { LeaderboardEntry } from "../types";

type Props = {
  matchId: string;
  currentUserId: string;
  version: number;
};

export function Leaderboard({ matchId, currentUserId, version }: Props) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"top" | "mine">("top");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError("");
    api.get<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`)
      .then((response) => setEntries(response.data.leaderboard))
      .catch((reason) => setError(getErrorMessage(reason)))
      .finally(() => setLoading(false));
  }, [matchId, version, refreshKey]);

  const currentEntry = useMemo(
    () => entries.find((entry) => entry.userId === currentUserId),
    [entries, currentUserId],
  );
  const visibleEntries = filter === "mine"
    ? (currentEntry ? [currentEntry] : [])
    : entries.slice(0, 10);
  const topThree = entries.slice(0, 3);

  return (
    <article className="panel leaderboard enhanced-leaderboard" id="leaderboard">
      <header className="panel-heading">
        <div><p className="eyebrow">Top fans</p><h2>Leaderboard</h2></div>
        <button
          className="icon-button"
          onClick={() => setRefreshKey((key) => key + 1)}
          aria-label="Refresh leaderboard"
          disabled={loading}
        ><RefreshCw aria-hidden="true" /></button>
      </header>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="leaderboard-tabs" role="tablist" aria-label="Leaderboard filter">
        <button role="tab" aria-selected={filter === "top"} className={filter === "top" ? "active" : ""} onClick={() => setFilter("top")}>
          <Trophy aria-hidden="true" /> Top 10
        </button>
        <button role="tab" aria-selected={filter === "mine"} className={filter === "mine" ? "active" : ""} onClick={() => setFilter("mine")}>
          <UserRound aria-hidden="true" /> My rank
        </button>
      </div>

      {filter === "top" && topThree.length > 0 && (
        <div className="podium" aria-label="Top three fans">
          {[topThree[1], topThree[0], topThree[2]].map((entry, index) => (
            entry && (
              <div key={entry.userId} className={`podium-place place-${index}`}>
                {index === 1 && <Crown aria-hidden="true" />}
                <span className="podium-avatar">{entry.name.slice(0, 1).toUpperCase()}</span>
                <strong>{entry.name}</strong>
                <span>{entry.points} pts</span>
                <b>#{entry.rank}</b>
              </div>
            )
          ))}
        </div>
      )}

      {currentEntry && (
        <div className="my-rank-card">
          <div><span>Your rank</span><strong>#{currentEntry.rank}</strong></div>
          <div><span>Points</span><strong>{currentEntry.points}</strong></div>
          <div><span>Correct</span><strong>{currentEntry.correct}</strong></div>
          <Flame aria-hidden="true" />
        </div>
      )}

      <div className="rank-list">
        {loading && <p className="empty-state">Updating fan rankings…</p>}
        {!loading && visibleEntries.map((entry) => (
          <div key={entry.userId} className={entry.userId === currentUserId ? "current-user rank-row" : "rank-row"}>
            <span className="rank">#{entry.rank}</span>
            <span className="avatar">{entry.name.slice(0, 1).toUpperCase()}</span>
            <span className="rank-name"><strong>{entry.name}</strong><small>{entry.correct} correct</small></span>
            <span className="rank-points"><strong>{entry.points}</strong><small>pts</small></span>
            <i style={{ width: `${Math.min(100, (entry.points / Math.max(1, entries[0]?.points ?? 1)) * 100)}%` }} />
          </div>
        ))}
        {!loading && visibleEntries.length === 0 && !error && (
          <p className="empty-state">
            {filter === "mine" ? "Make a prediction to start your rank." : "No predictions scored yet."}
          </p>
        )}
      </div>
    </article>
  );
}
