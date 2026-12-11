import { describe, expect, it, vi } from "vitest";
import { retrieve } from "../../src/services/retrieval/RetrievalService";
import {
  applySimilarityThreshold,
  dedupeChunks,
  postProcessChunks,
  selectContextAware,
} from "../../src/services/retrieval/postProcess";
import { reciprocalRankFusion, toRetrievedChunk } from "../../src/services/retrieval/hybrid";
import type { RetrievedChunk, VectorHit } from "../../src/services/retrieval/types";

function hit(partial: Partial<VectorHit> & Pick<VectorHit, "chunkId" | "content" | "distance">): VectorHit {
  return {
    documentId: "doc-1",
    documentVersionId: "ver-1",
    pageNumber: 1,
    chunkIndex: 0,
    documentTitle: "Doc",
    sectionType: "paragraph",
    sectionTitle: null,
    extractionMethod: "PDF_TEXT",
    metadata: { source: "a.pdf" },
    ...partial,
  };
}

function chunk(partial: Partial<RetrievedChunk> & Pick<RetrievedChunk, "chunkId" | "content" | "score">): RetrievedChunk {
  return {
    documentId: "doc-1",
    documentVersionId: "ver-1",
    distance: 1 - partial.score,
    pageNumber: 1,
    chunkIndex: 0,
    documentTitle: "Doc",
    sectionType: "paragraph",
    sectionTitle: null,
    extractionMethod: "PDF_TEXT",
    metadata: null,
    ...partial,
  };
}

describe("retrieve auth and access", () => {
  it("rejects missing userId", async () => {
    await expect(
      retrieve({ userId: "", question: "hello" }, {
        embedQuestion: async () => [0.1],
        queryVectors: async () => [],
      }),
    ).rejects.toThrow(/authenticated user/i);
  });

  it("never queries vectors without binding the authenticated userId", async () => {
    const queryVectors = vi.fn(async (args: { userId: string }) => {
      expect(args.userId).toBe("user-a");
      return [];
    });

    await retrieve(
      { userId: "user-a", question: "What is the policy?" },
      {
        embedQuestion: async () => [0.1, 0.2],
        queryVectors,
        queryKeywords: async () => [],
      },
    );

    expect(queryVectors).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-a" }),
    );
  });

  it("returns empty chunks when vector search finds nothing", async () => {
    const result = await retrieve(
      { userId: "user-a", question: "missing topic", hybrid: false },
      {
        embedQuestion: async () => [0.1],
        queryVectors: async () => [],
      },
    );
    expect(result.chunks).toEqual([]);
    expect(result.queryEmbedding).toEqual([0.1]);
  });

  it("checks document access before searching scoped documents", async () => {
    const assertDocumentAccess = vi.fn(async () => {
      throw new Error("Document not found");
    });

    await expect(
      retrieve(
        { userId: "user-a", question: "q", documentId: "doc-x" },
        {
          assertDocumentAccess,
          embedQuestion: async () => [0.1],
          queryVectors: async () => [],
        },
      ),
    ).rejects.toThrow(/not found/i);

    expect(assertDocumentAccess).toHaveBeenCalledWith("user-a", "doc-x");
  });
});

describe("post-process quality", () => {
  it("applies similarity threshold", () => {
    const result = applySimilarityThreshold(
      [
        chunk({ chunkId: "a", content: "keep", score: 0.8 }),
        chunk({ chunkId: "b", content: "drop", score: 0.1 }),
      ],
      0.25,
    );
    expect(result.map((c) => c.chunkId)).toEqual(["a"]);
  });

  it("dedupes identical content", () => {
    const result = dedupeChunks([
      chunk({ chunkId: "a", content: "Same text here", score: 0.9 }),
      chunk({ chunkId: "b", content: "same   text here", score: 0.8 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.chunkId).toBe("a");
  });

  it("caps chunks per document", () => {
    const result = selectContextAware(
      [
        chunk({ chunkId: "1", content: "a", score: 0.95, documentId: "d1", pageNumber: 1 }),
        chunk({ chunkId: "2", content: "b", score: 0.94, documentId: "d1", pageNumber: 2 }),
        chunk({ chunkId: "3", content: "c", score: 0.93, documentId: "d1", pageNumber: 3 }),
        chunk({ chunkId: "4", content: "d", score: 0.92, documentId: "d2", pageNumber: 1 }),
      ],
      { topK: 10, maxPerDocument: 2 },
    );
    expect(result.filter((c) => c.documentId === "d1")).toHaveLength(2);
    expect(result.some((c) => c.documentId === "d2")).toBe(true);
  });

  it("trims to topK after filters", () => {
    const result = postProcessChunks(
      [
        chunk({ chunkId: "1", content: "one unique", score: 0.9 }),
        chunk({ chunkId: "2", content: "two unique", score: 0.8 }),
        chunk({ chunkId: "3", content: "three unique", score: 0.7 }),
      ],
      { similarityThreshold: 0.2, topK: 2, maxPerDocument: 5 },
    );
    expect(result).toHaveLength(2);
  });
});

describe("version isolation and user binding", () => {
  it("never returns chunks from a non-current version when filtering is on", async () => {
    const currentVer = "ver-current";
    const result = await retrieve(
      {
        userId: "user-a",
        question: "policy",
        hybrid: false,
        currentVersionOnly: true,
        similarityThreshold: 0.2,
        topK: 5,
      },
      {
        embedQuestion: async () => [0.1],
        queryVectors: async (args) => {
          expect(args.currentVersionOnly).toBe(true);
          expect(args.userId).toBe("user-a");
          // Simulate DB already filtered — only current version rows
          return [
            hit({
              chunkId: "curr",
              content: "current version text",
              distance: 0.1,
              documentVersionId: currentVer,
            }),
          ];
        },
      },
    );
    expect(result.chunks.every((c) => c.documentVersionId === currentVer)).toBe(true);
  });
});

describe("hybrid RRF", () => {
  it("merges vector and keyword rankings without inflating weak vector-only hits", () => {
    const vector = [
      hit({ chunkId: "v1", content: "alpha", distance: 0.1 }),
      hit({ chunkId: "shared", content: "shared", distance: 0.2 }),
      hit({ chunkId: "weak", content: "weak", distance: 0.85 }),
    ];
    const keyword = [
      hit({ chunkId: "shared", content: "shared", distance: 0.3 }),
      hit({ chunkId: "k1", content: "beta", distance: 0.4 }),
    ];
    const merged = reciprocalRankFusion(vector, keyword);
    expect(merged[0]!.chunkId).toBe("shared");
    expect(merged.map((m) => m.chunkId)).toEqual(
      expect.arrayContaining(["shared", "v1", "k1", "weak"]),
    );
    const weakHit = merged.find((m) => m.chunkId === "weak")!;
    expect(weakHit.distance).toBeCloseTo(0.85);
  });
});

describe("retrieve end-to-end with fakes", () => {
  it("applies threshold and topK on retrieved hits", async () => {
    const result = await retrieve(
      {
        userId: "user-a",
        question: "policy",
        topK: 1,
        similarityThreshold: 0.5,
        hybrid: false,
        currentVersionOnly: true,
      },
      {
        embedQuestion: async () => [0.2, 0.3],
        queryVectors: async (args) => {
          expect(args.currentVersionOnly).toBe(true);
          expect(args.userId).toBe("user-a");
          return [
            hit({ chunkId: "good", content: "relevant", distance: 0.2 }),
            hit({ chunkId: "weak", content: "noise", distance: 0.9 }),
          ];
        },
      },
    );

    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.chunkId).toBe("good");
    expect(result.chunks[0]!.score).toBeGreaterThanOrEqual(0.5);
    expect(result.chunks[0]!.metadata).toEqual({ source: "a.pdf" });
  });

  it("toRetrievedChunk exposes source metadata fields", () => {
    const retrieved = toRetrievedChunk(
      hit({
        chunkId: "c1",
        content: "body",
        distance: 0.25,
        sectionTitle: "Intro",
        pageNumber: 4,
      }),
    );
    expect(retrieved.sectionTitle).toBe("Intro");
    expect(retrieved.pageNumber).toBe(4);
    expect(retrieved.score).toBeCloseTo(0.75);
  });
});
