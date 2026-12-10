import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authRouter } from "./routes/auth";
import { chatRouter } from "./routes/chat";
import { documentsRouter } from "./routes/documents";
import { healthRouter } from "./routes/health";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: true,
    }),
  );

  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) => req.url === "/health" || req.url === "/ready",
      },
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url,
          };
        },
      },
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "*.password",
          "*.passwordHash",
          "*.apiKey",
          "*.token",
          "LLM_API_KEY",
          "EMBEDDING_API_KEY",
          "JWT_SECRET",
        ],
        remove: true,
      },
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many authentication attempts" } },
  });

  const uploadLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many uploads" } },
  });

  const askLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many questions" } },
  });

  const fileLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many file requests" } },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests" } },
  });

  app.use(healthRouter);
  app.use("/api/auth", authLimiter, authRouter);

  // Apply specialized limiters before the general documents router mounts
  app.use("/api/documents", (req, res, next) => {
    if (req.method === "POST" && (req.path === "/" || req.path.endsWith("/versions"))) {
      return uploadLimiter(req, res, next);
    }
    if (req.method === "GET" && req.path.endsWith("/file")) {
      return fileLimiter(req, res, next);
    }
    return apiLimiter(req, res, next);
  }, documentsRouter);

  app.use("/api/chat", (req, res, next) => {
    if (req.method === "POST" && req.path === "/ask") {
      return askLimiter(req, res, next);
    }
    return apiLimiter(req, res, next);
  }, chatRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
