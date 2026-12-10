import mammoth from "mammoth";
import { normalizeText } from "./normalize";
import { htmlTableToText, stripHtml } from "./tableUtils";
import type { ExtractedSection, ExtractionResult, SectionType } from "./types";
import { ExtractionError } from "./types";

export async function extractDocx(options: {
  buffer: Buffer;
  documentId: string;
  documentVersionId: string;
  filename: string;
}): Promise<ExtractionResult> {
  let html: string;
  try {
    const result = await mammoth.convertToHtml({ buffer: options.buffer });
    html = result.value || "";
    if (!html.trim()) {
      throw new ExtractionError("DOCX contained no extractable text", "EMPTY_DOCUMENT");
    }
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError(
      `DOCX appears corrupted or unreadable: ${err instanceof Error ? err.message : "parse error"}`,
      "CORRUPT_DOCUMENT",
    );
  }

  const sections: ExtractedSection[] = [];
  const warnings: string[] = [];
  let currentHeading: string | null = null;

  // Process tables first and replace with placeholders so block parsing stays simple
  const tablePlaceholders: string[] = [];
  html = html.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const { text, rowCount } = htmlTableToText(tableHtml);
    if (!text) return "";
    const key = `__TABLE_${tablePlaceholders.length}__`;
    tablePlaceholders.push(text);
    sections.push({
      documentId: options.documentId,
      documentVersionId: options.documentVersionId,
      pageNumber: null,
      content: text,
      sectionType: "table",
      sectionTitle: currentHeading,
      extractionMethod: "TABLE",
      metadata: {
        source: options.filename,
        tableRowCount: rowCount,
        parentMethod: "DOCX",
      },
    });
    return `<p>${key}</p>`;
  });

  const blockRegex =
    /<(h[1-6]|p|ul|ol)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let matched = false;

  while ((match = blockRegex.exec(html)) !== null) {
    matched = true;
    const tag = match[1]!.toLowerCase();
    const inner = match[2] || "";

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const title = normalizeText(stripHtml(inner));
      if (!title) continue;
      currentHeading = title;
      sections.push({
        documentId: options.documentId,
        documentVersionId: options.documentVersionId,
        pageNumber: null,
        content: title,
        sectionType: "heading",
        sectionTitle: title,
        headingLevel: level,
        extractionMethod: "DOCX",
        metadata: { source: options.filename, headingLevel: level },
      });
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      const items = Array.from(inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)).map((m) =>
        normalizeText(stripHtml(m[1] || "")),
      );
      const content = items.filter(Boolean).map((item) => `• ${item}`).join("\n");
      if (!content) continue;
      sections.push({
        documentId: options.documentId,
        documentVersionId: options.documentVersionId,
        pageNumber: null,
        content,
        sectionType: "list" satisfies SectionType,
        sectionTitle: currentHeading,
        extractionMethod: "DOCX",
        metadata: { source: options.filename, listItemCount: items.length },
      });
      continue;
    }

    const text = normalizeText(stripHtml(inner));
    if (!text || /^__TABLE_\d+__$/.test(text)) continue;

    sections.push({
      documentId: options.documentId,
      documentVersionId: options.documentVersionId,
      pageNumber: null,
      content: text,
      sectionType: "paragraph",
      sectionTitle: currentHeading,
      extractionMethod: "DOCX",
      metadata: { source: options.filename },
    });
  }

  if (!matched && sections.length === 0) {
    const fallback = normalizeText(stripHtml(html));
    if (!fallback) {
      throw new ExtractionError("DOCX contained no extractable text", "EMPTY_DOCUMENT");
    }
    warnings.push("Fell back to unstructured DOCX text extraction");
    sections.push({
      documentId: options.documentId,
      documentVersionId: options.documentVersionId,
      pageNumber: null,
      content: fallback,
      sectionType: "paragraph",
      extractionMethod: "DOCX",
      metadata: { source: options.filename },
    });
  }

  // Drop empty; tables already added
  const usable = sections.filter((s) => s.content.trim().length > 0);
  if (usable.length === 0) {
    throw new ExtractionError("DOCX contained no extractable text", "EMPTY_DOCUMENT");
  }

  return {
    sections: usable,
    pageCount: null,
    warnings,
    incomplete: false,
  };
}
