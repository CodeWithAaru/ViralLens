import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import path from "path";

loadDotenv();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("7d"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_PATH: z.string().default("./storage"),

  S3_BUCKET: z.string().optional().default(""),
  S3_REGION: z.string().optional().default(""),
  S3_ACCESS_KEY_ID: z.string().optional().default(""),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(""),
  S3_ENDPOINT: z.string().optional().default(""),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === "true")
    .default("false"),

  LLM_PROVIDER: z.enum(["openai", "anthropic", "ollama", "mock"]).default("mock"),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_BASE_URL: z.string().optional().default(""),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),

  EMBEDDING_PROVIDER: z.enum(["openai", "ollama", "mock"]).default("mock"),
  EMBEDDING_API_KEY: z.string().optional().default(""),
  EMBEDDING_BASE_URL: z.string().optional().default(""),
  EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().positive().default(16),
  EMBEDDING_MAX_RETRIES: z.coerce.number().int().nonnegative().default(3),
  EMBEDDING_RETRY_DELAY_MS: z.coerce.number().int().nonnegative().default(250),

  CHUNK_SIZE: z.coerce.number().int().positive().default(1000),
  CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(200),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(20 * 1024 * 1024),
  ALLOWED_MIME_TYPES: z
    .string()
    .default(
      "application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),

  OCR_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === "true")
    .default("false"),
  // Only "none" is supported today — scanned PDFs fail with OCR_REQUIRED.
  OCR_PROVIDER: z.enum(["none"]).default("none"),

  RETRIEVAL_TOP_K: z.coerce.number().int().positive().default(6),
  RETRIEVAL_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.25),
  RETRIEVAL_CURRENT_VERSION_ONLY: z
    .string()
    .optional()
    .transform((v) => v !== "false")
    .default("true"),
  RETRIEVAL_HYBRID_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== "false")
    .default("true"),
  RETRIEVAL_OVERFETCH: z.coerce.number().int().positive().default(3),
  RETRIEVAL_MAX_PER_DOCUMENT: z.coerce.number().int().positive().default(3),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

if (data.STORAGE_DRIVER === "s3") {
  console.error(
    "STORAGE_DRIVER=s3 is not implemented with SigV4. Use STORAGE_DRIVER=local (default) or wire @aws-sdk/client-s3 before enabling S3.",
  );
  process.exit(1);
}

if (data.NODE_ENV === "production") {
  const prodErrors: string[] = [];
  if (data.LLM_PROVIDER === "mock") {
    prodErrors.push("LLM_PROVIDER=mock is not allowed in production");
  }
  if (data.EMBEDDING_PROVIDER === "mock") {
    prodErrors.push("EMBEDDING_PROVIDER=mock is not allowed in production");
  }
  if (/change-me/i.test(data.JWT_SECRET) || data.JWT_SECRET.length < 32) {
    prodErrors.push("JWT_SECRET must be a strong secret (not a placeholder) in production");
  }
  if (prodErrors.length > 0) {
    console.error("Invalid production environment:");
    for (const msg of prodErrors) console.error(`  - ${msg}`);
    process.exit(1);
  }
}

export const env = {
  ...data,
  storageLocalPath: path.resolve(data.STORAGE_LOCAL_PATH),
  isProd: data.NODE_ENV === "production",
  isDev: data.NODE_ENV === "development",
};

export type Env = typeof env;
