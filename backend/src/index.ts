import fs from "fs/promises";
import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { ensureVectorIndexes } from "./services/rag";
import { sweepOrphanStorageKeys } from "./services/storage/orphanCleanup";

async function bootstrap() {
  if (env.STORAGE_DRIVER === "local") {
    await fs.mkdir(env.storageLocalPath, { recursive: true });
  }

  await prisma.$connect();
  await ensureVectorIndexes();
  void sweepOrphanStorageKeys().catch((err) => {
    logger.warn({ err }, "Orphan storage sweep failed at startup");
  });

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        storage: env.STORAGE_DRIVER,
        llm: env.LLM_PROVIDER,
        embeddings: env.EMBEDDING_PROVIDER,
      },
      "ViralLens API listening",
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down");
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, "Failed to start ViralLens API");
  process.exit(1);
});
