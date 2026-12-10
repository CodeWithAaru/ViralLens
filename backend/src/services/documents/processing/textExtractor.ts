import { normalizeText } from "./normalize";
import type { ExtractedSection, ExtractionResult } from "./types";
import { ExtractionError } from "./types";

export function extractPlainText(options: {
  buffer: Buffer;
  documentId: string;
  documentVersionId: string;
  filename: string;
}): ExtractionResult {
  const raw = options.buffer.toString("utf8");
  if (!raw.trim()) {
    throw new ExtractionError("Text file is empty", "EMPTY_DOCUMENT");
  }

  const sections: ExtractedSection[] = [];
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let paragraph: string[] = [];
  let currentHeading: string | null = null;

  const flushParagraph = () => {
    const content = normalizeText(paragraph.join("\n"));
    paragraph = [];
    if (!content) return;
    sections.push({
      documentId: options.documentId,
      documentVersionId: options.documentVersionId,
      pageNumber: null,
      content,
      sectionType: "paragraph",
      sectionTitle: currentHeading,
      extractionMethod: "PLAIN_TEXT",
      metadata: { source: options.filename },
    });
  };

  for (const line of lines) {
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (headingMatch) {
      flushParagraph();
      const level = headingMatch[1]!.length;
      const title = headingMatch[2]!.trim();
      currentHeading = title;
      sections.push({
        documentId: options.documentId,
        documentVersionId: options.documentVersionId,
        pageNumber: null,
        content: title,
        sectionType: "heading",
        sectionTitle: title,
        headingLevel: level,
        extractionMethod: "PLAIN_TEXT",
        metadata: { source: options.filename, headingLevel: level },
      });
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();

  if (sections.length === 0) {
    throw new ExtractionError("No extractable text found in file", "EMPTY_DOCUMENT");
  }

  return {
    sections,
    pageCount: null,
    warnings: [],
    incomplete: false,
  };
}
