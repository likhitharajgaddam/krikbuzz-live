import { useEffect, useMemo, useState, type FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { api, getErrorMessage } from "../api";
import type { ChatMessage } from "../types";

type Props = {
  matchId: string;
  currentUserId: string;
  liveMessages: ChatMessage[];
  onToast: (message: string) => void;
};

export function FanChat({ matchId, currentUserId, liveMessages, onToast }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`)
      .then((response) => setMessages(response.data.messages))
      .catch((reason) => setError(getErrorMessage(reason)))
      .finally(() => setLoading(false));
  }, [matchId]);

  const combined = useMemo(() => {
    const map = new Map(messages.map((message) => [message.id, message]));
    for (const message of liveMessages) map.set(message.id, message);
    return [...map.values()].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }, [messages, liveMessages]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post<{ message: ChatMessage }>(
        `/api/matches/${matchId}/chat`,
        { text },
      );
      setMessages((current) => [...current, response.data.message]);
      setText("");
      onToast("Message sent");
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel fan-chat" id="fan-zone">
      <header className="panel-heading">
        <div><p className="eyebrow">Fan zone</p><h2>Live chat</h2></div>
        <MessageCircle aria-hidden="true" />
      </header>
      <div className="chat-list" aria-live="polite">
        {loading && <p className="empty-state">Loading chat…</p>}
        {!loading && combined.length === 0 && <p className="empty-state">Be the first fan to say something.</p>}
        {combined.map((message) => (
          <div className={`chat-message ${message.userId === currentUserId ? "own" : ""}`} key={message.id}>
            <div className="chat-avatar">{message.user.name.slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{message.user.name}</strong>
              <span>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <p>{message.text}</p>
            </div>
          </div>
        ))}
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <form className="chat-form" onSubmit={submit}>
        <label htmlFor="chat-input" className="sr-only">Chat message</label>
        <input id="chat-input" value={text} onChange={(event) => setText(event.target.value)} maxLength={500} placeholder="Share your take…" />
        <button disabled={busy || !text.trim()} aria-label="Send chat message"><Send aria-hidden="true" /></button>
      </form>
    </article>
  );
}
