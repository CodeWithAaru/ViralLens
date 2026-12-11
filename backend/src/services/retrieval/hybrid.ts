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

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "do", "for", "from",
  "how", "i", "in", "is", "it", "of", "on", "or", "that", "the", "this",
  "to", "was", "what", "when", "where", "which", "who", "why", "will", "with",
]);

function extractSearchTokens(question: string): string[] {
  const raw = question
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(raw)).slice(0, 12);
}

/**
 * Keyword / full-text candidates for hybrid retrieval.
 * Uses OR-joined query terms against weighted title + sectionTitle + content
 * so natural-language questions match even when not every word appears verbatim.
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

  const tokens = extractSearchTokens(q);
  const orQuery = tokens.join(" | ");
  const ids = documentIds?.filter(Boolean) ?? [];
  const currentClause = currentVersionOnly
    ? `AND c.document_version_id = d.current_version_id`
    : "";

  const params: unknown[] = [userId, q, limit];
  let tsQueryExpr = `plainto_tsquery('english', $2)`;
  if (orQuery) {
    params.push(orQuery);
    tsQueryExpr = `to_tsquery('english', $${params.length})`;
  }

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
      (
        ts_rank_cd(
          setweight(to_tsvector('english', coalesce(d.title, '') || ' ' || coalesce(c.section_title, '')), 'A') ||
          setweight(to_tsvector('english', c.content), 'B'),
          ${tsQueryExpr}
        ) +
        ts_rank(to_tsvector('english', c.content), plainto_tsquery('english', $2)) * 0.5
      ) AS rank
    FROM document_chunks c
    INNER JOIN documents d ON d.id = c.document_id
    INNER JOIN document_versions v ON v.id = c.document_version_id
    WHERE c.user_id = $1::uuid
      AND d.user_id = $1::uuid
      AND v.status = 'READY'
      ${currentClause}
      AND (
        setweight(to_tsvector('english', coalesce(d.title, '') || ' ' || coalesce(c.section_title, '')), 'A') ||
        setweight(to_tsvector('english', c.content), 'B')
      ) @@ ${tsQueryExpr}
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
  const scores = new Map<
    string,
    { hit: VectorHit; rrfScore: number; inVector: boolean; inKeyword: boolean }
  >();

  vectorHits.forEach((hit, index) => {
    const rrf = 1 / (k + index + 1);
    const existing = scores.get(hit.chunkId);
    if (existing) {
      existing.rrfScore += rrf;
      existing.inVector = true;
    } else {
      scores.set(hit.chunkId, { hit, rrfScore: rrf, inVector: true, inKeyword: false });
    }
  });

  keywordHits.forEach((hit, index) => {
    const rrf = 1 / (k + index + 1);
    const existing = scores.get(hit.chunkId);
    if (existing) {
      existing.rrfScore += rrf;
      existing.inKeyword = true;
    } else {
      scores.set(hit.chunkId, { hit, rrfScore: rrf, inVector: false, inKeyword: true });
    }
  });

  const maxRrf = 2 / (k + 1);

  return Array.from(scores.values())
    .sort((a, b) => b.rrfScore - a.rrfScore)
    .map(({ hit, rrfScore, inVector, inKeyword }) => {
      const normalizedRrf = Math.min(1, rrfScore / maxRrf);
      // Preserve real vector distance for vector-only hits so similarityThreshold
      // still filters weak matches; boost distance when both vector & keyword agree.
      const distance =
        inVector && !inKeyword
          ? hit.distance
          : inVector && inKeyword
            ? Math.min(hit.distance, Math.max(0, 1 - normalizedRrf))
            : Math.max(0, 1 - normalizedRrf);
      return {
        ...hit,
        distance,
      };
    });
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
