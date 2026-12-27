import { useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { api } from "../api";
import { calculateScore } from "../services/score";
import type { Ball, ChatMessage, Match } from "../types";

function mergeBalls(existing: Ball[], incoming: Ball[]): Ball[] {
  const bySeq = new Map(existing.map((ball) => [ball.seq, ball]));
  for (const ball of incoming) bySeq.set(ball.seq, ball);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export function useLiveMatch(token: string) {
  const [match, setMatch] = useState<Match | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const lastSequenceRef = useRef(0);

  const socketUrl =
    import.meta.env.VITE_SOCKET_URL ??
    import.meta.env.VITE_WS_URL ??
    (import.meta.env.DEV ? "http://localhost:4000" : undefined);

  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;

    async function start(): Promise<void> {
      try {
        const [matchesResponse, ballsResponse] = await Promise.all([
          api.get<{ matches: Match[] }>("/api/matches"),
          api.get<{ balls: Ball[] }>("/api/matches/demo/balls?since=0"),
        ]);
        if (!active) return;
        const demo = matchesResponse.data.matches.find((item) => item.id === "demo") ?? null;
        const initialBalls = ballsResponse.data.balls;
        setMatch(demo);
        setBalls(initialBalls);
        lastSequenceRef.current = initialBalls.at(-1)?.seq ?? 0;
        setLoading(false);

        if (!socketUrl) throw new Error("VITE_SOCKET_URL is required");
        const normalizedSocketUrl = /^https?:\/\//i.test(socketUrl)
          ? socketUrl.replace(/\/$/, "")
          : `https://${socketUrl.replace(/\/$/, "")}`;
        socket = io(normalizedSocketUrl, {
          path: "/ws",
          transports: ["websocket"],
          auth: { token },
          query: {
            matchId: "demo",
            since: String(lastSequenceRef.current),
          },
          reconnection: true,
        });

        socket.io.on("reconnect_attempt", () => {
          socket!.io.opts.query = {
            matchId: "demo",
            since: String(lastSequenceRef.current),
          };
        });
        socket.on("connect", () => setConnected(true));
        socket.on("disconnect", () => setConnected(false));
        socket.on("connect_error", (reason) => setError(String(reason)));
        socket.on("error", (payload: { message?: string }) =>
          setError(payload.message ?? "Live connection error"),
        );
        socket.on("replay", (payload: { balls: Ball[] }) => {
          setBalls((current) => mergeBalls(current, payload.balls));
          const latest = payload.balls.at(-1);
          if (latest) {
            setMatch((current) =>
              current
                ? { ...current, cycle: latest.cycle, currentInnings: latest.innings }
                : current,
            );
          }
          lastSequenceRef.current = Math.max(
            lastSequenceRef.current,
            ...payload.balls.map((ball) => ball.seq),
          );
        });
        socket.on("ball", (ball: Ball) => {
          setBalls((current) => mergeBalls(current, [ball]));
          setMatch((current) =>
            current
              ? { ...current, cycle: ball.cycle, currentInnings: ball.innings }
              : current,
          );
          lastSequenceRef.current = Math.max(lastSequenceRef.current, ball.seq);
        });
        socket.on("commentary", (payload: { ballId: string; commentary: string }) => {
          setBalls((current) =>
            current.map((ball) =>
              ball.id === payload.ballId ? { ...ball, commentary: payload.commentary } : ball,
            ),
          );
        });
        socket.on("chat", (message: ChatMessage) => {
          setChatMessages((current) => mergeChat(current, [message]));
        });
        socket.on("leaderboard:update", () => {
          setLeaderboardVersion((version) => version + 1);
        });
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load match");
          setLoading(false);
        }
      }
    }

    void start();
    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [token, socketUrl]);

  const currentBalls = useMemo(() => {
    if (!match) return [];
    return balls.filter(
      (ball) => ball.cycle === match.cycle && ball.innings === match.currentInnings,
    );
  }, [balls, match]);

  const score = useMemo(() => calculateScore(currentBalls), [currentBalls]);

  return {
    match,
    balls,
    currentBalls,
    score,
    chatMessages,
    loading,
    error,
    connected,
    leaderboardVersion,
  };
}

function mergeChat(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}
