import { describe, expect, it } from "vitest";
import { calculateScore } from "../src/services/score.js";
import {
  bucketForRuns,
  pointsForPrediction,
  requirePredictionWindow,
} from "../src/services/predictions.js";
import { enforceChatRateLimit } from "../src/services/chat.js";
import { AppError } from "../src/lib/errors.js";

describe("score calculation", () => {
  it("uses legal deliveries for overs and run rate", () => {
    const result = calculateScore([
      { runs: 1, extras: 0, totalRuns: 1, isLegal: true, isWicket: false },
      { runs: 0, extras: 1, totalRuns: 1, isLegal: false, isWicket: false },
      { runs: 4, extras: 0, totalRuns: 4, isLegal: true, isWicket: true },
    ]);
    expect(result).toEqual({
      runs: 6,
      wickets: 1,
      legalBalls: 2,
      overs: "0.2",
      runRate: 18,
    });
  });

  it("formats 58 legal deliveries as 9.4 overs", () => {
    const balls = Array.from({ length: 58 }, (_, index) => ({
      runs: 1,
      extras: 0,
      totalRuns: 1,
      isLegal: true,
      isWicket: false,
      seq: index,
    }));
    expect(calculateScore(balls).overs).toBe("9.4");
  });
});

describe("prediction rules", () => {
  it("scores exact and adjacent buckets", () => {
    expect(bucketForRuns(5)).toBe("0-5");
    expect(bucketForRuns(10)).toBe("6-10");
    expect(bucketForRuns(11)).toBe("11+");
    expect(pointsForPrediction("0-5", "0-5")).toBe(10);
    expect(pointsForPrediction("0-5", "6-10")).toBe(3);
    expect(pointsForPrediction("0-5", "11+")).toBe(0);
  });

  it("locks predictions once an over starts", async () => {
    const client = {
      ball: { findFirst: async () => ({ id: "ball-1" }) },
    };
    await expect(
      requirePredictionWindow(client as never, "demo", 1, 1, 0),
    ).rejects.toMatchObject({ status: 409, code: "PREDICTION_LOCKED" });
  });
});

describe("chat rate limiting", () => {
  it("allows five messages and rejects the sixth", () => {
    const userId = `rate-${Date.now()}`;
    for (let index = 0; index < 5; index += 1) enforceChatRateLimit(userId);
    expect(() => enforceChatRateLimit(userId)).toThrow(AppError);
  });
});
