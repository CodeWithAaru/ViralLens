import { env } from "../../config/env";
import { estimateTokens, normalizeText } from "../documents/processing/normalize";
import type { ExtractedSection } from "../documents/processing/types";
import type { PlannedChunk, SemanticChunkerOptions } from "./types";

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
 * Split tables only on row boundaries (never mid-row).
 * Groups consecutive rows until approaching chunkSize.
 */
export function splitTableByRows(content: string, chunkSize: number): string[] {
  const rows = content.split("\n").map((r) => r.trimEnd()).filter((r) => r.length > 0);
  if (rows.length === 0) return [];

  const groups: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const row of rows) {
    const rowLen = row.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && currentLen + rowLen > chunkSize) {
      groups.push(current.join("\n"));
      current = [row];
      currentLen = row.length;
    } else {
      current.push(row);
      currentLen += rowLen;
    }
  }
  if (current.length) groups.push(current.join("\n"));
  return groups;
}

/**
 * Structure-aware semantic chunker: prefers section boundaries, preserves
 * page/source metadata, and never splits table rows mid-line.
 */
export function planChunks(
  sections: ExtractedSection[],
  options: SemanticChunkerOptions = {},
): PlannedChunk[] {
  const chunkSize = options.chunkSize ?? env.CHUNK_SIZE;
  const overlap = options.chunkOverlap ?? env.CHUNK_OVERLAP;
  const prepared: PlannedChunk[] = [];
  let index = 0;

  for (const section of sections) {
    const isTable = section.sectionType === "table";
    const content = normalizeText(section.content, { isTable });
    if (!content) continue;

    const pieces = isTable
      ? splitTableByRows(content, chunkSize)
      : splitOversized(content, chunkSize, overlap);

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
