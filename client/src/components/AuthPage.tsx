import { useState, type FormEvent } from "react";
import { Activity, LockKeyhole, Mail, User } from "lucide-react";
import { api, getErrorMessage, setApiToken } from "../api";
import type { AuthUser } from "../types";

type Props = {
  onAuth: (token: string, user: AuthUser) => void;
};

export function AuthPage({ onAuth }: Props) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body = mode === "login" ? { email, password } : { email, password, name };
      const response = await api.post<{ token: string; user: AuthUser }>(path, body);
      setApiToken(response.data.token);
      onAuth(response.data.token, response.data.user);
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-brand">
        <div className="brand-mark"><Activity aria-hidden="true" /></div>
        <h1>Krikbuzz <span>Live</span></h1>
        <p>Live scores, fan predictions, and match intelligence in one stadium.</p>
      </section>
      <section className="auth-card" aria-labelledby="auth-title">
        <h2 id="auth-title">{mode === "login" ? "Welcome back" : "Join the fan zone"}</h2>
        <p>{mode === "login" ? "Sign in to follow the live match." : "Create your fan account."}</p>
        <form onSubmit={submit}>
          {mode === "signup" && (
            <label>
              <span>Name</span>
              <div className="input-icon"><User aria-hidden="true" /><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" /></div>
            </label>
          )}
          <label>
            <span>Email</span>
            <div className="input-icon"><Mail aria-hidden="true" /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
          </label>
          <label>
            <span>Password</span>
            <div className="input-icon"><LockKeyhole aria-hidden="true" /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} /></div>
          </label>
          {error && <div className="error-banner" role="alert">{error}</div>}
          <button className="primary-button" disabled={busy} type="submit">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <button className="text-button" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "New here? Create an account" : "Already a fan? Sign in"}
        </button>
      </section>
    </main>
  );
}
