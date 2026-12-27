import type { PrismaClient } from "@prisma/client";
import { AppError } from "../lib/errors.js";

export type PredictionBucket = "0-5" | "6-10" | "11+";

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function pointsForPrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
  if (predicted === actual) return 10;
  const order: PredictionBucket[] = ["0-5", "6-10", "11+"];
  return Math.abs(order.indexOf(predicted) - order.indexOf(actual)) === 1 ? 3 : 0;
}

export async function scoreCompletedOvers(prisma: PrismaClient, matchId: string): Promise<number> {
  const predictions = await prisma.prediction.findMany({
    where: { matchId, points: 0 },
    select: { id: true, cycle: true, innings: true, over: true, bucket: true },
  });
  let scored = 0;
  for (const prediction of predictions) {
    const balls = await prisma.ball.findMany({
      where: {
        matchId,
        cycle: prediction.cycle,
        innings: prediction.innings,
        overNumber: prediction.over,
      },
      select: { isLegal: true, totalRuns: true },
    });
    const legalBalls = balls.filter((ball) => ball.isLegal).length;
    if (legalBalls < 6) continue;
    const actual = bucketForRuns(balls.reduce((sum, ball) => sum + ball.totalRuns, 0));
    const predicted = ({
      ZERO_TO_FIVE: "0-5",
      SIX_TO_TEN: "6-10",
      ELEVEN_PLUS: "11+",
    } as const)[prediction.bucket];
    await prisma.prediction.update({
      where: { id: prediction.id },
      data: { points: pointsForPrediction(predicted, actual) },
    });
    scored += 1;
  }
  return scored;
}

export async function requirePredictionWindow(
  prisma: PrismaClient,
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
): Promise<void> {
  const existing = await prisma.ball.findFirst({
    where: { matchId, cycle, innings, overNumber: over },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, "Predictions are locked for this over", "PREDICTION_LOCKED");
  }
}
