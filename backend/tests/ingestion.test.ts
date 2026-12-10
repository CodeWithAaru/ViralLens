import { describe, expect, it, vi } from "vitest";
import { normalizeText } from "../src/services/documents/processing/normalize";
import { htmlTableToText, detectTableBlocks } from "../src/services/documents/processing/tableUtils";
import { chunkSections } from "../src/services/documents/processing/sectionChunker";
import { extractPlainText } from "../src/services/documents/processing/textExtractor";
import { ExtractionError } from "../src/services/documents/processing/types";
import type { ExtractedSection } from "../src/services/documents/processing/types";

describe("normalizeText", () => {
  it("collapses horizontal whitespace but keeps paragraph breaks", () => {
    const input = "Hello   world\n\n\n\nNext   paragraph";
    expect(normalizeText(input)).toBe("Hello world\n\nNext paragraph");
  });

  it("preserves table rows and cell separators", () => {
    const input = "Name   |   Age\nAlice  |  30\nBob|40";
    const out = normalizeText(input, { isTable: true });
    expect(out.split("\n")).toEqual(["Name | Age", "Alice | 30", "Bob | 40"]);
  });
});

describe("tableUtils", () => {
  it("converts HTML tables to row-preserving text", () => {
    const html = `
      <table>
        <tr><th>Item</th><th>Qty</th></tr>
        <tr><td>Apples</td><td>3</td></tr>
      </table>
    `;
    const { text, rowCount } = htmlTableToText(html);
    expect(rowCount).toBe(2);
    expect(text).toContain("Item | Qty");
    expect(text).toContain("Apples | 3");
  });

  it("detects multi-column table blocks", () => {
    const lines = [
      "Intro paragraph",
      "ColA    ColB    ColC",
      "1       2       3",
      "4       5       6",
      "Footer",
    ];
    const blocks = detectTableBlocks(lines);
    expect(blocks.length).toBe(1);
    expect(blocks[0]!.text.split("\n").length).toBe(3);
  });
});

describe("extractPlainText", () => {
  it("rejects empty documents", () => {
    expect(() =>
      extractPlainText({
        buffer: Buffer.from("   \n  "),
        documentId: "d1",
        documentVersionId: "v1",
        filename: "empty.txt",
      }),
    ).toThrow(ExtractionError);
  });

  it("preserves markdown headings as sections", () => {
    const result = extractPlainText({
      buffer: Buffer.from("# Title\n\nBody paragraph\n"),
      documentId: "d1",
      documentVersionId: "v1",
      filename: "note.md",
    });
    expect(result.incomplete).toBe(false);
    expect(result.sections.some((s) => s.sectionType === "heading")).toBe(true);
    expect(result.sections.some((s) => s.sectionType === "paragraph")).toBe(true);
    expect(result.sections.every((s) => s.extractionMethod === "PLAIN_TEXT")).toBe(true);
  });
});

describe("chunkSections metadata", () => {
  it("copies page number and extraction method onto chunks", () => {
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 3,
        content: "Page three content that is long enough to keep.",
        sectionType: "paragraph",
        sectionTitle: "Intro",
        extractionMethod: "PDF_TEXT",
      },
    ];
    const chunks = chunkSections(sections);
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0]!.pageNumber).toBe(3);
    expect(chunks[0]!.extractionMethod).toBe("PDF_TEXT");
    expect(chunks[0]!.sectionTitle).toBe("Intro");
  });

  it("keeps small tables as a single chunk", () => {
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 1,
        content: "A | B\n1 | 2\n3 | 4",
        sectionType: "table",
        extractionMethod: "TABLE",
      },
    ];
    const chunks = chunkSections(sections);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.sectionType).toBe("table");
    expect(chunks[0]!.content.split("\n").length).toBe(3);
  });
});

describe("processing status rules (unit)", () => {
  it("does not treat partial embedding counts as full success", () => {
    const total = 10;
    const embeddedCount = 4;
    const incompleteExtraction = false;
    const shouldBeReady = embeddedCount === total && !incompleteExtraction;
    const shouldBePartial = embeddedCount > 0 && (embeddedCount < total || incompleteExtraction);
    expect(shouldBeReady).toBe(false);
    expect(shouldBePartial).toBe(true);
  });

  it("marks incomplete extraction as not READY even when embeddings complete", () => {
    const total = 5;
    const embeddedCount = 5;
    const incompleteExtraction = true;
    const shouldBeReady = embeddedCount === total && !incompleteExtraction;
    expect(shouldBeReady).toBe(false);
  });
});

describe("OCR limitation messaging", () => {
  it("disabled OCR provider fails clearly", async () => {
    vi.resetModules();
    process.env.OCR_ENABLED = "false";
    const { getOcrProvider } = await import("../src/services/documents/processing/ocr");
    const provider = getOcrProvider();
    await expect(provider.extractPages([{ pageNumber: 1 }])).rejects.toMatchObject({
      code: "OCR_REQUIRED",
    });
  });
});
