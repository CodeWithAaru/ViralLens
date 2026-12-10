import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { getEmbeddingProvider } from "../ai";
import { upsertChunkEmbedding } from "../documents/vectorStore";
import type {
  EmbeddingPipelineDeps,
  EmbeddingPipelineOptions,
  EmbeddingPipelineResult,
  RagChunk,
} from "./types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err: unknown): boolean {
  if (!(err instanceof Error)) return true;
  const message = err.message.toLowerCase();
  if (message.includes("validation") || message.includes("empty")) return false;
  if (message.includes("401") || message.includes("403") || message.includes("invalid api")) {
    return false;
  }
  return true;
}

/**
 * Independently testable embedding pipeline: batch → retry → upsert.
 * Does not decide document READY/PARTIAL status — callers do.
 */
export async function embedAndStore(
  chunks: Array<Pick<RagChunk, "chunkId" | "content">>,
  options: EmbeddingPipelineOptions = {},
  deps: EmbeddingPipelineDeps = {},
): Promise<EmbeddingPipelineResult> {
  const batchSize = options.batchSize ?? env.EMBEDDING_BATCH_SIZE;
  const maxRetries = options.maxRetries ?? env.EMBEDDING_MAX_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? env.EMBEDDING_RETRY_DELAY_MS;
  const failFast = options.failFast ?? false;

  const provider = deps.provider ?? getEmbeddingProvider();
  const upsert = deps.upsert ?? upsertChunkEmbedding;
  const wait = deps.sleepFn ?? sleep;

  let embeddedCount = 0;
  const failedChunkIds: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);
    let lastError: unknown = null;
    let succeeded = false;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const vectors = await provider.embed(batch.map((c) => c.content));
        if (vectors.length !== batch.length) {
          throw new Error(
            `Embedding provider returned ${vectors.length} vectors for ${batch.length} chunks`,
          );
        }
        for (let j = 0; j < batch.length; j++) {
          await upsert(batch[j]!.chunkId, vectors[j]!);
          embeddedCount += 1;
        }
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        const retryable = isRetryableError(err);
        if (!retryable || attempt >= maxRetries) {
          break;
        }
        const delay = retryDelayMs * 2 ** attempt;
        logger.warn(
          {
            attempt: attempt + 1,
            maxRetries,
            delay,
            batchStart: i,
            batchSize: batch.length,
            err,
          },
          "Embedding batch failed; retrying",
        );
        await wait(delay);
      }
    }

    if (!succeeded) {
      const message =
        lastError instanceof Error ? lastError.message : "Embedding batch failed";
      errors.push(message);
      for (const chunk of batch) {
        failedChunkIds.push(chunk.chunkId);
      }
      logger.error(
        { err: lastError, batchStart: i, batchSize: batch.length },
        "Embedding batch failed after retries",
      );
      if (failFast) {
        // Mark remaining unprocessed chunks as failed
        for (let k = i + batchSize; k < chunks.length; k++) {
          failedChunkIds.push(chunks[k]!.chunkId);
        }
        break;
      }
    }
  }

  return { embeddedCount, failedChunkIds, errors };
}
