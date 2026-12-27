import type { PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../lib/auth.js";
import { calculateScore } from "./score.js";
import { broadcastChat } from "../socket.js";

const botProfiles = [
  { name: "BoundaryBoss", points: 34 },
  { name: "SixMachine", points: 27 },
  { name: "SpinWizard", points: 23 },
  { name: "CoverDrive", points: 17 },
  { name: "NightWatcher", points: 10 },
] as const;

const chatLines = [
  "That was a huge momentum shift!",
  "Can anyone stop this partnership?",
  "The bowler needs a tighter line here.",
  "This over could change the whole match.",
  "I am backing the batting side from here.",
  "What a brilliant piece of cricket!",
  "The run rate is climbing fast.",
  "One good over can flip the prediction.",
] as const;

let botTimer: NodeJS.Timeout | null = null;
let botQueue: Promise<void> = Promise.resolve();

function botEmail(name: string): string {
  return `${name.toLowerCase()}@krikbuzz.bot`;
}

export async function ensureDemoBots(client: PrismaClient = prisma): Promise<void> {
  const passwordHash = await hashPassword("krikbuzz-bot-password");
  const match = await client.match.findUnique({ where: { id: "demo" } });
  if (!match) return;

  for (const profile of botProfiles) {
    const user = await client.user.upsert({
      where: { email: botEmail(profile.name) },
      create: {
        email: botEmail(profile.name),
        name: profile.name,
        passwordHash,
        role: "FAN",
      },
      update: { name: profile.name, role: "FAN" },
    });

    await client.prediction.upsert({
      where: {
        userId_matchId_cycle_innings_over: {
          userId: user.id,
          matchId: "demo",
          cycle: match.cycle,
          innings: 1,
          over: 0,
        },
      },
      create: {
        userId: user.id,
        matchId: "demo",
        cycle: match.cycle,
        innings: 1,
        over: 0,
        bucket: "ELEVEN_PLUS",
        points: profile.points,
      },
      update: { points: profile.points },
    });
  }
}

async function sendBotMessage(client: PrismaClient): Promise<void> {
  const match = await client.match.findUnique({ where: { id: "demo" } });
  if (!match) return;
  const balls = await client.ball.findMany({
    where: {
      matchId: "demo",
      cycle: match.cycle,
      innings: match.currentInnings,
    },
    orderBy: { seq: "asc" },
  });
  const score = calculateScore(balls);
  const botIndex = Math.floor(Math.random() * botProfiles.length);
  const profile = botProfiles[botIndex]!;
  const user = await client.user.findUnique({
    where: { email: botEmail(profile.name) },
  });
  if (!user) return;

  const last = balls.at(-1);
  const scoreLine = last
    ? `${profile.name} watched the last ball: ${last.totalRuns} run${last.totalRuns === 1 ? "" : "s"} at ${score.overs}.`
    : `The match is at ${score.runs}/${score.wickets}.`;
  const text = Math.random() < 0.45
    ? scoreLine
    : chatLines[Math.floor(Math.random() * chatLines.length)]!;

  const message = await client.chatMessage.create({
    data: {
      userId: user.id,
      matchId: "demo",
      text,
    },
    include: {
      user: { select: { id: true, name: true } },
    },
  });
  broadcastChat("demo", message);
}

export function startBotService(): void {
  if (botTimer) return;
  botQueue = botQueue.then(async () => {
    await sendBotMessage(prisma);
  });
  botTimer = setInterval(() => {
    botQueue = botQueue.then(async () => {
      await sendBotMessage(prisma);
    }).catch((error) => {
      console.error("Bot chat failed", error);
    });
  }, 12_000);
}

export function stopBotService(): void {
  if (botTimer) clearInterval(botTimer);
  botTimer = null;
}
