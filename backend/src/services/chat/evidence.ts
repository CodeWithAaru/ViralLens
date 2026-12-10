import { env } from "../../config/env";
import type { RetrievedChunk } from "../retrieval";
import {
  EVIDENCE_QUALITY_LABELS,
  type AnswerSource,
  type EvidenceQuality,
  qualityFromSimilarity,
} from "./answerTypes";

export function chunksToSources(chunks: RetrievedChunk[]): AnswerSource[] {
  const weakFloor = env.RETRIEVAL_SIMILARITY_THRESHOLD;
  return chunks.map((chunk) => {
    const evidenceQuality = qualityFromSimilarity(chunk.score, weakFloor);
    return {
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      documentVersionId: chunk.documentVersionId,
      pageNumber: chunk.pageNumber ?? null,
      supportingText: chunk.content.slice(0, 600),
      sectionTitle: chunk.sectionTitle,
      chunkId: chunk.chunkId,
      chunkIndex: chunk.chunkIndex,
      evidenceQuality,
      evidenceQualityLabel: EVIDENCE_QUALITY_LABELS[evidenceQuality],
      retrievalScore: chunk.score,
    };
  });
}

export function publicSources(sources: AnswerSource[]) {
  return sources.map((s) => ({
    documentId: s.documentId,
    documentTitle: s.documentTitle,
    pageNumber: s.pageNumber,
    supportingText: s.supportingText,
    sectionTitle: s.sectionTitle,
    chunkId: s.chunkId,
    evidenceQuality: s.evidenceQuality,
    evidenceQualityLabel: s.evidenceQualityLabel,
  }));
}

export function selectSourcesByExcerptIds(
  all: AnswerSource[],
  excerptIds: number[],
): AnswerSource[] {
  if (!excerptIds.length) return all;
  const selected: AnswerSource[] = [];
  const seen = new Set<string>();
  for (const id of excerptIds) {
    const src = all[id - 1];
    if (src && !seen.has(src.chunkId)) {
      seen.add(src.chunkId);
      selected.push(src);
    }
  }
  return selected.length > 0 ? selected : all;
}

export function worstSourceQuality(sources: AnswerSource[]): EvidenceQuality {
  if (sources.length === 0) return "INSUFFICIENT";
  const order: EvidenceQuality[] = ["INSUFFICIENT", "WEAK", "MODERATE", "STRONG"];
  return sources.reduce((worst, s) => {
    return order.indexOf(s.evidenceQuality) < order.indexOf(worst)
      ? s.evidenceQuality
      : worst;
  }, "STRONG" as EvidenceQuality);
}
