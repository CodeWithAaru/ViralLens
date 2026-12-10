import { describe, expect, it, vi } from "vitest";
import { embedAndStore } from "../../src/services/rag/EmbeddingPipeline";
import type { EmbeddingProvider } from "../../src/services/ai/types";
import { isFullyIndexed } from "../../src/services/rag/RagIngestionService";
import type { RagIngestionResult } from "../../src/services/rag/types";

function mockProvider(impl: EmbeddingProvider["embed"]): EmbeddingProvider {
  return {
    name: "test",
    dimensions: 4,
    embed: impl,
  };
}

describe("embedAndStore", () => {
  it("batches requests and upserts vectors", async () => {
    const upsert = vi.fn(async () => undefined);
    const provider = mockProvider(async (texts) => texts.map(() => [0.1, 0.2, 0.3, 0.4]));

    const result = await embedAndStore(
      [
        { chunkId: "c1", content: "one" },
        { chunkId: "c2", content: "two" },
        { chunkId: "c3", content: "three" },
      ],
      { batchSize: 2, maxRetries: 0 },
      { provider, upsert, sleepFn: async () => undefined },
    );

    expect(result.embeddedCount).toBe(3);
    expect(result.failedChunkIds).toEqual([]);
    expect(upsert).toHaveBeenCalledTimes(3);
  });

  it("retries transient failures then succeeds", async () => {
    let attempts = 0;
    const provider = mockProvider(async (texts) => {
      attempts += 1;
      if (attempts < 3) throw new Error("503 service unavailable");
      return texts.map(() => [0.1, 0.2, 0.3, 0.4]);
    });
    const upsert = vi.fn(async () => undefined);

    const result = await embedAndStore(
      [{ chunkId: "c1", content: "hello" }],
      { batchSize: 8, maxRetries: 3, retryDelayMs: 1 },
      { provider, upsert, sleepFn: async () => undefined },
    );

    expect(result.embeddedCount).toBe(1);
    expect(result.failedChunkIds).toEqual([]);
    expect(attempts).toBe(3);
  });

  it("records failed chunk IDs after retries are exhausted", async () => {
    const provider = mockProvider(async () => {
      throw new Error("500 boom");
    });
    const upsert = vi.fn(async () => undefined);

    const result = await embedAndStore(
      [
        { chunkId: "a", content: "x" },
        { chunkId: "b", content: "y" },
      ],
      { batchSize: 2, maxRetries: 1, retryDelayMs: 1 },
      { provider, upsert, sleepFn: async () => undefined },
    );

    expect(result.embeddedCount).toBe(0);
    expect(result.failedChunkIds).toEqual(["a", "b"]);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not claim full success when only part of the corpus embeds", () => {
    const partial: RagIngestionResult = {
      chunks: [
        {
          chunkId: "1",
          userId: "u",
          documentId: "d",
          documentVersionId: "v",
          content: "a",
          pageNumber: 1,
          chunkIndex: 0,
          metadata: {},
        },
        {
          chunkId: "2",
          userId: "u",
          documentId: "d",
          documentVersionId: "v",
          content: "b",
          pageNumber: 1,
          chunkIndex: 1,
          metadata: {},
        },
      ],
      embeddedCount: 1,
      failedChunkIds: ["2"],
      errors: ["fail"],
      incompleteExtraction: false,
      warnings: [],
      pageCount: 1,
    };
    expect(isFullyIndexed(partial)).toBe(false);
  });
});
