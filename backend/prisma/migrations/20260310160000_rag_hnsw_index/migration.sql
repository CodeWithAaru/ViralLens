-- Ensure pgvector is available
CREATE EXTENSION IF NOT EXISTS vector;

-- Drop legacy IVFFlat index if present (HNSW is preferred)
DROP INDEX IF EXISTS document_chunks_embedding_ivfflat_idx;

-- HNSW index for cosine similarity search
-- Note: embedding column may be NULL for unembedded chunks; HNSW indexes non-null values.
CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx
ON document_chunks
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);
