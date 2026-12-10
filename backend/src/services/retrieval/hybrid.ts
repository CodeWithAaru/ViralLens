import { prisma } from "../../lib/prisma";
import type { QueryKeywordsFn, RetrievedChunk, VectorHit } from "./types";

function mapKeywordRows(
  rows: Array<{
    chunkId: string;
    documentId: string;
    documentVersionId: string;
    content: string;
    pageNumber: number | null;
    chunkIndex: number;
    documentTitle: string;
    sectionType: string | null;
    sectionTitle: string | null;
    extractionMethod: string | null;
    metadata: unknown;
    rank: number | string;
  }>,
): VectorHit[] {
  return rows.map((row) => {
    const rank = Number(row.rank) || 0;
    // Convert ts_rank to a pseudo-distance so lower is better (compatible with vector distance)
    const distance = Math.max(0, 1 - Math.min(1, rank));
    return {
      chunkId: row.chunkId,
      documentId: row.documentId,
      documentVersionId: row.documentVersionId,
      content: row.content,
      distance,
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
    };
  });
}

/**
 * Keyword / full-text candidates for hybrid retrieval.
 * Always scoped to authenticated userId.
 */
export const queryKeywords: QueryKeywordsFn = async ({
  userId,
  question,
  documentIds,
  limit,
  currentVersionOnly,
}) => {
  if (!userId) {
    throw new Error("userId is required for keyword retrieval");
  }

  const q = question.trim();
  if (!q) return [];

  const ids = documentIds?.filter(Boolean) ?? [];
  const currentClause = currentVersionOnly
    ? `AND c.document_version_id = d.current_version_id`
    : "";

  const params: unknown[] = [userId, q, limit];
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
      d.title AS "documentTitle",
      ts_rank(
        to_tsvector('english', c.content),
        plainto_tsquery('english', $2)
      ) AS rank
    FROM document_chunks c
    INNER JOIN documents d ON d.id = c.document_id
    INNER JOIN document_versions v ON v.id = c.document_version_id
    WHERE c.user_id = $1::uuid
      AND d.user_id = $1::uuid
      AND v.status = 'READY'
      ${currentClause}
      AND to_tsvector('english', c.content) @@ plainto_tsquery('english', $2)
  `;

  if (ids.length > 0) {
    params.push(ids);
    sql += ` AND d.id = ANY($${params.length}::uuid[]) `;
  }

  sql += `
    ORDER BY rank DESC
    LIMIT $3
  `;

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        chunkId: string;
        documentId: string;
        documentVersionId: string;
        content: string;
        pageNumber: number | null;
        chunkIndex: number;
        documentTitle: string;
        sectionType: string | null;
        sectionTitle: string | null;
        extractionMethod: string | null;
        metadata: unknown;
        rank: number | string;
      }>
    >(sql, ...params);
    return mapKeywordRows(rows);
  } catch {
    // Fallback if FTS index/config unavailable: simple ILIKE on significant tokens
    const tokens = q
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter((t) => t.length >= 3)
      .slice(0, 5);
    if (tokens.length === 0) return [];

    const likeParams: unknown[] = [userId, limit];
    const likeClauses = tokens.map((token) => {
      likeParams.push(`%${token}%`);
      return `c.content ILIKE $${likeParams.length}`;
    });

    let likeSql = `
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
        d.title AS "documentTitle",
        0.5::float AS rank
      FROM document_chunks c
      INNER JOIN documents d ON d.id = c.document_id
      INNER JOIN document_versions v ON v.id = c.document_version_id
      WHERE c.user_id = $1::uuid
        AND d.user_id = $1::uuid
        AND v.status = 'READY'
        ${currentClause}
        AND (${likeClauses.join(" OR ")})
    `;

    if (ids.length > 0) {
      likeParams.push(ids);
      likeSql += ` AND d.id = ANY($${likeParams.length}::uuid[]) `;
    }

    likeSql += ` LIMIT $2 `;

    const rows = await prisma.$queryRawUnsafe<
      Array<{
        chunkId: string;
        documentId: string;
        documentVersionId: string;
        content: string;
        pageNumber: number | null;
        chunkIndex: number;
        documentTitle: string;
        sectionType: string | null;
        sectionTitle: string | null;
        extractionMethod: string | null;
        metadata: unknown;
        rank: number | string;
      }>
    >(likeSql, ...likeParams);
    return mapKeywordRows(rows);
  }
};

/** Reciprocal Rank Fusion merge of vector + keyword ranked lists. */
export function reciprocalRankFusion(
  vectorHits: VectorHit[],
  keywordHits: VectorHit[],
  k = 60,
): VectorHit[] {
  const scores = new Map<string, { hit: VectorHit; score: number }>();

  vectorHits.forEach((hit, index) => {
    const rrf = 1 / (k + index + 1);
    const existing = scores.get(hit.chunkId);
    if (existing) {
      existing.score += rrf;
    } else {
      scores.set(hit.chunkId, { hit, score: rrf });
    }
  });

  keywordHits.forEach((hit, index) => {
    const rrf = 1 / (k + index + 1);
    const existing = scores.get(hit.chunkId);
    if (existing) {
      existing.score += rrf;
      // Prefer richer vector hit distance when available
    } else {
      scores.set(hit.chunkId, { hit, score: rrf });
    }
  });

  return Array.from(scores.values())
    .sort((a, b) => b.score - a.score)
    .map(({ hit, score }) => ({
      ...hit,
      // Encode fused rank as a distance-like value for downstream scoring
      distance: Math.max(0, 1 - Math.min(1, score * k)),
    }));
}

export function toRetrievedChunk(hit: VectorHit): RetrievedChunk {
  const distance = Number(hit.distance);
  return {
    chunkId: hit.chunkId,
    documentId: hit.documentId,
    documentVersionId: hit.documentVersionId,
    content: hit.content,
    distance,
    score: Math.max(0, Math.min(1, 1 - distance)),
    pageNumber: hit.pageNumber,
    chunkIndex: hit.chunkIndex,
    documentTitle: hit.documentTitle,
    sectionType: hit.sectionType,
    sectionTitle: hit.sectionTitle,
    extractionMethod: hit.extractionMethod,
    metadata: hit.metadata,
  };
}
