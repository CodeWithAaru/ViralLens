import { fromBuffer as fileTypeFromBuffer } from "file-type";
import path from "path";
import { ExtractionError } from "./types";

export type DetectedKind = "pdf" | "docx" | "text" | "markdown";

export async function detectDocumentKind(
  buffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<DetectedKind> {
  const ext = path.extname(filename).toLowerCase();
  const mime = mimeType.toLowerCase();

  let magicMime: string | undefined;
  try {
    const detected = await fileTypeFromBuffer(buffer);
    magicMime = detected?.mime;
  } catch {
    magicMime = undefined;
  }

  if (
    mime === "application/pdf" ||
    ext === ".pdf" ||
    magicMime === "application/pdf"
  ) {
    if (buffer.length < 5 || buffer.subarray(0, 5).toString("utf8") !== "%PDF-") {
      // Trust mime/ext unless clearly not a PDF header when claimed as PDF
      if (mime === "application/pdf" || ext === ".pdf") {
        throw new ExtractionError(
          "PDF file is corrupted or missing a valid PDF header",
          "CORRUPT_DOCUMENT",
        );
      }
    }
    return "pdf";
  }

  if (
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === ".docx" ||
    magicMime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    // DOCX is a ZIP; file-type often reports application/zip
    if (buffer.length < 4) {
      throw new ExtractionError("DOCX file is empty or corrupted", "CORRUPT_DOCUMENT");
    }
    return "docx";
  }

  if (mime === "text/markdown" || ext === ".md" || ext === ".markdown") {
    return "markdown";
  }

  if (mime.startsWith("text/") || ext === ".txt") {
    return "text";
  }

  throw new ExtractionError(
    `Unsupported document type: ${mimeType || ext || "unknown"}`,
    "UNSUPPORTED_TYPE",
  );
}
