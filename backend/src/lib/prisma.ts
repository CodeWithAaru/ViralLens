import { PrismaClient } from "@prisma/client";
import { env } from "../config/env";
import { logger } from "./logger";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.isDev
      ? [
          { emit: "event", level: "query" },
          { emit: "stdout", level: "warn" },
          { emit: "stdout", level: "error" },
        ]
      : [{ emit: "stdout", level: "error" }],
  });

if (env.isDev) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (prisma as any).$on("query", (e: { query: string; duration: number }) => {
    if (e.duration > 200) {
      // Never log full SQL — may contain document/chunk content
      const op = e.query.trim().split(/\s+/)[0]?.toUpperCase() ?? "QUERY";
      logger.debug({ durationMs: e.duration, operation: op }, "Slow query");
    }
  });
}

if (!env.isProd) {
  globalForPrisma.prisma = prisma;
}
