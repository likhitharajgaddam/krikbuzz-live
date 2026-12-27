import type { Server as HttpServer } from "http";
import { Server as SocketServer, type Socket } from "socket.io";
import type { Ball } from "@prisma/client";
import { prisma } from "./lib/prisma.js";
import { verifyToken } from "./lib/auth.js";
import { frontendOrigin } from "./config/env.js";

type ReplayState = {
  active: boolean;
  buffer: Ball[];
};

type SocketData = {
  replay?: ReplayState;
};

let io: SocketServer | null = null;
const queues = new Map<string, Promise<void>>();

export function mergeBallSequence(existing: readonly Ball[], incoming: readonly Ball[]): Ball[] {
  const bySeq = new Map(existing.map((ball) => [ball.seq, ball]));
  for (const ball of incoming) bySeq.set(ball.seq, ball);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export function createSocketServer(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    path: "/ws",
    cors: {
      origin(origin, callback) {
        const allowed = new Set([
          frontendOrigin(),
          "http://localhost:5173",
          "http://127.0.0.1:5173",
        ]);
        if (!origin || allowed.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed"));
      },
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    void handleConnection(socket);
  });
  return io;
}

async function handleConnection(socket: Socket): Promise<void> {
  try {
    const token = String(socket.handshake.auth?.token ?? "");
    verifyToken(token);
    const matchId = String(socket.handshake.query.matchId ?? "");
    const since = Number(socket.handshake.query.since ?? 0);
    if (!matchId || !Number.isFinite(since) || since < 0) {
      socket.emit("error", { message: "Invalid match connection" });
      socket.disconnect(true);
      return;
    }
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) {
      socket.emit("error", { message: "Match not found" });
      socket.disconnect(true);
      return;
    }

    const replay: ReplayState = { active: true, buffer: [] };
    (socket.data as SocketData).replay = replay;
    await socket.join(`match:${matchId}`);

    const balls = await prisma.ball.findMany({
      where: { matchId, seq: { gt: since } },
      orderBy: { seq: "asc" },
    });
    socket.emit("replay", { balls });
    const buffered = [...replay.buffer].sort((a, b) => a.seq - b.seq);
    const seen = new Set(balls.map((ball) => ball.seq));
    for (const ball of buffered) {
      if (!seen.has(ball.seq)) socket.emit("ball", ball);
      seen.add(ball.seq);
    }
    replay.active = false;
    replay.buffer.length = 0;
    socket.emit("ready", {
      matchId,
      lastSequence: Math.max(
        since,
        ...balls.map((ball) => ball.seq),
        ...buffered.map((ball) => ball.seq),
      ),
    });
  } catch {
    socket.emit("error", { message: "Authentication failed" });
    socket.disconnect(true);
  }
}

export async function broadcastBall(matchId: string, ball: Ball): Promise<void> {
  if (!io) return;
  const previous = queues.get(matchId) ?? Promise.resolve();
  const current = previous.then(async () => {
    const sockets = await io!.in(`match:${matchId}`).fetchSockets();
    for (const socket of sockets) {
      const replay = (socket.data as SocketData).replay;
      if (replay?.active) {
        replay.buffer.push(ball);
      } else {
        socket.emit("ball", ball);
      }
    }
  });
  queues.set(matchId, current.catch(() => undefined));
  await current;
}

export function broadcastChat(matchId: string, message: unknown): void {
  io?.to(`match:${matchId}`).emit("chat", message);
}

export function broadcastLeaderboard(matchId: string): void {
  io?.to(`match:${matchId}`).emit("leaderboard:update", { matchId });
}

export function broadcastCommentary(
  matchId: string,
  ballId: string,
  commentary: string,
): void {
  io?.to(`match:${matchId}`).emit("commentary", { ballId, commentary });
}
