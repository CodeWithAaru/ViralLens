import path from "path";
import { randomUUID } from "crypto";
import { DocumentStatus } from "@prisma/client";
import { z } from "zod";
import { env } from "../../config/env";
import { NotFoundError, ValidationError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { getStorage } from "../storage";
import { processDocumentVersion } from "./processing";

export const uploadMetaSchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 180);
}

const documentListSelect = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
  currentVersion: {
    select: {
      id: true,
      versionNumber: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      pageCount: true,
      errorMessage: true,
    },
  },
  _count: { select: { chunks: true } },
} as const;

function shapeDocument<T extends {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  currentVersion: {
    id: string;
    versionNumber: number;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    status: DocumentStatus;
    pageCount: number | null;
    errorMessage: string | null;
  } | null;
  _count?: { chunks: number };
}>(doc: T) {
  const version = doc.currentVersion;
  return {
    id: doc.id,
    title: doc.title,
    filename: version?.filename ?? "",
    mimeType: version?.mimeType ?? "",
    sizeBytes: version?.sizeBytes ?? 0,
    status: version?.status ?? DocumentStatus.PENDING,
    pageCount: version?.pageCount ?? null,
    errorMessage: version?.errorMessage ?? null,
    currentVersionId: version?.id ?? null,
    versionNumber: version?.versionNumber ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    _count: doc._count,
  };
}

export async function listDocuments(userId: string) {
  const documents = await prisma.document.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: documentListSelect,
  });
  return documents.map(shapeDocument);
}

export async function getDocument(userId: string, documentId: string) {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: documentListSelect,
  });

  if (!doc) throw new NotFoundError("Document not found");
  return shapeDocument(doc);
}

export async function getDocumentFile(userId: string, documentId: string) {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: {
      id: true,
      title: true,
      currentVersion: {
        select: {
          filename: true,
          mimeType: true,
          sizeBytes: true,
          storageKey: true,
        },
      },
    },
  });

  if (!doc?.currentVersion) throw new NotFoundError("Document not found");

  const storage = getStorage();
  const buffer = await storage.get(doc.currentVersion.storageKey);

  return {
    buffer,
    filename: doc.currentVersion.filename,
    mimeType: doc.currentVersion.mimeType,
    sizeBytes: doc.currentVersion.sizeBytes,
    title: doc.title,
  };
}

export async function createDocumentFromUpload(options: {
  userId: string;
  file: Express.Multer.File;
  title?: string;
}) {
  const { userId, file } = options;
  const meta = uploadMetaSchema.parse({ title: options.title });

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
  const versionId = randomUUID();
  const storageKey = `users/${userId}/documents/${documentId}/v1/${filename}`;

  const storage = getStorage();
  await storage.put(storageKey, file.buffer, file.mimetype);

  const title = (meta.title?.trim() || filename.replace(/\.[^.]+$/, "") || "Untitled").slice(
    0,
    200,
  );

  const document = await prisma.$transaction(async (tx) => {
    const created = await tx.document.create({
      data: {
        id: documentId,
        userId,
        title,
      },
    });

    await tx.documentVersion.create({
      data: {
        id: versionId,
        userId,
        documentId: created.id,
        versionNumber: 1,
        filename,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storageKey,
        status: DocumentStatus.PENDING,
      },
    });

    return tx.document.update({
      where: { id: created.id },
      data: { currentVersionId: versionId },
      select: documentListSelect,
    });
  });

  void processDocumentVersion(versionId).catch((err) => {
    logger.error({ err, documentId, versionId }, "Document processing failed");
  });

  return shapeDocument(document);
}

export async function deleteDocument(userId: string, documentId: string): Promise<void> {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    include: { versions: { select: { storageKey: true } } },
  });
  if (!document) throw new NotFoundError("Document not found");

  const storage = getStorage();
  for (const version of document.versions) {
    await storage.delete(version.storageKey).catch((err) => {
      logger.warn({ err, documentId }, "Failed to delete stored file");
    });
  }

  await prisma.$transaction([
    prisma.document.update({
      where: { id: documentId },
      data: { currentVersionId: null },
    }),
    prisma.document.delete({ where: { id: documentId } }),
  ]);
}

export async function reprocessDocument(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, currentVersionId: true },
  });
  if (!document?.currentVersionId) throw new NotFoundError("Document not found");

  void processDocumentVersion(document.currentVersionId).catch((err) => {
    logger.error({ err, documentId }, "Reprocess failed");
  });
  return { id: document.id, status: DocumentStatus.PROCESSING };
}

/** Convenience for callers that only have documentId */
export async function processDocument(documentId: string): Promise<void> {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    select: { currentVersionId: true },
  });
  if (!document?.currentVersionId) return;
  await processDocumentVersion(document.currentVersionId);
}

export { processDocumentVersion };
