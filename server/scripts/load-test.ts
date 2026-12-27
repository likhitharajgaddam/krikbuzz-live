import { performance } from "node:perf_hooks";
import { PrismaClient } from "@prisma/client";
import { io, type Socket } from "socket.io-client";
import { createToken, hashPassword } from "../src/lib/auth.js";

const API_URL = process.env.API_URL ?? "http://localhost:4000";
const CLIENT_COUNT = 50;
const LIVE_BALL_COUNT = 8;
const MISSED_BALL_COUNT = 3;
const POST_RECONNECT_BALL_COUNT = 2;

type ClientState = {
  socket: Socket;
  sequences: number[];
  eventTimes: Map<number, number>;
  ready: Promise<void>;
  readyResolve: () => void;
};

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function createAdminToken(prisma: PrismaClient): Promise<string> {
  const user = await prisma.user.upsert({
    where: { email: "load-test-admin@krikbuzz.bot" },
    create: {
      email: "load-test-admin@krikbuzz.bot",
      name: "Load Test Admin",
      passwordHash: await hashPassword("load-test-password"),
      role: "ADMIN",
    },
    update: { role: "ADMIN" },
  });
  return createToken({
    id: user.id,
    name: user.name,
    email: user.email,
    role: "ADMIN",
  });
}

function connectClient(token: string, since: number): ClientState {
  let readyResolve = () => undefined;
  const ready = new Promise<void>((resolve) => {
    readyResolve = resolve;
  });
  const socket = io(API_URL, {
    path: "/ws",
    transports: ["websocket"],
    auth: { token },
    query: { matchId: "demo", since: String(since) },
    reconnection: false,
  });
  const state: ClientState = {
    socket,
    sequences: [],
    eventTimes: new Map(),
    ready,
    readyResolve,
  };
  socket.on("ball", (ball: { seq: number }) => {
    state.sequences.push(ball.seq);
    state.eventTimes.set(ball.seq, performance.now());
  });
  socket.on("replay", (payload: { balls: Array<{ seq: number }> }) => {
    for (const ball of payload.balls) {
      state.sequences.push(ball.seq);
      state.eventTimes.set(ball.seq, performance.now());
    }
  });
  socket.on("ready", () => readyResolve());
  return state;
}

async function waitForSequence(
  states: ClientState[],
  sequence: number,
  timeoutMs = 1_000,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (states.every((state) => state.sequences.includes(sequence))) return;
    await wait(10);
  }
  throw new Error(`Timed out waiting for sequence ${sequence}`);
}

async function triggerBall(token: string): Promise<{ seq: number; start: number }> {
  const start = performance.now();
  const response = await fetch(`${API_URL}/api/matches/demo/simulate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`Simulation failed: ${response.status} ${await response.text()}`);
  }
  const body = await response.json() as { ball: { seq: number } };
  return { seq: body.ball.seq, start };
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const token = await createAdminToken(prisma);
    const ballsResponse = await fetch(`${API_URL}/api/matches/demo/balls?since=0`);
    if (!ballsResponse.ok) throw new Error(`Cannot reach backend at ${API_URL}`);
    const initial = await ballsResponse.json() as { balls: Array<{ seq: number }> };
    const baseline = initial.balls.at(-1)?.seq ?? 0;

    const clients = Array.from({ length: CLIENT_COUNT }, () =>
      connectClient(token, baseline),
    );
    await Promise.all(clients.map((state) => state.ready));

    const liveSequences: number[] = [];
    const latencies: number[] = [];
    for (let index = 0; index < LIVE_BALL_COUNT; index += 1) {
      const triggered = await triggerBall(token);
      liveSequences.push(triggered.seq);
      await waitForSequence(clients, triggered.seq);
      for (const state of clients) {
        latencies.push(state.eventTimes.get(triggered.seq)! - triggered.start);
      }
    }

    const reconnectClient = clients[0]!;
    reconnectClient.socket.disconnect();
    await wait(100);
    const reconnectSince = Math.max(...reconnectClient.sequences);

    const missedSequences: number[] = [];
    for (let index = 0; index < MISSED_BALL_COUNT; index += 1) {
      missedSequences.push((await triggerBall(token)).seq);
    }
    await wait(500);

    const reconnected = connectClient(token, reconnectSince);
    await reconnected.ready;
    await wait(100);
    const replayed = reconnected.sequences.filter((seq) => missedSequences.includes(seq));
    if (replayed.length !== missedSequences.length) {
      throw new Error(
        `Reconnect replay missing sequences: expected ${missedSequences.join(",")} got ${replayed.join(",")}`,
      );
    }

    const postReconnectSequences: number[] = [];
    for (let index = 0; index < POST_RECONNECT_BALL_COUNT; index += 1) {
      const triggered = await triggerBall(token);
      postReconnectSequences.push(triggered.seq);
      await waitForSequence([reconnected], triggered.seq);
    }

    const allSequences = [
      ...liveSequences,
      ...missedSequences,
      ...postReconnectSequences,
    ];
    const duplicateCounts = clients.map((state) =>
      state.sequences.filter((seq, index, all) => all.indexOf(seq) !== index).length,
    );
    const missing = clients.flatMap((state, index) =>
      liveSequences.filter((seq) => !state.sequences.includes(seq))
        .map((seq) => `client-${index}:seq-${seq}`),
    );
    const increasing = clients.every((state) => {
      for (let index = 1; index < state.sequences.length; index += 1) {
        if (state.sequences[index]! <= state.sequences[index - 1]!) return false;
      }
      return true;
    });
    const reconnectDuplicates = reconnected.sequences.filter(
      (seq, index, all) => all.indexOf(seq) !== index,
    );

    const result = {
      clients: CLIENT_COUNT,
      liveBallsTriggered: liveSequences.length,
      missedBallsReplayed: missedSequences.length,
      postReconnectBalls: postReconnectSequences.length,
      everyClientReceivedEveryLiveBall: missing.length === 0,
      sequenceNumbersIncreasing: increasing,
      duplicateEvents: duplicateCounts.reduce((sum, count) => sum + count, 0),
      reconnectDuplicateEvents: reconnectDuplicates.length,
      maxLatencyMs: Math.round(Math.max(...latencies)),
      p95LatencyMs: Math.round(
        [...latencies].sort((a, b) => a - b)[Math.floor(latencies.length * 0.95)]!,
      ),
      eventsWithinOneSecond: latencies.every((latency) => latency <= 1_000),
      reconnectReplayComplete: replayed.length === missedSequences.length,
      missing,
      allExpectedSequences: allSequences,
    };
    console.log(JSON.stringify(result, null, 2));

    for (const state of clients) state.socket.disconnect();
    reconnected.socket.disconnect();
    if (
      !result.everyClientReceivedEveryLiveBall ||
      !result.sequenceNumbersIncreasing ||
      result.duplicateEvents !== 0 ||
      result.reconnectDuplicateEvents !== 0 ||
      !result.eventsWithinOneSecond ||
      !result.reconnectReplayComplete
    ) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
