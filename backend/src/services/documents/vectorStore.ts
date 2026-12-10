import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { ensureVectorIndexes } from "../rag/vectorIndex";

function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

export async function upsertChunkEmbedding(chunkId: string, embedding: number[]): Promise<void> {
  const vector = toVectorLiteral(embedding);
  await prisma.$executeRawUnsafe(
    `UPDATE document_chunks SET embedding = $1::vector WHERE id = $2::uuid`,
    vector,
    chunkId,
  );
}

export interface SimilarChunk {
  id: string;
  documentId: string;
  documentVersionId: string;
  chunkIndex: number;
  content: string;
  distance: number;
  documentTitle: string;
  pageNumber: number | null;
}

/**
 * @deprecated Prefer `retrieve` from `services/retrieval` for chat and RAG search.
 * Thin wrapper kept for any legacy callers; scopes by userId and current version.
 */
export async function searchSimilarChunks(options: {
  userId: string;
  embedding: number[];
  documentId?: string;
  limit?: number;
}): Promise<SimilarChunk[]> {
  const { userId, embedding, documentId, limit = 6 } = options;
  const { queryVectors } = await import("../retrieval/vectorQuery");
  const hits = await queryVectors({
    userId,
    embedding,
    documentIds: documentId ? [documentId] : undefined,
    limit,
    maxDistance: 1,
    currentVersionOnly: true,
  });
  return hits.map((hit) => ({
    id: hit.chunkId,
    documentId: hit.documentId,
    documentVersionId: hit.documentVersionId,
    chunkIndex: hit.chunkIndex,
    content: hit.content,
    distance: hit.distance,
    documentTitle: hit.documentTitle,
    pageNumber: hit.pageNumber,
  }));
}

/** @deprecated Prefer ensureVectorIndexes from rag/vectorIndex */
export async function ensureVectorSetup(): Promise<void> {
  await ensureVectorIndexes();
}

export { Prisma };
