import {
  ExtractionMethod as PrismaExtractionMethod,
  Prisma,
  SectionType as PrismaSectionType,
} from "@prisma/client";
import { createHash } from "crypto";
import { prisma } from "../../lib/prisma";
import type { PlannedChunk, RagChunk } from "./types";

function lockKeyFromVersionId(versionId: string): number {
  // Stable 32-bit signed int for pg_advisory_xact_lock
  const hex = createHash("sha256").update(versionId).digest("hex").slice(0, 8);
  const unsigned = Number.parseInt(hex, 16);
  return unsigned > 0x7fffffff ? unsigned - 0x100000000 : unsigned;
}

function toPrismaMethod(method: PlannedChunk["extractionMethod"]): PrismaExtractionMethod {
  return method as PrismaExtractionMethod;
}

function toPrismaSectionType(
  sectionType: PlannedChunk["sectionType"],
): PrismaSectionType | null {
  if (!sectionType) return null;
  return sectionType as PrismaSectionType;
}

export interface ReplaceChunksInput {
  userId: string;
  documentId: string;
  documentVersionId: string;
  filename: string;
  versionNumber: number;
  chunks: PlannedChunk[];
  warnings?: string[];
}

/**
 * Replace all chunks for a document version under an advisory lock to prevent
 * duplicate concurrent indexing.
 */
export async function replaceVersionChunks(input: ReplaceChunksInput): Promise<RagChunk[]> {
  const {
    userId,
    documentId,
    documentVersionId,
    filename,
    versionNumber,
    chunks,
    warnings = [],
  } = input;

  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT pg_advisory_xact_lock($1)`,
      lockKeyFromVersionId(documentVersionId),
    );

    await tx.documentChunk.deleteMany({
      where: { documentVersionId, userId },
    });

    const created: RagChunk[] = [];

    for (const chunk of chunks) {
      const row = await tx.documentChunk.create({
        data: {
          userId,
          documentId,
          documentVersionId,
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          pageNumber: chunk.pageNumber,
          extractionMethod: toPrismaMethod(chunk.extractionMethod),
          sectionType: toPrismaSectionType(chunk.sectionType),
          sectionTitle: chunk.sectionTitle,
          metadata: {
            ...chunk.metadata,
            source: filename,
            versionNumber,
            warnings: warnings.length ? warnings : undefined,
          } as Prisma.InputJsonValue,
        },
        select: {
          id: true,
          userId: true,
          documentId: true,
          documentVersionId: true,
          content: true,
          pageNumber: true,
          chunkIndex: true,
          metadata: true,
        },
      });

      created.push({
        chunkId: row.id,
        userId: row.userId,
        documentId: row.documentId,
        documentVersionId: row.documentVersionId,
        content: row.content,
        pageNumber: row.pageNumber,
        chunkIndex: row.chunkIndex,
        metadata: (row.metadata as Record<string, unknown>) || {},
      });
    }

    return created;
  });
}
