import { env } from "../../../config/env";
import { estimateTokens, normalizeText } from "./normalize";
import type { ExtractedSection, PreparedChunk } from "./types";

function splitOversized(content: string, chunkSize: number, overlap: number): string[] {
  if (content.length <= chunkSize) return [content];

  const parts: string[] = [];
  let start = 0;
  while (start < content.length) {
    let end = Math.min(start + chunkSize, content.length);
    if (end < content.length) {
      const window = content.slice(start, end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
      );
      if (breakAt > chunkSize * 0.4) {
        end = start + breakAt + (window[breakAt] === "." ? 2 : 1);
      }
    }
    const slice = content.slice(start, end).trim();
    if (slice) parts.push(slice);
    if (end >= content.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return parts;
}

/**
 * Convert extracted sections into indexed chunks while preserving page/section metadata.
 * Tables are kept intact when possible (only split if extremely large).
 */
export function chunkSections(sections: ExtractedSection[]): PreparedChunk[] {
  const chunkSize = env.CHUNK_SIZE;
  const overlap = env.CHUNK_OVERLAP;
  const prepared: PreparedChunk[] = [];
  let index = 0;

  for (const section of sections) {
    const isTable = section.sectionType === "table";
    const content = normalizeText(section.content, { isTable });
    if (!content) continue;

    const pieces =
      isTable && content.length <= chunkSize * 2
        ? [content]
        : splitOversized(content, chunkSize, isTable ? 0 : overlap);

    for (const piece of pieces) {
      prepared.push({
        chunkIndex: index,
        content: piece,
        tokenCount: estimateTokens(piece),
        pageNumber: section.pageNumber,
        extractionMethod: section.extractionMethod,
        sectionType: section.sectionType,
        sectionTitle: section.sectionTitle ?? null,
        metadata: {
          ...(section.metadata || {}),
          documentId: section.documentId,
          documentVersionId: section.documentVersionId,
          headingLevel: section.headingLevel ?? undefined,
        },
      });
      index += 1;
    }
  }

  return prepared;
}
