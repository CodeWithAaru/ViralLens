import path from "path";
import { randomUUID } from "crypto";
import { DocumentStatus } from "@prisma/client";
import { env } from "../../config/env";
import { ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { getEmbeddingProvider } from "../ai";
import { getStorage } from "../storage";
import { chunkText } from "./chunker";
import { parseDocument } from "./parser";
import { upsertChunkEmbedding } from "./vectorStore";

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 180);
}

export async function listDocuments(userId: string) {
  return prisma.document.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      pageCount: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { chunks: true } },
    },
  });
}

export async function getDocument(userId: string, documentId: string) {
  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    select: {
      id: true,
      userId: true,
      title: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      pageCount: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { chunks: true } },
    },
  });

  if (!doc) throw new NotFoundError("Document not found");
  if (doc.userId !== userId) throw new ForbiddenError("Access denied");

  const { userId: _uid, ...rest } = doc;
  return rest;
}

export async function createDocumentFromUpload(options: {
  userId: string;
  file: Express.Multer.File;
  title?: string;
}) {
  const { userId, file, title } = options;

  if (!file) {
    throw new ValidationError("File is required");
  }
  if (file.size > env.MAX_UPLOAD_BYTES) {
    throw new ValidationError(`File exceeds max size of ${env.MAX_UPLOAD_BYTES} bytes`);
  }
  if (!env.ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new ValidationError(`MIME type not allowed: ${file.mimetype}`);
  }

  const filename = sanitizeFilename(file.originalname || "document");
  const documentId = randomUUID();
  const storageKey = `users/${userId}/documents/${documentId}/${filename}`;

  const storage = getStorage();
  await storage.put(storageKey, file.buffer, file.mimetype);

  const document = await prisma.document.create({
    data: {
      id: documentId,
      userId,
      title: (title?.trim() || filename.replace(/\.[^.]+$/, "") || "Untitled").slice(0, 200),
      filename,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageKey,
      status: DocumentStatus.PENDING,
    },
  });

  // Process asynchronously so the upload request returns quickly
  void processDocument(document.id).catch((err) => {
    logger.error({ err, documentId: document.id }, "Document processing failed");
  });

  return document;
}

export async function processDocument(documentId: string): Promise<void> {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) return;

  await prisma.document.update({
    where: { id: documentId },
    data: { status: DocumentStatus.PROCESSING, errorMessage: null },
  });

  try {
    const storage = getStorage();
    const buffer = await storage.get(document.storageKey);
    const parsed = await parseDocument(buffer, document.mimeType, document.filename);
    const chunks = chunkText(parsed.text);

    if (chunks.length === 0) {
      throw new ValidationError("No text chunks could be extracted");
    }

    await prisma.documentChunk.deleteMany({ where: { documentId } });

    const created = await prisma.$transaction(
      chunks.map((chunk) =>
        prisma.documentChunk.create({
          data: {
            documentId,
            chunkIndex: chunk.index,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            metadata: { source: document.filename },
          },
        }),
      ),
    );

    const embedder = getEmbeddingProvider();
    const batchSize = 16;
    for (let i = 0; i < created.length; i += batchSize) {
      const batch = created.slice(i, i + batchSize);
      const vectors = await embedder.embed(batch.map((c) => c.content));
      for (let j = 0; j < batch.length; j++) {
        await upsertChunkEmbedding(batch[j]!.id, vectors[j]!);
      }
    }

    await prisma.document.update({
      where: { id: documentId },
      data: {
        status: DocumentStatus.READY,
        pageCount: parsed.pageCount ?? null,
        errorMessage: null,
      },
    });

    logger.info({ documentId, chunks: created.length }, "Document processed");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    await prisma.document.update({
      where: { id: documentId },
      data: { status: DocumentStatus.FAILED, errorMessage: message },
    });
    throw err;
  }
}

export async function deleteDocument(userId: string, documentId: string): Promise<void> {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) throw new NotFoundError("Document not found");
  if (document.userId !== userId) throw new ForbiddenError("Access denied");

  const storage = getStorage();
  await storage.delete(document.storageKey).catch((err) => {
    logger.warn({ err, documentId }, "Failed to delete stored file");
  });

  await prisma.document.delete({ where: { id: documentId } });
}

export async function reprocessDocument(userId: string, documentId: string) {
  const document = await getDocument(userId, documentId);
  void processDocument(document.id).catch((err) => {
    logger.error({ err, documentId }, "Reprocess failed");
  });
  return { id: document.id, status: DocumentStatus.PROCESSING };
}
