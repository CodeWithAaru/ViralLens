import { ValidationError } from "../../lib/errors";

// Prefer the library entry that avoids side-effectful package root shims.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
  data: Buffer,
) => Promise<{ text: string; numpages: number }>;

export interface ParsedDocument {
  text: string;
  pageCount?: number;
}

export async function parseDocument(
  buffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<ParsedDocument> {
  if (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
    const result = await pdfParse(buffer);
    const text = (result.text || "").trim();
    if (!text) {
      throw new ValidationError("PDF contained no extractable text");
    }
    return { text, pageCount: result.numpages };
  }

  if (
    mimeType.startsWith("text/") ||
    filename.toLowerCase().endsWith(".txt") ||
    filename.toLowerCase().endsWith(".md")
  ) {
    const text = buffer.toString("utf8").trim();
    if (!text) {
      throw new ValidationError("Text file is empty");
    }
    return { text };
  }

  throw new ValidationError(`Unsupported file type: ${mimeType}`);
}
