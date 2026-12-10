import { env } from "../../config/env";

export interface TextChunk {
  index: number;
  content: string;
  tokenCount: number;
}

/** Approximate token count (words * 1.3) — good enough for chunk sizing. */
function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.3));
}

/**
 * Split text into overlapping character windows, preferring paragraph/sentence boundaries.
 */
export function chunkText(
  text: string,
  chunkSize = env.CHUNK_SIZE,
  overlap = env.CHUNK_OVERLAP,
): TextChunk[] {
  const cleaned = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return [];

  if (cleaned.length <= chunkSize) {
    return [{ index: 0, content: cleaned, tokenCount: estimateTokens(cleaned) }];
  }

  const chunks: TextChunk[] = [];
  let start = 0;
  let index = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    if (end < cleaned.length) {
      const window = cleaned.slice(start, end);
      const paragraphBreak = window.lastIndexOf("\n\n");
      const sentenceBreak = Math.max(
        window.lastIndexOf(". "),
        window.lastIndexOf("? "),
        window.lastIndexOf("! "),
      );
      const breakAt =
        paragraphBreak > chunkSize * 0.4
          ? paragraphBreak + 2
          : sentenceBreak > chunkSize * 0.4
            ? sentenceBreak + 2
            : -1;

      if (breakAt > 0) {
        end = start + breakAt;
      }
    }

    const content = cleaned.slice(start, end).trim();
    if (content) {
      chunks.push({ index, content, tokenCount: estimateTokens(content) });
      index += 1;
    }

    if (end >= cleaned.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}
