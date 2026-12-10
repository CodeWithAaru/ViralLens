import { createHash } from "crypto";
import type { RetrievedChunk } from "./types";

function normalizeForHash(content: string): string {
  return content.toLowerCase().replace(/\s+/g, " ").trim();
}

function contentHash(content: string): string {
  return createHash("sha256").update(normalizeForHash(content)).digest("hex");
}

function jaccardSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeForHash(a).split(" ").filter(Boolean));
  const tb = new Set(normalizeForHash(b).split(" ").filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) {
    if (tb.has(t)) inter += 1;
  }
  return inter / (ta.size + tb.size - inter);
}

/** Drop chunks below similarity threshold (score = 1 - distance). */
export function applySimilarityThreshold(
  chunks: RetrievedChunk[],
  threshold: number,
): RetrievedChunk[] {
  return chunks.filter((c) => c.score >= threshold);
}

/** Remove exact and near-duplicate chunks, keeping the highest score. */
export function dedupeChunks(
  chunks: RetrievedChunk[],
  nearDuplicateThreshold = 0.92,
): RetrievedChunk[] {
  const sorted = [...chunks].sort((a, b) => b.score - a.score);
  const kept: RetrievedChunk[] = [];
  const seenHashes = new Set<string>();

  for (const chunk of sorted) {
    const hash = contentHash(chunk.content);
    if (seenHashes.has(hash)) continue;

    const nearDup = kept.some(
      (k) => jaccardSimilarity(k.content, chunk.content) >= nearDuplicateThreshold,
    );
    if (nearDup) continue;

    seenHashes.add(hash);
    kept.push(chunk);
  }

  return kept;
}

/**
 * Context-aware selection: cap chunks per document, prefer page diversity,
 * keep higher scores, then trim to topK.
 */
export function selectContextAware(
  chunks: RetrievedChunk[],
  options: { topK: number; maxPerDocument: number },
): RetrievedChunk[] {
  const { topK, maxPerDocument } = options;
  const sorted = [...chunks].sort((a, b) => b.score - a.score);
  const perDoc = new Map<string, number>();
  const pagesPerDoc = new Map<string, Set<number>>();
  const selected: RetrievedChunk[] = [];

  for (const chunk of sorted) {
    if (selected.length >= topK) break;

    const count = perDoc.get(chunk.documentId) ?? 0;
    if (count >= maxPerDocument) continue;

    const pageSet = pagesPerDoc.get(chunk.documentId) ?? new Set<number>();
    if (
      chunk.pageNumber != null &&
      pageSet.has(chunk.pageNumber) &&
      count > 0 &&
      // Allow same page if we still have room and score is strong
      chunk.score < 0.85
    ) {
      // Prefer a different page when available later in the list — skip weak same-page dupes
      const hasAlternative = sorted.some(
        (c) =>
          c.documentId === chunk.documentId &&
          c.pageNumber != null &&
          c.pageNumber !== chunk.pageNumber &&
          !pageSet.has(c.pageNumber) &&
          c.score >= chunk.score - 0.05,
      );
      if (hasAlternative) continue;
    }

    selected.push(chunk);
    perDoc.set(chunk.documentId, count + 1);
    if (chunk.pageNumber != null) {
      pageSet.add(chunk.pageNumber);
      pagesPerDoc.set(chunk.documentId, pageSet);
    }
  }

  return selected;
}

export function postProcessChunks(
  chunks: RetrievedChunk[],
  options: {
    similarityThreshold: number;
    topK: number;
    maxPerDocument: number;
    dedupe?: boolean;
  },
): RetrievedChunk[] {
  let next = applySimilarityThreshold(chunks, options.similarityThreshold);
  if (options.dedupe !== false) {
    next = dedupeChunks(next);
  }
  return selectContextAware(next, {
    topK: options.topK,
    maxPerDocument: options.maxPerDocument,
  });
}
