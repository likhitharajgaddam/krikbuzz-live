import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import cors from "cors";
import helmet from "helmet";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@prisma/client";
import { frontendOrigin } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { AppError, errorResponse } from "./lib/errors.js";
import {
  createToken,
  hashPassword,
  verifyPassword,
  type AuthUser,
} from "./lib/auth.js";
import { requireAdmin, requireAuth } from "./middleware/auth.js";
import { calculateScore } from "./services/score.js";
import {
  requirePredictionWindow,
} from "./services/predictions.js";
import {
  enforceChatRateLimit,
  sanitizeChatText,
} from "./services/chat.js";
import { askMatch, moderateChat, type MatchContext } from "./services/ai.js";
import { simulateOneBall } from "./services/simulator.js";
import {
  broadcastChat,
  broadcastLeaderboard,
} from "./socket.js";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(72),
  name: z.string().trim().min(2).max(60),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

const chatSchema = z.object({
  text: z.string().min(1).max(500),
});

const askSchema = z.object({
  question: z.string().trim().min(1).max(500),
});

const adminUserSchema = z.object({
  email: z.string().email(),
  name: z.string().trim().min(2).max(60),
  password: z.string().min(8).max(72).optional(),
  role: z.enum(["FAN", "ADMIN"]),
});

function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);
}

function publicUser(user: AuthUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function predictionBucket(value: "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS"): "0-5" | "6-10" | "11+" {
  const map: Record<"ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS", "0-5" | "6-10" | "11+"> = {
    ZERO_TO_FIVE: "0-5",
    SIX_TO_TEN: "6-10",
    ELEVEN_PLUS: "11+",
  };
  return map[value];
}

function bucketEnum(value: "0-5" | "6-10" | "11+"): "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS" {
  const map: Record<"0-5" | "6-10" | "11+", "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS"> = {
    "0-5": "ZERO_TO_FIVE",
    "6-10": "SIX_TO_TEN",
    "11+": "ELEVEN_PLUS",
  };
  return map[value];
}

function param(req: Request, name: string): string {
  return String(req.params[name]);
}

export function createApp(client: PrismaClient = prisma): Express {
  const app = express();
  app.use(helmet());
  app.use(
    cors({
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
        callback(new AppError(403, "Origin not allowed", "CORS_REJECTED"));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  app.post(
    "/api/auth/signup",
    asyncHandler(async (req, res) => {
      const input = signupSchema.parse(req.body);
      const existing = await client.user.findUnique({ where: { email: input.email } });
      if (existing) throw new AppError(409, "Email already registered", "EMAIL_EXISTS");
      const user = await client.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash: await hashPassword(input.password),
          role: "FAN",
        },
      });
      const authUser: AuthUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
      res.status(201).json({ token: createToken(authUser), user: publicUser(authUser) });
    }),
  );

  app.post(
    "/api/auth/login",
    asyncHandler(async (req, res) => {
      const input = loginSchema.parse(req.body);
      const user = await client.user.findUnique({ where: { email: input.email } });
      if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
        throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
      }
      const authUser: AuthUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
      res.json({ token: createToken(authUser), user: publicUser(authUser) });
    }),
  );

  app.post(
    "/api/admin/users",
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const input = adminUserSchema.parse(req.body);
      const existing = await client.user.findUnique({ where: { email: input.email } });
      if (existing) {
        const updated = await client.user.update({
          where: { id: existing.id },
          data: { role: input.role },
        });
        res.json({ user: publicUser({
          id: updated.id,
          name: updated.name,
          email: updated.email,
          role: updated.role,
        }) });
        return;
      }
      if (!input.password) {
        throw new AppError(400, "Password required for a new admin", "VALIDATION_ERROR");
      }
      const created = await client.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash: await hashPassword(input.password),
          role: input.role,
        },
      });
      res.status(201).json({ user: publicUser({
        id: created.id,
        name: created.name,
        email: created.email,
        role: created.role,
      }) });
    }),
  );

  app.get(
    "/api/matches",
    asyncHandler(async (_req, res) => {
      const matches = await client.match.findMany({ orderBy: { createdAt: "asc" } });
      const balls = await client.ball.findMany({
        where: {
          matchId: { in: matches.map((match) => match.id) },
        },
        orderBy: { seq: "asc" },
      });
      const result = matches.map((match) => {
        const currentBalls = balls.filter(
          (ball) => ball.matchId === match.id && ball.cycle === match.cycle &&
            ball.innings === match.currentInnings,
        );
        return { ...match, score: calculateScore(currentBalls) };
      });
      res.json({ matches: result });
    }),
  );

  app.get(
    "/api/matches/:id/balls",
    asyncHandler(async (req, res) => {
      const matchId = param(req, "id");
      const since = req.query.since === undefined ? 0 : Number(req.query.since);
      if (!Number.isFinite(since) || since < 0) {
        throw new AppError(400, "since must be a non-negative number", "VALIDATION_ERROR");
      }
      const balls = await client.ball.findMany({
        where: { matchId, seq: { gt: since } },
        orderBy: { seq: "asc" },
      });
      res.json({ balls });
    }),
  );

  app.post(
    "/api/matches/:id/predictions",
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = predictionSchema.parse(req.body);
      const matchId = param(req, "id");
      const match = await client.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
      await requirePredictionWindow(client, match.id, match.cycle, input.innings, input.over);
      try {
        const prediction = await client.prediction.create({
          data: {
            userId: req.user!.id,
            matchId: match.id,
            cycle: match.cycle,
            innings: input.innings,
            over: input.over,
            bucket: bucketEnum(input.bucket),
          },
        });
        res.status(201).json({
          prediction: {
            ...prediction,
            bucket: predictionBucket(prediction.bucket),
          },
        });
        broadcastLeaderboard(match.id);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new AppError(409, "Prediction already submitted", "DUPLICATE_PREDICTION");
        }
        throw error;
      }
    }),
  );

  app.get(
    "/api/matches/:id/predictions",
    requireAuth,
    asyncHandler(async (req, res) => {
      const matchId = param(req, "id");
      const match = await client.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
      const predictions = await client.prediction.findMany({
        where: { matchId, cycle: match.cycle, userId: req.user!.id },
        orderBy: [{ innings: "asc" }, { over: "asc" }],
      });
      res.json({
        predictions: predictions.map((prediction) => ({
          ...prediction,
          bucket: predictionBucket(prediction.bucket),
        })),
      });
    }),
  );

  app.get(
    "/api/matches/:id/leaderboard",
    requireAuth,
    asyncHandler(async (req, res) => {
      const matchId = param(req, "id");
      const predictions = await client.prediction.findMany({
        where: { matchId },
        select: {
          id: true,
          points: true,
          user: { select: { id: true, name: true } },
        },
      });
      const totals = new Map<string, { name: string; points: number; correct: number }>();
      for (const prediction of predictions) {
        const current = totals.get(prediction.user.id) ?? {
          name: prediction.user.name,
          points: 0,
          correct: 0,
        };
        current.points += prediction.points;
        if (prediction.points === 10) current.correct += 1;
        totals.set(prediction.user.id, current);
      }
      const leaderboard = [...totals.entries()]
        .map(([id, value]) => ({ userId: id, ...value }))
        .sort((a, b) => b.points - a.points || b.correct - a.correct || a.name.localeCompare(b.name))
        .map((entry, index) => ({ ...entry, rank: index + 1 }));
      res.json({
        leaderboard,
        currentUserId: req.user!.id,
      });
    }),
  );

  app.get(
    "/api/matches/:id/chat",
    requireAuth,
    asyncHandler(async (req, res) => {
      const matchId = param(req, "id");
      const messages = await client.chatMessage.findMany({
        where: { matchId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
        take: 100,
      });
      res.json({ messages });
    }),
  );

  app.post(
    "/api/matches/:id/chat",
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = chatSchema.parse(req.body);
      const matchId = param(req, "id");
      const match = await client.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
      const text = sanitizeChatText(input.text);
      if (!text) throw new AppError(422, "Message is empty", "INVALID_MESSAGE");
      enforceChatRateLimit(req.user!.id);
      if (!(await moderateChat(text))) {
        throw new AppError(422, "Message rejected by moderation", "MODERATION_REJECTED");
      }
      const message = await client.chatMessage.create({
        data: { userId: req.user!.id, matchId, text },
        include: { user: { select: { id: true, name: true } } },
      });
      broadcastChat(matchId, message);
      res.status(201).json({ message });
    }),
  );

  app.post(
    "/api/matches/:id/ask",
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = askSchema.parse(req.body);
      const matchId = param(req, "id");
      const match = await client.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError(404, "Match not found", "MATCH_NOT_FOUND");
      const balls = await client.ball.findMany({
        where: { matchId: match.id, cycle: match.cycle },
        orderBy: { seq: "asc" },
      });
      const currentBalls = balls.filter((ball) => ball.innings === match.currentInnings);
      const firstInningsBalls = balls.filter((ball) => ball.innings === 1);
      const score = calculateScore(currentBalls);
      const batsmen = new Map<string, number>();
      const sixHitters = new Map<string, number>();
      for (const ball of currentBalls) {
        batsmen.set(ball.batsman, (batsmen.get(ball.batsman) ?? 0) + ball.runs);
        if (ball.runs === 6) {
          sixHitters.set(ball.batsman, (sixHitters.get(ball.batsman) ?? 0) + 1);
        }
      }
      const top = [...batsmen.entries()].sort((a, b) => b[1] - a[1])[0];
      const topSix = [...sixHitters.entries()].sort((a, b) => b[1] - a[1])[0];
      const firstInningsScore = calculateScore(firstInningsBalls);
      const context: MatchContext = {
        matchName: match.name,
        teams: `${match.teamA} vs ${match.teamB}`,
        innings: match.currentInnings,
        runs: score.runs,
        wickets: score.wickets,
        overs: score.overs,
        runRate: score.runRate,
        topScorer: top?.[0] ?? null,
        topScorerRuns: top?.[1] ?? 0,
        topSixHitter: topSix?.[0] ?? null,
        topSixCount: topSix?.[1] ?? 0,
        target: match.currentInnings === 2 ? firstInningsScore.runs + 1 : null,
      };
      res.json({ answer: await askMatch(input.question, context) });
    }),
  );

  app.post(
    "/api/matches/:id/simulate",
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      if (param(req, "id") !== "demo") {
        throw new AppError(404, "Only the demo match can be simulated", "MATCH_NOT_FOUND");
      }
      res.status(201).json({ ball: await simulateOneBall() });
    }),
  );

  app.use((_req, _res, next) => {
    next(new AppError(404, "Route not found", "NOT_FOUND"));
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const result = errorResponse(error);
    if (result.status === 500) console.error(error);
    res.status(result.status).json(result.body);
  });

  return app;
}
