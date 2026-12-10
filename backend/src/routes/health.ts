import { Router } from "express";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { getEmbeddingProvider, getLlmProvider } from "../services/ai";
import { getStorage } from "../services/storage";

export const healthRouter = Router();

healthRouter.get("/health", async (_req, res) => {
  res.json({
    status: "ok",
    service: "virallens-api",
    time: new Date().toISOString(),
  });
});

healthRouter.get("/ready", async (_req, res) => {
  const checks: Record<string, { ok: boolean; detail?: string }> = {};

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = { ok: true };
  } catch (err) {
    checks.database = {
      ok: false,
      detail: err instanceof Error ? err.message : "database unreachable",
    };
  }

  try {
    const storage = getStorage();
    checks.storage = { ok: true, detail: storage.name };
  } catch (err) {
    checks.storage = {
      ok: false,
      detail: err instanceof Error ? err.message : "storage misconfigured",
    };
  }

  try {
    checks.llm = { ok: true, detail: getLlmProvider().name };
  } catch (err) {
    checks.llm = {
      ok: false,
      detail: err instanceof Error ? err.message : "llm misconfigured",
    };
  }

  try {
    const embedder = getEmbeddingProvider();
    checks.embeddings = {
      ok: true,
      detail: `${embedder.name}:${embedder.dimensions}`,
    };
  } catch (err) {
    checks.embeddings = {
      ok: false,
      detail: err instanceof Error ? err.message : "embeddings misconfigured",
    };
  }

  const ready = Object.values(checks).every((c) => c.ok);
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    env: env.NODE_ENV,
    checks,
    time: new Date().toISOString(),
  });
});
