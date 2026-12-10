import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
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

export async function searchSimilarChunks(options: {
  userId: string;
  embedding: number[];
  documentId?: string;
  limit?: number;
}): Promise<SimilarChunk[]> {
  const { userId, embedding, documentId, limit = 6 } = options;
  const vector = toVectorLiteral(embedding);
  const dimensions = env.EMBEDDING_DIMENSIONS;

  if (documentId) {
    return prisma.$queryRawUnsafe<SimilarChunk[]>(
      `
      SELECT
        c.id,
        c.document_id AS "documentId",
        c.document_version_id AS "documentVersionId",
        c.chunk_index AS "chunkIndex",
        c.content,
        c.page_number AS "pageNumber",
        (c.embedding <=> $1::vector) AS distance,
        d.title AS "documentTitle"
      FROM document_chunks c
      INNER JOIN documents d ON d.id = c.document_id
      INNER JOIN document_versions v ON v.id = c.document_version_id
      WHERE c.user_id = $2::uuid
        AND d.user_id = $2::uuid
        AND d.id = $3::uuid
        AND v.status = 'READY'
        AND c.embedding IS NOT NULL
        AND vector_dims(c.embedding) = $4
      ORDER BY c.embedding <=> $1::vector
      LIMIT $5
      `,
      vector,
      userId,
      documentId,
      dimensions,
      limit,
    );
  }

  return prisma.$queryRawUnsafe<SimilarChunk[]>(
    `
    SELECT
      c.id,
      c.document_id AS "documentId",
      c.document_version_id AS "documentVersionId",
      c.chunk_index AS "chunkIndex",
      c.content,
      c.page_number AS "pageNumber",
      (c.embedding <=> $1::vector) AS distance,
      d.title AS "documentTitle"
    FROM document_chunks c
    INNER JOIN documents d ON d.id = c.document_id
    INNER JOIN document_versions v ON v.id = c.document_version_id
    WHERE c.user_id = $2::uuid
      AND d.user_id = $2::uuid
      AND v.status = 'READY'
      AND c.embedding IS NOT NULL
      AND vector_dims(c.embedding) = $3
    ORDER BY c.embedding <=> $1::vector
    LIMIT $4
    `,
    vector,
    userId,
    dimensions,
    limit,
  );
}

/** @deprecated Prefer ensureVectorIndexes from rag/vectorIndex */
export async function ensureVectorSetup(): Promise<void> {
  await ensureVectorIndexes();
}

export { Prisma };
