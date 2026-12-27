import { describe, expect, it } from "vitest";
import type { Ball, PrismaClient } from "@prisma/client";
import { createWithSequence } from "../src/services/simulator.js";
import { mergeBallSequence } from "../src/socket.js";
import {
  askMatch,
  fallbackBallCommentary,
  generateBallCommentary,
  moderateChat,
  moderateChatFallback,
} from "../src/services/ai.js";
import { env } from "../src/config/env.js";

function ball(seq: number): Ball {
  return {
    id: `b-${seq}`,
    matchId: "demo",
    cycle: 1,
    seq,
    innings: 1,
    overNumber: 0,
    ballNumber: seq,
    batsman: "Virat",
    bowler: "Starc",
    runs: 1,
    extras: 0,
    totalRuns: 1,
    isLegal: true,
    isWicket: false,
    dismissalType: null,
    commentary: null,
    createdAt: new Date(),
  };
}

describe("live ball ordering", () => {
  it("deduplicates replay and live events in ascending sequence", () => {
    const result = mergeBallSequence([ball(1), ball(3)], [ball(2), ball(3), ball(4)]);
    expect(result.map((item) => item.seq)).toEqual([1, 2, 3, 4]);
  });

  it("allocates an increasing sequence number", async () => {
    const created = ball(5);
    const mock = {
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          ball: {
            aggregate: async () => ({ _max: { seq: 4 } }),
            create: async ({ data }: { data: { seq: number } }) =>
              ({ ...created, seq: data.seq }) as Ball,
          },
        }),
    };
    const result = await createWithSequence(mock as unknown as PrismaClient, {
      matchId: "demo",
      cycle: 1,
      innings: 1,
      overNumber: 0,
      ballNumber: 5,
      batsman: "Virat",
      bowler: "Starc",
      runs: 1,
      extras: 0,
      totalRuns: 1,
      isLegal: true,
      isWicket: false,
      dismissalType: null,
    });
    expect(result.seq).toBe(5);
  });
});

describe("AI guardrails", () => {
  it("rejects abusive fallback moderation", async () => {
    expect(moderateChatFallback("You are an idiot")).toBe(false);
  });

  it("generates factual fallback commentary", () => {
    expect(
      fallbackBallCommentary({
        batsman: "Virat",
        bowler: "Starc",
        runs: 6,
        extras: 0,
        isWicket: false,
      }),
    ).toBe("Virat finds the boundary — 6 runs from Starc.");
  });

  it("uses the safe commentary and moderation services without Gemini", async () => {
    const originalKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = undefined;
    try {
      expect(
        await generateBallCommentary({
          batsman: "Virat",
          bowler: "Starc",
          runs: 1,
          extras: 0,
          isWicket: false,
        }),
      ).toBe("Starc to Virat, 1 run.");
      expect(await moderateChat("You are an idiot")).toBe(false);
      expect(await moderateChat("Great shot")).toBe(true);
    } finally {
      env.GEMINI_API_KEY = originalKey;
    }
  });

  it("returns deterministic grounded answers", async () => {
    const answer = await askMatch("What is the current run rate?", {
      matchName: "India vs Australia",
      teams: "India vs Australia",
      innings: 1,
      runs: 42,
      wickets: 2,
      overs: "6.0",
      runRate: 7,
      topScorer: "Virat",
      topScorerRuns: 25,
      topSixHitter: "Virat",
      topSixCount: 2,
      target: null,
    });
    expect(answer).toBe("The current run rate is 7.00.");
  });
});
