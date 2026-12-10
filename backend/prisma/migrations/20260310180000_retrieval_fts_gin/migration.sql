-- Full-text search support for hybrid retrieval
CREATE INDEX IF NOT EXISTS document_chunks_content_fts_idx
ON document_chunks
USING GIN (to_tsvector('english', content));
