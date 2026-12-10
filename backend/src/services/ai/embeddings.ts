import { createHash } from "crypto";
import { env } from "../../config/env";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import type { EmbeddingProvider } from "./types";

class MockEmbeddingProvider implements EmbeddingProvider {
  readonly name = "mock";
  readonly dimensions: number;

  constructor(dimensions: number) {
    this.dimensions = dimensions;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.hashToVector(text));
  }

  private hashToVector(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    const normalized = text.toLowerCase().trim();
    for (let i = 0; i < normalized.length; i++) {
      const hash = createHash("sha256").update(`${normalized}:${i}`).digest();
      const idx = hash.readUInt32BE(0) % this.dimensions;
      const sign = hash[4]! % 2 === 0 ? 1 : -1;
      vector[idx]! += sign * ((hash[5]! + 1) / 256);
    }
    const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1;
    return vector.map((v) => v / magnitude);
  }
}

class OpenAiCompatibleEmbeddingProvider implements EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(name: string, apiKey: string, baseUrl: string, model: string, dimensions: number) {
    this.name = name;
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.model = model;
    this.dimensions = dimensions;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input: texts,
        dimensions: this.dimensions,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      logger.error(
        { status: response.status, bodyLength: body.length },
        "Embedding request failed",
      );
      throw new AppError("Embedding request failed", {
        statusCode: 502,
        code: "EMBEDDING_ERROR",
      });
    }

    const data = (await response.json()) as {
      data?: Array<{ embedding: number[]; index: number }>;
    };

    if (!data.data?.length) {
      throw new AppError("Embedding provider returned no vectors", {
        statusCode: 502,
        code: "EMBEDDING_EMPTY",
      });
    }

    return data.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  }
}

let embeddingInstance: EmbeddingProvider | null = null;

export function getEmbeddingProvider(): EmbeddingProvider {
  if (embeddingInstance) return embeddingInstance;

  switch (env.EMBEDDING_PROVIDER) {
    case "mock":
      embeddingInstance = new MockEmbeddingProvider(env.EMBEDDING_DIMENSIONS);
      break;
    case "openai":
      embeddingInstance = new OpenAiCompatibleEmbeddingProvider(
        "openai",
        env.EMBEDDING_API_KEY || env.LLM_API_KEY,
        env.EMBEDDING_BASE_URL || "https://api.openai.com/v1",
        env.EMBEDDING_MODEL,
        env.EMBEDDING_DIMENSIONS,
      );
      break;
    case "ollama":
      embeddingInstance = new OpenAiCompatibleEmbeddingProvider(
        "ollama",
        env.EMBEDDING_API_KEY || "ollama",
        env.EMBEDDING_BASE_URL || "http://127.0.0.1:11434/v1",
        env.EMBEDDING_MODEL,
        env.EMBEDDING_DIMENSIONS,
      );
      break;
    default:
      throw new AppError(`Unsupported embedding provider: ${env.EMBEDDING_PROVIDER}`, {
        statusCode: 500,
        code: "CONFIG_ERROR",
      });
  }

  logger.info(
    { provider: embeddingInstance.name, dimensions: embeddingInstance.dimensions },
    "Embedding provider ready",
  );
  return embeddingInstance;
}
