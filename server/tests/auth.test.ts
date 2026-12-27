import { describe, expect, it } from "vitest";
import supertest from "supertest";
import { createApp } from "../src/app.js";
import {
  createToken,
  hashPassword,
  verifyPassword,
  verifyToken,
} from "../src/lib/auth.js";
import { requireAdmin, requireAuth } from "../src/middleware/auth.js";
import { Prisma, type PrismaClient } from "@prisma/client";

describe("authentication", () => {
  it("hashes passwords and verifies them", async () => {
    const hash = await hashPassword("correct horse");
    expect(hash).not.toBe("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  it("creates signed tokens for signup and login users", () => {
    const user = { id: "u1", name: "Fan", email: "fan@example.com", role: "FAN" as const };
    const token = createToken(user);
    expect(verifyToken(token)).toMatchObject({ id: "u1", email: "fan@example.com", role: "FAN" });
  });

  it("rejects non-admin role authorization", () => {
    const req = { user: { id: "u1", name: "Fan", email: "fan@example.com", role: "FAN" } };
    expect(() =>
      requireAdmin(req as never, {} as never, () => undefined),
    ).toThrowError(/Admin access required/);
  });

  it("accepts a valid bearer token", () => {
    const token = createToken({
      id: "u1",
      name: "Fan",
      email: "fan@example.com",
      role: "FAN",
    });
    let called = false;
    requireAuth(
      {
        header: (name: string) => name === "authorization" ? `Bearer ${token}` : undefined,
      } as never,
      {} as never,
      () => { called = true; },
    );
    expect(called).toBe(true);
  });
});

describe("HTTP contract", () => {
  it("returns the required health response", async () => {
    const app = createApp({} as unknown as PrismaClient);
    const response = await supertest(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("returns signup and login token responses", async () => {
    const passwordHash = await hashPassword("password123");
    const user = {
      id: "u1",
      name: "Fan",
      email: "fan@example.com",
      passwordHash,
      role: "FAN" as const,
      createdAt: new Date(),
    };
    const mock = {
      user: {
        findUnique: async () => null,
        create: async () => user,
      },
    };
    const app = createApp(mock as unknown as PrismaClient);
    const signup = await supertest(app)
      .post("/api/auth/signup")
      .send({ email: user.email, password: "password123", name: user.name });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toEqual(expect.any(String));
    expect(signup.body.user).toMatchObject({ email: user.email, role: "FAN" });

    const loginMock = {
      user: {
        findUnique: async () => user,
      },
    };
    const loginApp = createApp(loginMock as unknown as PrismaClient);
    const login = await supertest(loginApp)
      .post("/api/auth/login")
      .send({ email: user.email, password: "password123" });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("rejects duplicate predictions at the API boundary", async () => {
    const token = createToken({
      id: "u1",
      name: "Fan",
      email: "fan@example.com",
      role: "FAN",
    });
    const mock = {
      match: {
        findUnique: async () => ({ id: "demo" }),
      },
      ball: {
        findFirst: async () => null,
      },
      prediction: {
        create: async () => {
          throw new Prisma.PrismaClientKnownRequestError("duplicate", {
            code: "P2002",
            clientVersion: "test",
          });
        },
      },
    };
    const app = createApp(mock as unknown as PrismaClient);
    const response = await supertest(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: "0-5" });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DUPLICATE_PREDICTION");
  });

  it("answers grounded Ask the Match questions from database values", async () => {
    const token = createToken({
      id: "u1",
      name: "Fan",
      email: "fan@example.com",
      role: "FAN",
    });
    const match = {
      id: "demo",
      name: "India vs Australia",
      teamA: "India",
      teamB: "Australia",
      status: "LIVE",
      currentInnings: 1,
      cycle: 1,
      createdAt: new Date(),
    };
    const balls = [
      {
        id: "b1",
        matchId: "demo",
        cycle: 1,
        seq: 1,
        innings: 1,
        overNumber: 0,
        ballNumber: 1,
        batsman: "Virat",
        bowler: "Starc",
        runs: 6,
        extras: 0,
        totalRuns: 6,
        isLegal: true,
        isWicket: false,
        dismissalType: null,
        commentary: null,
        createdAt: new Date(),
      },
      {
        id: "b2",
        matchId: "demo",
        cycle: 1,
        seq: 2,
        innings: 1,
        overNumber: 0,
        ballNumber: 2,
        batsman: "Virat",
        bowler: "Starc",
        runs: 1,
        extras: 0,
        totalRuns: 1,
        isLegal: true,
        isWicket: true,
        dismissalType: "Caught",
        commentary: null,
        createdAt: new Date(),
      },
    ];
    const mock = {
      match: { findUnique: async () => match },
      ball: { findMany: async () => balls },
    };
    const app = createApp(mock as unknown as PrismaClient);
    const cases = [
      ["Who is the top scorer?", "Virat"],
      ["What is the current score?", "7/1"],
      ["How many wickets have fallen?", "1 wicket"],
      ["What is the current run rate?", "21.00"],
      ["Who scored the most sixes?", "Virat"],
      ["What is a statistic that is not stored in the database?", "does not contain"],
    ] as const;
    for (const [question, expected] of cases) {
      const response = await supertest(app)
        .post("/api/matches/demo/ask")
        .set("Authorization", `Bearer ${token}`)
        .send({ question });
      expect(response.status).toBe(200);
      expect(response.body.answer).toContain(expected);
    }
  });
});
