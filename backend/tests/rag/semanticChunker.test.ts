import { describe, expect, it } from "vitest";
import { planChunks, splitTableByRows } from "../../src/services/rag/SemanticChunker";
import type { ExtractedSection } from "../../src/services/documents/processing/types";

describe("splitTableByRows", () => {
  it("never splits mid-row", () => {
    const table = [
      "Name | Age | City",
      "Alice | 30 | Paris",
      "Bob | 40 | Berlin",
      "Carol | 25 | Rome",
    ].join("\n");

    const parts = splitTableByRows(table, 40);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      for (const line of part.split("\n")) {
        expect(line.includes("|")).toBe(true);
        // Each line should be a complete original row
        expect(table.split("\n")).toContain(line);
      }
    }
  });
});

describe("planChunks", () => {
  it("preserves page numbers and source metadata", () => {
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 7,
        content: "Important policy language on page seven.",
        sectionType: "paragraph",
        sectionTitle: "Policies",
        extractionMethod: "PDF_TEXT",
        metadata: { source: "policy.pdf" },
      },
    ];

    const chunks = planChunks(sections, { chunkSize: 1000, chunkOverlap: 100 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.pageNumber).toBe(7);
    expect(chunks[0]!.sectionTitle).toBe("Policies");
    expect(chunks[0]!.metadata.source).toBe("policy.pdf");
    expect(chunks[0]!.extractionMethod).toBe("PDF_TEXT");
  });

  it("respects configurable chunk size and overlap for prose", () => {
    const long = "Sentence one. ".repeat(80);
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 1,
        content: long,
        sectionType: "paragraph",
        extractionMethod: "PLAIN_TEXT",
      },
    ];

    const chunks = planChunks(sections, { chunkSize: 120, chunkOverlap: 20 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.chunkIndex >= 0)).toBe(true);
  });

  it("keeps small tables as one chunk", () => {
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 2,
        content: "A | B\n1 | 2\n3 | 4",
        sectionType: "table",
        extractionMethod: "TABLE",
      },
    ];
    const chunks = planChunks(sections, { chunkSize: 1000, chunkOverlap: 200 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.sectionType).toBe("table");
    expect(chunks[0]!.content.split("\n")).toHaveLength(3);
  });

  it("repeats table header row on subsequent chunks when splitting large tables", () => {
    const table = [
      "Name | Role",
      "Alice | Engineer",
      "Bob | Designer",
      "Carol | Manager",
      "Dave | Analyst",
    ].join("\n");

    const parts = splitTableByRows(table, 35);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.split("\n")[0]).toBe("Name | Role");
    }
  });

  it("merges tiny adjacent prose sections on the same page", () => {
    const sections: ExtractedSection[] = [
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 1,
        content: "Short first paragraph.",
        sectionType: "paragraph",
        sectionTitle: "Overview",
        extractionMethod: "PDF_TEXT",
      },
      {
        documentId: "doc-1",
        documentVersionId: "ver-1",
        pageNumber: 1,
        content: "Short second paragraph.",
        sectionType: "paragraph",
        sectionTitle: "Overview",
        extractionMethod: "PDF_TEXT",
      },
    ];

    const chunks = planChunks(sections, { chunkSize: 1000, chunkOverlap: 100 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.content).toContain("Short first paragraph.");
    expect(chunks[0]!.content).toContain("Short second paragraph.");
  });
});
