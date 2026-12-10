import { DocumentStatus } from "@prisma/client";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import { indexExtractedSections, isFullyIndexed } from "../../rag";
import { getStorage } from "../../storage";
import { detectDocumentKind } from "./detect";
import { extractDocx } from "./docxExtractor";
import { extractPdf } from "./pdfExtractor";
import { extractPlainText } from "./textExtractor";
import type { ExtractionResult } from "./types";
import { ExtractionError } from "./types";

async function extractForKind(options: {
  kind: "pdf" | "docx" | "text" | "markdown";
  buffer: Buffer;
  documentId: string;
  documentVersionId: string;
  filename: string;
}): Promise<ExtractionResult> {
  switch (options.kind) {
    case "pdf":
      return extractPdf(options);
    case "docx":
      return extractDocx(options);
    case "text":
    case "markdown":
      return extractPlainText(options);
    default:
      throw new ExtractionError("Unsupported document kind", "UNSUPPORTED_TYPE");
  }
}

async function setVersionStatus(
  versionId: string,
  status: DocumentStatus,
  errorMessage: string | null,
  pageCount?: number | null,
) {
  await prisma.documentVersion.update({
    where: { id: versionId },
    data: {
      status,
      errorMessage,
      ...(pageCount !== undefined ? { pageCount } : {}),
    },
  });
}

/**
 * Document processing orchestrator: extract content, then delegate indexing
 * to the reusable RAG ingestion pipeline.
 */
export async function processDocumentVersion(versionId: string): Promise<void> {
  const version = await prisma.documentVersion.findUnique({ where: { id: versionId } });
  if (!version) return;

  await setVersionStatus(versionId, DocumentStatus.PROCESSING, null);

  let pageCount: number | null = null;
  let createdChunkCount = 0;
  let incompleteExtraction = false;

  try {
    const storage = getStorage();
    const buffer = await storage.get(version.storageKey);

    if (!buffer || buffer.byteLength === 0) {
      throw new ExtractionError("Stored file is empty", "EMPTY_DOCUMENT");
    }

    const kind = await detectDocumentKind(buffer, version.mimeType, version.filename);
    const extraction = await extractForKind({
      kind,
      buffer,
      documentId: version.documentId,
      documentVersionId: version.id,
      filename: version.filename,
    });

    pageCount = extraction.pageCount;
    incompleteExtraction = extraction.incomplete;

    const result = await indexExtractedSections({
      userId: version.userId,
      documentId: version.documentId,
      documentVersionId: version.id,
      filename: version.filename,
      versionNumber: version.versionNumber,
      sections: extraction.sections,
      warnings: extraction.warnings,
      incompleteExtraction: extraction.incomplete,
      pageCount: extraction.pageCount,
    });

    createdChunkCount = result.chunks.length;

    if (result.chunks.length === 0) {
      await setVersionStatus(
        versionId,
        DocumentStatus.FAILED,
        result.errors.join("; ") || "No text chunks could be produced",
        pageCount,
      );
      return;
    }

    if (result.embeddedCount === 0) {
      await setVersionStatus(
        versionId,
        DocumentStatus.FAILED,
        `Extraction produced ${result.chunks.length} chunks but embedding failed: ${result.errors.join("; ") || "unknown error"}`,
        pageCount,
      );
      return;
    }

    if (!isFullyIndexed(result)) {
      const parts = [
        result.incompleteExtraction ? "Extraction was incomplete" : null,
        result.embeddedCount < result.chunks.length
          ? `Only ${result.embeddedCount}/${result.chunks.length} chunks were embedded`
          : null,
        result.warnings.length ? result.warnings.join(" | ") : null,
        result.errors.length ? result.errors.join("; ") : null,
      ].filter(Boolean);

      await setVersionStatus(versionId, DocumentStatus.PARTIAL, parts.join(". "), pageCount);
      logger.warn(
        {
          versionId,
          embeddedCount: result.embeddedCount,
          total: result.chunks.length,
          incompleteExtraction: result.incompleteExtraction,
        },
        "Document version partially processed",
      );
      return;
    }

    await setVersionStatus(versionId, DocumentStatus.READY, null, pageCount);

    // Promote newest READY version to current; never touch current on FAILED/PARTIAL paths.
    const newest = await prisma.documentVersion.findFirst({
      where: { documentId: version.documentId, userId: version.userId },
      orderBy: { versionNumber: "desc" },
      select: { id: true },
    });
    if (newest?.id === versionId) {
      await prisma.document.updateMany({
        where: { id: version.documentId, userId: version.userId },
        data: { currentVersionId: versionId },
      });
    }

    logger.info(
      {
        documentId: version.documentId,
        versionId,
        chunks: result.chunks.length,
        pageCount,
      },
      "Document version processed",
    );
  } catch (err) {
    const incomplete =
      err instanceof ExtractionError ? err.incomplete : incompleteExtraction;
    const message = err instanceof Error ? err.message : "Processing failed";
    const code = err instanceof ExtractionError ? err.code : "PROCESSING_FAILED";

    const hardFail =
      err instanceof ExtractionError &&
      ["EMPTY_DOCUMENT", "CORRUPT_DOCUMENT", "UNSUPPORTED_TYPE", "OCR_REQUIRED"].includes(
        err.code,
      ) &&
      createdChunkCount === 0;

    const status =
      hardFail
        ? DocumentStatus.FAILED
        : createdChunkCount > 0 || incomplete
          ? DocumentStatus.PARTIAL
          : DocumentStatus.FAILED;

    await setVersionStatus(versionId, status, `[${code}] ${message}`, pageCount);
    logger.error({ err, versionId, code }, "Document processing failed");
    throw err;
  }
}
