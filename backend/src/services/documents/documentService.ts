import path from "path";
import { randomUUID } from "crypto";
import { DocumentStatus } from "@prisma/client";
import { z } from "zod";
import { env } from "../../config/env";
import { NotFoundError, ValidationError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { sanitizeText } from "../../lib/sanitize";
import { getStorage } from "../storage";
import { deleteStorageKeyWithRetry } from "../storage/orphanCleanup";
import { processDocumentVersion } from "./processing";

export const uploadMetaSchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

export const reprocessBodySchema = z.object({
  versionId: z.string().uuid().optional(),
});

function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 180);
  return sanitizeText(base, 180) || "document";
}

function assertAllowedUpload(file: Express.Multer.File) {
  if (!file) throw new ValidationError("File is required");
  if (file.size > env.MAX_UPLOAD_BYTES) {
    throw new ValidationError(`File exceeds max size of ${env.MAX_UPLOAD_BYTES} bytes`);
  }
  if (!env.ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new ValidationError(`MIME type not allowed: ${file.mimetype}`);
  }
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

function shapeDocument<
  T extends {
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
  },
>(doc: T) {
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

export async function listDocumentVersions(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, currentVersionId: true },
  });
  if (!document) throw new NotFoundError("Document not found");

  const versions = await prisma.documentVersion.findMany({
    where: { documentId, userId },
    orderBy: { versionNumber: "desc" },
    select: {
      id: true,
      versionNumber: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      pageCount: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return versions.map((v) => ({
    ...v,
    isCurrent: v.id === document.currentVersionId,
  }));
}

export async function createDocumentFromUpload(options: {
  userId: string;
  file: Express.Multer.File;
  title?: string;
}) {
  const { userId, file } = options;
  const meta = uploadMetaSchema.parse({ title: options.title });
  assertAllowedUpload(file);

  const filename = sanitizeFilename(file.originalname || "document");
  const documentId = randomUUID();
  const versionId = randomUUID();
  const storageKey = `users/${userId}/documents/${documentId}/v1/${filename}`;

  const storage = getStorage();
  await storage.put(storageKey, file.buffer, file.mimetype);

  const title = sanitizeText(
    meta.title?.trim() || filename.replace(/\.[^.]+$/, "") || "Untitled",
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

    // First version becomes current pointer immediately; retrieval still requires READY.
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

/** Upload a newer version without switching current until READY. */
export async function uploadDocumentVersion(options: {
  userId: string;
  documentId: string;
  file: Express.Multer.File;
}) {
  const { userId, documentId, file } = options;
  assertAllowedUpload(file);

  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true },
  });
  if (!document) throw new NotFoundError("Document not found");

  const latest = await prisma.documentVersion.findFirst({
    where: { documentId, userId },
    orderBy: { versionNumber: "desc" },
    select: { versionNumber: true },
  });
  const versionNumber = (latest?.versionNumber ?? 0) + 1;
  const versionId = randomUUID();
  const filename = sanitizeFilename(file.originalname || "document");
  const storageKey = `users/${userId}/documents/${documentId}/v${versionNumber}/${filename}`;

  const storage = getStorage();
  await storage.put(storageKey, file.buffer, file.mimetype);

  const version = await prisma.documentVersion.create({
    data: {
      id: versionId,
      userId,
      documentId,
      versionNumber,
      filename,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageKey,
      status: DocumentStatus.PENDING,
    },
    select: {
      id: true,
      versionNumber: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      pageCount: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  void processDocumentVersion(versionId).catch((err) => {
    logger.error({ err, documentId, versionId }, "New version processing failed");
  });

  return { ...version, isCurrent: false };
}

export async function activateDocumentVersion(
  userId: string,
  documentId: string,
  versionId: string,
) {
  const version = await prisma.documentVersion.findFirst({
    where: { id: versionId, documentId, userId },
    select: { id: true, status: true, versionNumber: true },
  });
  if (!version) throw new NotFoundError("Document version not found");
  if (version.status !== DocumentStatus.READY) {
    throw new ValidationError("Only READY versions can be activated", {
      status: version.status,
    });
  }

  await prisma.document.update({
    where: { id: documentId },
    data: { currentVersionId: version.id },
  });

  return {
    id: documentId,
    currentVersionId: version.id,
    versionNumber: version.versionNumber,
  };
}

/**
 * Promote a version to current when it becomes READY and is the newest version.
 * Never demotes a prior READY version on FAILED/PARTIAL of a newer upload.
 */
export async function maybePromoteVersionOnReady(versionId: string): Promise<void> {
  const version = await prisma.documentVersion.findUnique({
    where: { id: versionId },
    select: {
      id: true,
      documentId: true,
      userId: true,
      versionNumber: true,
      status: true,
    },
  });
  if (!version || version.status !== DocumentStatus.READY) return;

  const newest = await prisma.documentVersion.findFirst({
    where: { documentId: version.documentId, userId: version.userId },
    orderBy: { versionNumber: "desc" },
    select: { id: true, versionNumber: true },
  });
  if (!newest || newest.id !== version.id) return;

  await prisma.document.updateMany({
    where: { id: version.documentId, userId: version.userId },
    data: { currentVersionId: version.id },
  });

  logger.info(
    { documentId: version.documentId, versionId: version.id, versionNumber: version.versionNumber },
    "Promoted READY version to current",
  );
}

export async function deleteDocument(
  userId: string,
  documentId: string,
): Promise<{ storageCleanup: "complete" | "pending" }> {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    include: { versions: { select: { storageKey: true } } },
  });
  if (!document) throw new NotFoundError("Document not found");

  const storageKeys = document.versions.map((v) => v.storageKey);

  // DB first: document-scoped chat sessions + cascade versions/chunks/embeddings/source refs
  await prisma.$transaction(async (tx) => {
    await tx.chatSession.deleteMany({
      where: { documentId, userId },
    });
    await tx.document.update({
      where: { id: documentId },
      data: { currentVersionId: null },
    });
    await tx.document.delete({ where: { id: documentId } });
  });

  let pending = false;
  for (const storageKey of storageKeys) {
    const ok = await deleteStorageKeyWithRetry(storageKey, { userId, documentId });
    if (!ok) pending = true;
  }

  logger.info(
    { documentId, userId, storageKeys: storageKeys.length, storageCleanup: pending ? "pending" : "complete" },
    "Document deleted",
  );

  return { storageCleanup: pending ? "pending" : "complete" };
}

export async function reprocessDocument(
  userId: string,
  documentId: string,
  versionId?: string,
) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, currentVersionId: true },
  });
  if (!document) throw new NotFoundError("Document not found");

  let targetId = versionId;
  if (!targetId) {
    // Prefer latest non-current version; else current if not READY
    const latestNonCurrent = await prisma.documentVersion.findFirst({
      where: {
        documentId,
        userId,
        ...(document.currentVersionId
          ? { id: { not: document.currentVersionId } }
          : {}),
      },
      orderBy: { versionNumber: "desc" },
      select: { id: true },
    });
    targetId = latestNonCurrent?.id ?? document.currentVersionId ?? undefined;
  }
  if (!targetId) throw new NotFoundError("Document version not found");

  const version = await prisma.documentVersion.findFirst({
    where: { id: targetId, documentId, userId },
    select: { id: true, status: true },
  });
  if (!version) throw new NotFoundError("Document version not found");

  const isCurrent = version.id === document.currentVersionId;
  if (isCurrent && version.status === DocumentStatus.READY) {
    throw new ValidationError(
      "Cannot reprocess the active READY version in place. Upload a new version instead.",
      { versionId: version.id },
    );
  }

  void processDocumentVersion(version.id).catch((err) => {
    logger.error({ err, documentId, versionId: version.id }, "Reprocess failed");
  });

  return { id: document.id, versionId: version.id, status: DocumentStatus.PROCESSING };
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
