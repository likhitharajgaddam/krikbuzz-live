import { createServer } from "http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { createSocketServer } from "./socket.js";
import { ensureDemoMatch, startSimulator } from "./services/simulator.js";
import { ensureDemoBots, startBotService, stopBotService } from "./services/bots.js";

async function main(): Promise<void> {
  await ensureDemoMatch();
  await ensureDemoBots();
  const app = createApp();
  const httpServer = createServer(app);
  createSocketServer(httpServer);
  await startSimulator();
  startBotService();
  httpServer.listen(env.PORT, () => {
    console.log(`Krikbuzz server listening on port ${env.PORT}`);
  });
  const shutdown = async () => {
    stopBotService();
    httpServer.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((error) => {
  console.error("Server startup failed", error);
  process.exit(1);
});
