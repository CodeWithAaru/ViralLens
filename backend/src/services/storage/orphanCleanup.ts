import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { getStorage } from "./index";

const MAX_ATTEMPTS = 5;

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Delete a storage key with bounded retries; log key only (never file bytes). */
export async function deleteStorageKeyWithRetry(
  storageKey: string,
  context: { userId?: string; documentId?: string } = {},
): Promise<boolean> {
  const storage = getStorage();
  let lastError: string | null = null;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await storage.delete(storageKey);
      return true;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "delete failed";
      logger.warn(
        { storageKey, attempt, documentId: context.documentId },
        "Storage delete failed; retrying",
      );
      await sleep(100 * attempt);
    }
  }

  await prisma.orphanStorageKey.upsert({
    where: { storageKey },
    create: {
      storageKey,
      userId: context.userId,
      documentId: context.documentId,
      attempts: 3,
      lastError,
    },
    update: {
      attempts: { increment: 1 },
      lastError,
      userId: context.userId,
      documentId: context.documentId,
    },
  });

  return false;
}

/** Sweep orphaned storage keys (startup / periodic). */
export async function sweepOrphanStorageKeys(limit = 50): Promise<number> {
  const orphans = await prisma.orphanStorageKey.findMany({
    where: { attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let cleaned = 0;
  const storage = getStorage();

  for (const orphan of orphans) {
    try {
      await storage.delete(orphan.storageKey);
      await prisma.orphanStorageKey.delete({ where: { id: orphan.id } });
      cleaned += 1;
    } catch (err) {
      const lastError = err instanceof Error ? err.message : "delete failed";
      await prisma.orphanStorageKey.update({
        where: { id: orphan.id },
        data: {
          attempts: { increment: 1 },
          lastError,
        },
      });
      logger.warn(
        { storageKey: orphan.storageKey, attempts: orphan.attempts + 1 },
        "Orphan storage sweep failed",
      );
    }
  }

  if (cleaned > 0) {
    logger.info({ cleaned }, "Orphan storage keys cleaned");
  }
  return cleaned;
}
