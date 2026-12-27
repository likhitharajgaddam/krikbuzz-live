import { Prisma, type Ball, type PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { generateBallCommentary } from "./ai.js";
import { scoreCompletedOvers } from "./predictions.js";
import {
  broadcastBall,
  broadcastCommentary,
  broadcastLeaderboard,
} from "../socket.js";

type SimulationState = {
  cycle: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
};

export type BallInput = {
  matchId: string;
  cycle: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: string | null;
};

const batsmen = ["Virat", "Rohit", "Gill", "Iyer", "Rahul", "Hardik"];
const bowlers = ["Starc", "Cummins", "Hazlewood", "Zampa", "Maxwell"];
let timer: NodeJS.Timeout | null = null;
let simulationQueue: Promise<Ball> = Promise.resolve(null as unknown as Ball);

export async function ensureDemoMatch(): Promise<void> {
  await prisma.match.upsert({
    where: { id: "demo" },
    create: {
      id: "demo",
      name: "India vs Australia",
      teamA: "India",
      teamB: "Australia",
      status: "LIVE",
      currentInnings: 1,
      cycle: 1,
    },
    update: {},
  });
}

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function generateEvent(): Omit<BallInput, "matchId" | "cycle" | "innings" | "overNumber" | "ballNumber" | "batsman" | "bowler"> {
  const roll = Math.random();
  if (roll < 0.08) {
    return {
      runs: 0,
      extras: 1,
      totalRuns: 1,
      isLegal: false,
      isWicket: false,
      dismissalType: null,
    };
  }
  if (roll < 0.14) {
    return {
      runs: 4,
      extras: 1,
      totalRuns: 5,
      isLegal: false,
      isWicket: false,
      dismissalType: null,
    };
  }
  if (roll < 0.19) {
    return {
      runs: 0,
      extras: 0,
      totalRuns: 0,
      isLegal: true,
      isWicket: true,
      dismissalType: randomItem(["Bowled", "Caught", "LBW"]),
    };
  }
  if (roll < 0.34) {
    return {
      runs: 0,
      extras: 0,
      totalRuns: 0,
      isLegal: true,
      isWicket: false,
      dismissalType: null,
    };
  }
  if (roll < 0.55) {
    return {
      runs: 1,
      extras: 0,
      totalRuns: 1,
      isLegal: true,
      isWicket: false,
      dismissalType: null,
    };
  }
  if (roll < 0.72) {
    return {
      runs: 2,
      extras: 0,
      totalRuns: 2,
      isLegal: true,
      isWicket: false,
      dismissalType: null,
    };
  }
  if (roll < 0.88) {
    return {
      runs: 4,
      extras: 0,
      totalRuns: 4,
      isLegal: true,
      isWicket: false,
      dismissalType: null,
    };
  }
  return {
    runs: 6,
    extras: 0,
    totalRuns: 6,
    isLegal: true,
    isWicket: false,
    dismissalType: null,
  };
}

async function getState(client: PrismaClient): Promise<SimulationState> {
  const match = await client.match.findUniqueOrThrow({ where: { id: "demo" } });
  const balls = await client.ball.findMany({
    where: { matchId: "demo", cycle: match.cycle, innings: match.currentInnings },
    orderBy: { seq: "asc" },
    select: { isLegal: true },
  });
  const legalBalls = balls.filter((ball) => ball.isLegal).length;
  return {
    cycle: match.cycle,
    innings: match.currentInnings,
    overNumber: Math.floor(legalBalls / 6),
    ballNumber: (legalBalls % 6) + 1,
  };
}

async function advanceInnings(client: PrismaClient, state: SimulationState): Promise<SimulationState> {
  const balls = await client.ball.findMany({
    where: { matchId: "demo", cycle: state.cycle, innings: state.innings },
    select: { isLegal: true, isWicket: true },
  });
  const legalBalls = balls.filter((ball) => ball.isLegal).length;
  const wickets = balls.filter((ball) => ball.isWicket).length;
  if (legalBalls < 120 && wickets < 10) return state;
  if (state.innings === 1) {
    await client.match.update({
      where: { id: "demo" },
      data: { currentInnings: 2, status: "LIVE" },
    });
    return { cycle: state.cycle, innings: 2, overNumber: 0, ballNumber: 1 };
  }
  const cycle = state.cycle + 1;
  await client.match.update({
    where: { id: "demo" },
    data: { cycle, currentInnings: 1, status: "LIVE" },
  });
  return { cycle, innings: 1, overNumber: 0, ballNumber: 1 };
}

export async function createWithSequence(client: PrismaClient, input: BallInput): Promise<Ball> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await client.$transaction(async (tx) => {
        const maximum = await tx.ball.aggregate({
          where: { matchId: input.matchId },
          _max: { seq: true },
        });
        return tx.ball.create({
          data: { ...input, seq: (maximum._max.seq ?? 0) + 1 },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        continue;
      }
      throw error;
    }
  }
  throw new Error("Unable to allocate a unique ball sequence");
}

async function runSimulation(): Promise<Ball> {
  const state = await advanceInnings(prisma, await getState(prisma));
  const event = generateEvent();
  const ball = await createWithSequence(prisma, {
    matchId: "demo",
    cycle: state.cycle,
    innings: state.innings,
    overNumber: state.overNumber,
    ballNumber: state.ballNumber,
    batsman: randomItem(batsmen),
    bowler: randomItem(bowlers),
    ...event,
  });

  void broadcastBall("demo", ball).catch((error) => console.error("Ball broadcast failed", error));
  void generateBallCommentary(ball)
    .then(async (commentary) => {
      await prisma.ball.update({ where: { id: ball.id }, data: { commentary } });
      broadcastCommentary("demo", ball.id, commentary);
    })
    .catch((error) => console.error("Commentary generation failed", error));
  void scoreCompletedOvers(prisma, "demo")
    .then((scored) => {
      if (scored > 0) broadcastLeaderboard("demo");
    })
    .catch((error) => console.error("Prediction scoring failed", error));
  return ball;
}

export function simulateOneBall(): Promise<Ball> {
  const next = simulationQueue.then(runSimulation, runSimulation);
  simulationQueue = next.catch(() => null as unknown as Ball);
  return next;
}

export async function startSimulator(): Promise<void> {
  await ensureDemoMatch();
  if (timer) return;
  void simulateOneBall();
  timer = setInterval(() => {
    void simulateOneBall();
  }, 3_000);
}

export function stopSimulator(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
