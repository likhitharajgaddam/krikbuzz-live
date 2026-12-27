import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { LockKeyhole, Target } from "lucide-react";
import { api, getErrorMessage } from "../api";
import type { Ball, Match, Prediction, Score } from "../types";

type Props = {
  match: Match;
  score: Score;
  balls: Ball[];
  onToast: (message: string) => void;
};

export function PredictionPanel({ match, score, balls, onToast }: Props) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const currentOver = Math.floor(score.legalBalls / 6);
  const currentOverStarted = balls.some(
    (ball) => ball.innings === match.currentInnings && ball.overNumber === currentOver,
  );
  const targetOver = currentOverStarted ? currentOver + 1 : currentOver;
  const locked = balls.some(
    (ball) => ball.innings === match.currentInnings && ball.overNumber === targetOver,
  );
  const previous = useMemo(
    () => predictions.find(
      (item) =>
        item.cycle === match.cycle &&
        item.innings === match.currentInnings &&
        item.over === targetOver,
    ),
    [predictions, match.cycle, match.currentInnings, targetOver],
  );
  const ballsUntilTarget = 6 - (score.legalBalls % 6);
  const estimatedSeconds = targetOver === currentOver
    ? 3
    : Math.max(3, ballsUntilTarget * 3);

  useEffect(() => {
    api.get<{ predictions: Prediction[] }>(`/api/matches/${match.id}/predictions`)
      .then((response) => setPredictions(response.data.predictions))
      .catch((reason) => setError(getErrorMessage(reason)));
  }, [match.id]);

  useEffect(() => {
    setSecondsLeft(estimatedSeconds);
    const timer = window.setInterval(() => {
      setSecondsLeft((seconds) => Math.max(0, seconds - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [estimatedSeconds, targetOver]);

  async function submit(bucket: Prediction["bucket"]) {
    setBusy(true);
    setError("");
    try {
      const response = await api.post<{ prediction: Prediction }>(
        `/api/matches/${match.id}/predictions`,
        { innings: match.currentInnings, over: targetOver, bucket },
      );
      setPredictions((current) => [...current, response.data.prediction]);
      onToast("Prediction locked in");
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel prediction-panel" id="predictions">
      <header className="panel-heading">
        <div><p className="eyebrow">Next over</p><h2>Fan predictions</h2></div>
        <Target aria-hidden="true" />
      </header>
      <div
        className={`lock-status ${locked ? "locked" : ""}`}
        style={{ "--prediction-duration": `${estimatedSeconds}s` } as CSSProperties}
      >
        {locked ? <LockKeyhole aria-hidden="true" /> : <Target aria-hidden="true" />}
        {locked
          ? `Over ${targetOver} is locked`
          : `Predict over ${targetOver} · ~${secondsLeft}s left`}
      </div>
      <div className="bucket-grid">
        {(["0-5", "6-10", "11+"] as const).map((bucket) => (
          <button
            key={bucket}
            disabled={busy || locked || Boolean(previous)}
            onClick={() => void submit(bucket)}
            className={previous?.bucket === bucket ? "selected" : ""}
          >
            <strong>{bucket}</strong><span>runs</span>
          </button>
        ))}
      </div>
      {previous && <p className="prediction-status">Your pick: <strong>{previous.bucket}</strong> · {previous.points ? `${previous.points} pts` : "Pending"}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </article>
  );
}
