import { normalizeText } from "./normalize";
import { getOcrProvider, isOcrEnabled } from "./ocr";
import { detectTableBlocks } from "./tableUtils";
import type { ExtractedSection, ExtractionResult } from "./types";
import { ExtractionError } from "./types";

type PdfTextItem = {
  str: string;
  transform: number[];
};

function itemsToLines(items: PdfTextItem[]): string[] {
  const sorted = [...items].sort((a, b) => {
    const yDiff = b.transform[5]! - a.transform[5]!;
    if (Math.abs(yDiff) > 2) return yDiff;
    return a.transform[4]! - b.transform[4]!;
  });

  const lines: string[] = [];
  let currentY: number | null = null;
  let currentLine: string[] = [];

  for (const item of sorted) {
    const text = item.str || "";
    if (!text) continue;
    const y = item.transform[5]!;
    if (currentY === null || Math.abs(currentY - y) <= 2) {
      currentLine.push(text);
      currentY = y;
    } else {
      lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
      currentLine = [text];
      currentY = y;
    }
  }
  if (currentLine.length) {
    lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
  }
  return lines.filter(Boolean);
}

function pageLinesToSections(options: {
  lines: string[];
  pageNumber: number;
  documentId: string;
  documentVersionId: string;
  filename: string;
  extractionMethod: "PDF_TEXT" | "OCR";
}): ExtractedSection[] {
  const { lines, pageNumber, documentId, documentVersionId, filename, extractionMethod } = options;
  const tableBlocks = detectTableBlocks(lines);
  const tableLineIndexes = new Set<number>();
  for (const block of tableBlocks) {
    for (let i = block.start; i <= block.end; i++) tableLineIndexes.add(i);
  }

  const sections: ExtractedSection[] = [];

  for (const block of tableBlocks) {
    sections.push({
      documentId,
      documentVersionId,
      pageNumber,
      content: block.text,
      sectionType: "table",
      extractionMethod: "TABLE",
      metadata: {
        source: filename,
        parentMethod: extractionMethod,
        pageNumber,
      },
    });
  }

  let buffer: string[] = [];
  const flush = () => {
    const content = normalizeText(buffer.join("\n"));
    buffer = [];
    if (!content) return;
    sections.push({
      documentId,
      documentVersionId,
      pageNumber,
      content,
      sectionType: "paragraph",
      extractionMethod,
      metadata: { source: filename, pageNumber },
    });
  };

  for (let i = 0; i < lines.length; i++) {
    if (tableLineIndexes.has(i)) {
      flush();
      continue;
    }
    const line = lines[i]!;
    if (!line.trim()) {
      flush();
      continue;
    }
    buffer.push(line);
  }
  flush();

  return sections;
}

async function loadPdfJs() {
  // pdfjs-dist v4 ships ESM-only builds; dynamic import works under tsx/Node CJS.
  return import("pdfjs-dist/legacy/build/pdf.mjs");
}

export async function extractPdf(options: {
  buffer: Buffer;
  documentId: string;
  documentVersionId: string;
  filename: string;
}): Promise<ExtractionResult> {
  const pdfjs = await loadPdfJs();

  let pdf: {
    numPages: number;
    getPage: (n: number) => Promise<{
      getTextContent: () => Promise<{ items: Array<Record<string, unknown>> }>;
    }>;
  };

  try {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(options.buffer),
      useSystemFonts: true,
      isEvalSupported: false,
      useWorkerFetch: false,
      isOffscreenCanvasSupported: false,
    });
    pdf = await loadingTask.promise;
  } catch (err) {
    throw new ExtractionError(
      `PDF appears corrupted or unreadable: ${err instanceof Error ? err.message : "parse error"}`,
      "CORRUPT_DOCUMENT",
    );
  }

  if (!pdf.numPages || pdf.numPages < 1) {
    throw new ExtractionError("PDF has no pages", "CORRUPT_DOCUMENT");
  }

  const sections: ExtractedSection[] = [];
  const warnings: string[] = [];
  let digitalChars = 0;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const textItems = textContent.items.filter(
      (item): item is PdfTextItem =>
        typeof item === "object" &&
        item !== null &&
        "str" in item &&
        "transform" in item &&
        Array.isArray((item as PdfTextItem).transform),
    );
    const lines = itemsToLines(textItems);
    const pageText = lines.join("\n");
    digitalChars += pageText.replace(/\s+/g, "").length;

    if (pageText.trim()) {
      sections.push(
        ...pageLinesToSections({
          lines,
          pageNumber,
          documentId: options.documentId,
          documentVersionId: options.documentVersionId,
          filename: options.filename,
          extractionMethod: "PDF_TEXT",
        }),
      );
    }
  }

  if (digitalChars < 40) {
    if (!isOcrEnabled()) {
      throw new ExtractionError(
        "This PDF appears to be scanned or image-only and contains no extractable digital text. OCR is disabled. Set OCR_ENABLED=true to enable the optional OCR extension.",
        "OCR_REQUIRED",
        true,
      );
    }

    const ocr = getOcrProvider();
    const ocrPages = await ocr.extractPages(
      Array.from({ length: pdf.numPages }, (_, i) => ({ pageNumber: i + 1 })),
    );

    for (const page of ocrPages) {
      const lines = page.text.split("\n");
      sections.push(
        ...pageLinesToSections({
          lines,
          pageNumber: page.pageNumber,
          documentId: options.documentId,
          documentVersionId: options.documentVersionId,
          filename: options.filename,
          extractionMethod: "OCR",
        }),
      );
    }

    if (sections.length === 0) {
      throw new ExtractionError(
        "OCR did not recover usable text from this scanned PDF",
        "EMPTY_DOCUMENT",
        true,
      );
    }

    warnings.push(`Used OCR provider "${ocr.name}" for scanned PDF`);
  }

  const usable = sections.filter((s) => s.content.trim().length > 0);
  if (usable.length === 0) {
    throw new ExtractionError("PDF contained no extractable text", "EMPTY_DOCUMENT");
  }

  const incomplete =
    digitalChars > 0 &&
    digitalChars < pdf.numPages * 20 &&
    !warnings.some((w) => w.includes("OCR"));
  if (incomplete) {
    warnings.push(
      "PDF text density is unusually low; extraction may be incomplete. Reprocess with OCR if pages are scanned.",
    );
  }

  return {
    sections: usable,
    pageCount: pdf.numPages,
    warnings,
    incomplete,
  };
}
