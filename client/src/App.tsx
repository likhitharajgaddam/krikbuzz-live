import { useLayoutEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { setApiToken } from "./api";
import { AuthPage } from "./components/AuthPage";
import { Dashboard } from "./components/Dashboard";
import type { AuthUser } from "./types";

type StoredAuth = { token: string; user: AuthUser };

function readStoredAuth(): StoredAuth | null {
  try {
    const value = localStorage.getItem("krikbuzz-auth");
    return value ? JSON.parse(value) as StoredAuth : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [auth, setAuth] = useState<StoredAuth | null>(readStoredAuth);

  useLayoutEffect(() => {
    setApiToken(auth?.token ?? null);
  }, [auth]);

  function onAuth(token: string, user: AuthUser) {
    const next = { token, user };
    localStorage.setItem("krikbuzz-auth", JSON.stringify(next));
    setAuth(next);
  }

  function logout() {
    localStorage.removeItem("krikbuzz-auth");
    setApiToken(null);
    setAuth(null);
  }

  return (
    <Routes>
      <Route path="/auth" element={auth ? <Navigate to="/" replace /> : <AuthPage onAuth={onAuth} />} />
      <Route path="/" element={auth ? <Dashboard user={auth.user} token={auth.token} onLogout={logout} /> : <Navigate to="/auth" replace />} />
      <Route path="*" element={<Navigate to={auth ? "/" : "/auth"} replace />} />
    </Routes>
  );
}
