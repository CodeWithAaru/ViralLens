import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import type { QueryVectorsFn, VectorHit } from "./types";

function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

function mapRows(
  rows: Array<{
    chunkId: string;
    documentId: string;
    documentVersionId: string;
    content: string;
    distance: number | string;
    pageNumber: number | null;
    chunkIndex: number;
    documentTitle: string;
    sectionType: string | null;
    sectionTitle: string | null;
    extractionMethod: string | null;
    metadata: unknown;
  }>,
): VectorHit[] {
  return rows.map((row) => ({
    chunkId: row.chunkId,
    documentId: row.documentId,
    documentVersionId: row.documentVersionId,
    content: row.content,
    distance: Number(row.distance),
    pageNumber: row.pageNumber,
    chunkIndex: row.chunkIndex,
    documentTitle: row.documentTitle,
    sectionType: row.sectionType,
    sectionTitle: row.sectionTitle,
    extractionMethod: row.extractionMethod,
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : null,
  }));
}

/**
 * User-scoped pgvector similarity search.
 * Always filters by authenticated userId — never trust client-supplied identity.
 */
export const queryVectors: QueryVectorsFn = async ({
  userId,
  embedding,
  documentIds,
  limit,
  maxDistance,
  currentVersionOnly,
  metadataFilter,
}) => {
  if (!userId) {
    throw new Error("userId is required for vector retrieval");
  }

  const vector = toVectorLiteral(embedding);
  const dimensions = env.EMBEDDING_DIMENSIONS;
  const ids = documentIds?.filter(Boolean) ?? [];

  const currentClause = currentVersionOnly
    ? `AND c.document_version_id = d.current_version_id`
    : "";

  // Parameter layout depends on optional filters; build carefully.
  const params: unknown[] = [vector, userId, dimensions, maxDistance, limit];
  let sql = `
    SELECT
      c.id AS "chunkId",
      c.document_id AS "documentId",
      c.document_version_id AS "documentVersionId",
      c.chunk_index AS "chunkIndex",
      c.content,
      c.page_number AS "pageNumber",
      c.section_type AS "sectionType",
      c.section_title AS "sectionTitle",
      c.extraction_method::text AS "extractionMethod",
      c.metadata,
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
      AND (c.embedding <=> $1::vector) <= $4
      ${currentClause}
  `;

  if (ids.length > 0) {
    params.push(ids);
    sql += `
      AND d.id = ANY($${params.length}::uuid[])
    `;
  }

  if (metadataFilter) {
    params.push(JSON.stringify(metadataFilter));
    sql += `
      AND c.metadata @> $${params.length}::jsonb
    `;
  }

  sql += `
    ORDER BY c.embedding <=> $1::vector
    LIMIT $5
  `;

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      chunkId: string;
      documentId: string;
      documentVersionId: string;
      content: string;
      distance: number | string;
      pageNumber: number | null;
      chunkIndex: number;
      documentTitle: string;
      sectionType: string | null;
      sectionTitle: string | null;
      extractionMethod: string | null;
      metadata: unknown;
    }>
  >(sql, ...params);

  return mapRows(rows);
};
