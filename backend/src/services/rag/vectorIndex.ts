import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";

/**
 * Ensure pgvector extension, embedding column dimensions, and HNSW index.
 */
export async function ensureVectorIndexes(): Promise<void> {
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

  // Prefer HNSW for cosine similarity; safe to create on empty tables
  try {
    await prisma.$executeRawUnsafe(`
      DROP INDEX IF EXISTS document_chunks_embedding_ivfflat_idx
    `);
  } catch {
    // ignore
  }

  try {
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx
      ON document_chunks
      USING hnsw (embedding vector_cosine_ops)
      WITH (m = 16, ef_construction = 64)
    `);
    logger.info("pgvector HNSW index ensured");
  } catch (err) {
    logger.warn({ err }, "Could not create HNSW index yet; will retry on next boot");
  }
}
