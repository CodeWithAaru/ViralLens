import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";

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

/** Ensure pgvector extension and embedding column dimension match config. */
export async function ensureVectorSetup(): Promise<void> {
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS vector`);

  const dims = env.EMBEDDING_DIMENSIONS;
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'document_chunks' AND column_name = 'embedding'
      ) THEN
        BEGIN
          ALTER TABLE document_chunks
            ALTER COLUMN embedding TYPE vector(${dims})
            USING CASE
              WHEN embedding IS NULL THEN NULL
              WHEN vector_dims(embedding) = ${dims} THEN embedding
              ELSE NULL
            END;
        EXCEPTION WHEN others THEN
          NULL;
        END;
      END IF;
    END $$;
  `);

  await prisma
    .$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS document_chunks_embedding_ivfflat_idx
    ON document_chunks
    USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100)
  `)
    .catch(() => {
      // IVFFlat may fail on empty tables; ignore until data exists
    });
}

export { Prisma };
