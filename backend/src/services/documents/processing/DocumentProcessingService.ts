import {
  DocumentStatus,
  ExtractionMethod as PrismaExtractionMethod,
  Prisma,
  SectionType as PrismaSectionType,
} from "@prisma/client";
import { logger } from "../../../lib/logger";
import { prisma } from "../../../lib/prisma";
import { getEmbeddingProvider } from "../../ai";
import { getStorage } from "../../storage";
import { upsertChunkEmbedding } from "../vectorStore";
import { detectDocumentKind } from "./detect";
import { extractDocx } from "./docxExtractor";
import { extractPdf } from "./pdfExtractor";
import { chunkSections } from "./sectionChunker";
import { extractPlainText } from "./textExtractor";
import type { ExtractionResult, PreparedChunk } from "./types";
import { ExtractionError } from "./types";

function toPrismaMethod(method: PreparedChunk["extractionMethod"]): PrismaExtractionMethod {
  return method as PrismaExtractionMethod;
}

function toPrismaSectionType(
  sectionType: PreparedChunk["sectionType"],
): PrismaSectionType | null {
  if (!sectionType) return null;
  return sectionType as PrismaSectionType;
}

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
 * Dedicated ingestion pipeline — separate from HTTP controllers / CRUD service.
 * Marks READY only when every chunk is embedded successfully.
 */
export async function processDocumentVersion(versionId: string): Promise<void> {
  const version = await prisma.documentVersion.findUnique({ where: { id: versionId } });
  if (!version) return;

  await setVersionStatus(versionId, DocumentStatus.PROCESSING, null);

  let createdChunkIds: string[] = [];
  let pageCount: number | null = null;
  let incompleteExtraction = false;
  const warnings: string[] = [];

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
    warnings.push(...extraction.warnings);

    const prepared = chunkSections(extraction.sections);
    if (prepared.length === 0) {
      throw new ExtractionError("No text chunks could be produced", "EMPTY_DOCUMENT");
    }

    await prisma.documentChunk.deleteMany({
      where: { documentVersionId: versionId, userId: version.userId },
    });

    const created = await prisma.$transaction(
      prepared.map((chunk) =>
        prisma.documentChunk.create({
          data: {
            userId: version.userId,
            documentId: version.documentId,
            documentVersionId: versionId,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            pageNumber: chunk.pageNumber,
            extractionMethod: toPrismaMethod(chunk.extractionMethod),
            sectionType: toPrismaSectionType(chunk.sectionType),
            sectionTitle: chunk.sectionTitle,
            metadata: {
              ...chunk.metadata,
              source: version.filename,
              versionNumber: version.versionNumber,
              warnings: warnings.length ? warnings : undefined,
            } as Prisma.InputJsonValue,
          },
        }),
      ),
    );
    createdChunkIds = created.map((c) => c.id);

    const embedder = getEmbeddingProvider();
    const batchSize = 16;
    let embeddedCount = 0;
    const embedErrors: string[] = [];

    for (let i = 0; i < created.length; i += batchSize) {
      const batch = created.slice(i, i + batchSize);
      try {
        const vectors = await embedder.embed(batch.map((c) => c.content));
        if (vectors.length !== batch.length) {
          throw new Error(
            `Embedding provider returned ${vectors.length} vectors for ${batch.length} chunks`,
          );
        }
        for (let j = 0; j < batch.length; j++) {
          await upsertChunkEmbedding(batch[j]!.id, vectors[j]!);
          embeddedCount += 1;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Embedding batch failed";
        embedErrors.push(message);
        logger.error(
          { err, versionId, batchStart: i, batchSize: batch.length },
          "Embedding batch failed",
        );
        // Stop further batches — remaining chunks lack embeddings
        break;
      }
    }

    if (embeddedCount === 0) {
      await setVersionStatus(
        versionId,
        DocumentStatus.FAILED,
        `Extraction produced ${created.length} chunks but embedding failed: ${embedErrors.join("; ") || "unknown error"}`,
        pageCount,
      );
      return;
    }

    if (embeddedCount < created.length || incompleteExtraction) {
      const parts = [
        incompleteExtraction
          ? "Extraction was incomplete"
          : null,
        embeddedCount < created.length
          ? `Only ${embeddedCount}/${created.length} chunks were embedded`
          : null,
        warnings.length ? warnings.join(" | ") : null,
        embedErrors.length ? embedErrors.join("; ") : null,
      ].filter(Boolean);

      await setVersionStatus(
        versionId,
        DocumentStatus.PARTIAL,
        parts.join(". "),
        pageCount,
      );
      logger.warn(
        { versionId, embeddedCount, total: created.length, incompleteExtraction },
        "Document version partially processed",
      );
      return;
    }

    await setVersionStatus(versionId, DocumentStatus.READY, null, pageCount);
    logger.info(
      {
        documentId: version.documentId,
        versionId,
        chunks: created.length,
        pageCount,
      },
      "Document version processed",
    );
  } catch (err) {
    const incomplete =
      err instanceof ExtractionError ? err.incomplete : incompleteExtraction;
    const message =
      err instanceof Error
        ? err.message
        : "Processing failed";
    const code = err instanceof ExtractionError ? err.code : "PROCESSING_FAILED";

    // If we already wrote chunks but failed before READY, prefer PARTIAL when content exists
    const status =
      createdChunkIds.length > 0 || incomplete
        ? DocumentStatus.PARTIAL
        : DocumentStatus.FAILED;

    // Hard empty/corrupt/unsupported stay FAILED
    const hardFail =
      err instanceof ExtractionError &&
      ["EMPTY_DOCUMENT", "CORRUPT_DOCUMENT", "UNSUPPORTED_TYPE", "OCR_REQUIRED"].includes(
        err.code,
      ) &&
      createdChunkIds.length === 0;

    await setVersionStatus(
      versionId,
      hardFail ? DocumentStatus.FAILED : status,
      `[${code}] ${message}`,
      pageCount,
    );

    logger.error({ err, versionId, code }, "Document processing failed");
    throw err;
  }
}
