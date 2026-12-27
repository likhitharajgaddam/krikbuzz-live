import { useState, type FormEvent } from "react";
import { Bot, Send } from "lucide-react";
import { api, getErrorMessage } from "../api";

export function AskMatch({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post<{ answer: string }>(`/api/matches/${matchId}/ask`, { question });
      setAnswer(response.data.answer);
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel ask-match">
      <header className="panel-heading">
        <div><p className="eyebrow">Grounded AI</p><h2>Ask the match</h2></div>
        <Bot aria-hidden="true" />
      </header>
      <div className="ask-answer" aria-live="polite">
        {answer ? <p>{answer}</p> : <p className="empty-state">Ask about the score, run rate, wickets, or top scorer.</p>}
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <form className="ask-form" onSubmit={submit}>
        <label htmlFor="ask-input" className="sr-only">Question for the match</label>
        <input id="ask-input" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={500} placeholder="What is the current run rate?" />
        <button disabled={busy || !question.trim()}><Send aria-hidden="true" /><span>Ask</span></button>
      </form>
    </article>
  );
}
