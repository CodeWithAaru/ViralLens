import { beforeEach, describe, expect, it, vi } from "vitest";
import { detectDocumentKind } from "../../src/services/documents/processing/detect";
import { planChunks } from "../../src/services/rag/SemanticChunker";

describe("detectDocumentKind", () => {
  it("detects a valid PDF header", async () => {
    const kind = await detectDocumentKind(
      Buffer.from("%PDF-1.4 minimal"),
      "application/pdf",
      "ok.pdf",
    );
    expect(kind).toBe("pdf");
  });

  it("rejects corrupted PDFs missing a header", async () => {
    await expect(
      detectDocumentKind(Buffer.from("not-a-pdf"), "application/pdf", "bad.pdf"),
    ).rejects.toMatchObject({ code: "CORRUPT_DOCUMENT" });
  });

  it("rejects truncated PDF headers", async () => {
    await expect(
      detectDocumentKind(Buffer.from("%PD"), "application/pdf", "tiny.pdf"),
    ).rejects.toMatchObject({ code: "CORRUPT_DOCUMENT" });
  });

  it("rejects tiny DOCX buffers", async () => {
    await expect(
      detectDocumentKind(
        Buffer.from("PK"),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "bad.docx",
      ),
    ).rejects.toMatchObject({ code: "CORRUPT_DOCUMENT" });
  });
});

describe("extractPdf with mocked pdfjs", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("extracts text from a valid one-page PDF mock", async () => {
    vi.doMock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getTextContent: async () => ({
              items: [
                { str: "Policy leave is fifteen days.", transform: [1, 0, 0, 1, 0, 100] },
                { str: "More policy text for density.", transform: [1, 0, 0, 1, 0, 80] },
              ],
            }),
          }),
        }),
      }),
    }));

    const { extractPdf } = await import("../../src/services/documents/processing/pdfExtractor");
    const result = await extractPdf({
      buffer: Buffer.from("%PDF-1.4 fake"),
      documentId: "doc-1",
      documentVersionId: "ver-1",
      filename: "policy.pdf",
    });

    expect(result.pageCount).toBe(1);
    expect(result.sections.length).toBeGreaterThan(0);
    expect(result.sections.some((s) => s.content.includes("fifteen"))).toBe(true);
  });

  it("fails empty PDFs with no pages", async () => {
    vi.doMock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: 0,
          getPage: async () => {
            throw new Error("no page");
          },
        }),
      }),
    }));

    const { extractPdf } = await import("../../src/services/documents/processing/pdfExtractor");
    await expect(
      extractPdf({
        buffer: Buffer.from("%PDF-1.4 empty"),
        documentId: "doc-1",
        documentVersionId: "ver-1",
        filename: "empty.pdf",
      }),
    ).rejects.toMatchObject({ code: "CORRUPT_DOCUMENT", message: expect.stringMatching(/no pages/i) });
  });
});

describe("extractDocx with mocked mammoth", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("extracts paragraphs and tables from DOCX HTML", async () => {
    vi.doMock("mammoth", () => ({
      default: {
        convertToHtml: async () => ({
          value:
            "<h1>Handbook</h1><p>Welcome employees.</p><table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>",
        }),
      },
    }));

    const { extractDocx } = await import("../../src/services/documents/processing/docxExtractor");
    const result = await extractDocx({
      buffer: Buffer.from("PK\x03\x04fake-docx-bytes"),
      documentId: "doc-1",
      documentVersionId: "ver-1",
      filename: "handbook.docx",
    });

    expect(result.sections.some((s) => s.sectionType === "table")).toBe(true);
    expect(result.sections.some((s) => s.content.includes("Welcome"))).toBe(true);
  });

  it("rejects empty DOCX HTML", async () => {
    vi.doMock("mammoth", () => ({
      default: {
        convertToHtml: async () => ({ value: "   " }),
      },
    }));

    const { extractDocx } = await import("../../src/services/documents/processing/docxExtractor");
    await expect(
      extractDocx({
        buffer: Buffer.from("PK\x03\x04fake"),
        documentId: "doc-1",
        documentVersionId: "ver-1",
        filename: "empty.docx",
      }),
    ).rejects.toMatchObject({ code: "EMPTY_DOCUMENT" });
  });
});

describe("long documents via planChunks", () => {
  it("splits large synthetic sections into multiple chunks", () => {
    const long = "Word ".repeat(800).trim();
    const planned = planChunks([
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 1,
        content: long,
        sectionType: "paragraph",
        extractionMethod: "PLAIN_TEXT",
        metadata: { source: "long.txt" },
      },
    ]);
    expect(planned.length).toBeGreaterThan(1);
    expect(planned.every((c) => c.content.length > 0)).toBe(true);
  });
});
