import { env } from "../../config/env";
import { estimateTokens, normalizeText } from "../documents/processing/normalize";
import type { ExtractedSection } from "../documents/processing/types";
import type { PlannedChunk, SemanticChunkerOptions } from "./types";

function snapToWordStart(content: string, candidate: number, limit: number): number {
  if (candidate <= 0 || candidate >= limit) return candidate;
  // If already at a word boundary, keep it
  if (/\s/.test(content[candidate - 1] ?? "") || /\s/.test(content[candidate] ?? "")) {
    while (candidate < limit && /\s/.test(content[candidate] ?? "")) candidate += 1;
    return candidate;
  }
  const nextSpace = content.indexOf(" ", candidate);
  if (nextSpace !== -1 && nextSpace + 1 < limit) {
    return nextSpace + 1;
  }
  return candidate;
}

function splitOversized(content: string, chunkSize: number, overlap: number): string[] {
  if (content.length <= chunkSize) return [content];

  const parts: string[] = [];
  let start = 0;
  while (start < content.length) {
    let end = Math.min(start + chunkSize, content.length);
    if (end < content.length) {
      const window = content.slice(start, end);
      const structuralBreak = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
      );
      if (structuralBreak > chunkSize * 0.4) {
        end = start + structuralBreak + (window[structuralBreak] === "." ? 2 : 1);
      } else {
        const wordBreak = window.lastIndexOf(" ");
        if (wordBreak > chunkSize * 0.4) {
          end = start + wordBreak + 1;
        }
      }
    }
    const slice = content.slice(start, end).trim();
    if (slice) parts.push(slice);
    if (end >= content.length) break;
    const rawNext = Math.max(end - overlap, start + 1);
    start = overlap > 0 ? snapToWordStart(content, rawNext, end) : rawNext;
  }
  return parts;
}

/**
 * Split tables only on row boundaries (never mid-row).
 * Groups consecutive rows until approaching chunkSize and repeats the header
 * row on subsequent chunks when it fits comfortably.
 */
export function splitTableByRows(content: string, chunkSize: number): string[] {
  const rows = content.split("\n").map((r) => r.trimEnd()).filter((r) => r.length > 0);
  if (rows.length === 0) return [];

  const headerRow = rows.length > 1 && rows[0]!.length < chunkSize * 0.5 ? rows[0]! : null;
  const groups: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const row of rows) {
    const rowLen = row.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && currentLen + rowLen > chunkSize) {
      groups.push(current.join("\n"));
      if (headerRow && row !== headerRow && headerRow.length + 1 + row.length <= chunkSize) {
        current = [headerRow, row];
        currentLen = headerRow.length + 1 + row.length;
      } else {
        current = [row];
        currentLen = row.length;
      }
    } else {
      current.push(row);
      currentLen += rowLen;
    }
  }
  if (current.length) groups.push(current.join("\n"));
  return groups;
}

function mergeCompatibleSections(
  sections: ExtractedSection[],
  chunkSize: number,
): ExtractedSection[] {
  const merged: ExtractedSection[] = [];
  const mergeLimit = Math.floor(chunkSize * 0.75);

  for (const section of sections) {
    const isTable = section.sectionType === "table";
    const normalized = normalizeText(section.content, { isTable });
    if (!normalized) continue;

    const prev = merged[merged.length - 1];
    const canMerge =
      prev &&
      prev.sectionType !== "table" &&
      !isTable &&
      prev.sectionType !== "heading" &&
      section.sectionType !== "heading" &&
      prev.documentId === section.documentId &&
      prev.documentVersionId === section.documentVersionId &&
      prev.pageNumber === section.pageNumber &&
      prev.extractionMethod === section.extractionMethod &&
      (prev.sectionTitle ?? null) === (section.sectionTitle ?? null) &&
      prev.content.length + 2 + normalized.length <= mergeLimit;

    if (canMerge) {
      prev.content = `${prev.content}\n\n${normalized}`;
    } else {
      merged.push({ ...section, content: normalized });
    }
  }

  return merged;
}

/**
 * Structure-aware semantic chunker: prefers section boundaries, merges tiny
 * adjacent prose blocks on the same page, preserves page/source metadata,
 * and never splits table rows mid-line.
 */
export function planChunks(
  sections: ExtractedSection[],
  options: SemanticChunkerOptions = {},
): PlannedChunk[] {
  const chunkSize = options.chunkSize ?? env.CHUNK_SIZE;
  const overlap = options.chunkOverlap ?? env.CHUNK_OVERLAP;
  const normalizedSections = mergeCompatibleSections(sections, chunkSize);
  const prepared: PlannedChunk[] = [];
  let index = 0;

  for (const section of normalizedSections) {
    const isTable = section.sectionType === "table";
    const content = section.content;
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
