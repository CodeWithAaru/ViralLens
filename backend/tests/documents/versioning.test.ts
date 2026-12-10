import { beforeEach, describe, expect, it, vi } from "vitest";
import "../helpers/prismaMock";
import { prismaMock } from "../helpers/prismaMock";
import { DocumentStatus } from "@prisma/client";

vi.mock("../../src/services/storage", () => ({
  getStorage: () => ({
    name: "mock",
    put: vi.fn().mockResolvedValue({ key: "k", sizeBytes: 10 }),
    get: vi.fn(),
    delete: vi.fn().mockResolvedValue(undefined),
    exists: vi.fn(),
  }),
}));

vi.mock("../../src/services/documents/processing", () => ({
  processDocumentVersion: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/storage/orphanCleanup", () => ({
  deleteStorageKeyWithRetry: vi.fn().mockResolvedValue(true),
  sweepOrphanStorageKeys: vi.fn().mockResolvedValue(0),
}));

const userId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const documentId = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const v1Id = "11111111-1111-1111-1111-111111111111";
const v2Id = "22222222-2222-2222-2222-222222222222";

describe("document versioning service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects reprocess of the active READY current version", async () => {
    const { reprocessDocument } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.document.findFirst.mockResolvedValue({
      id: documentId,
      currentVersionId: v1Id,
    });
    prismaMock.documentVersion.findFirst.mockResolvedValue({
      id: v1Id,
      status: DocumentStatus.READY,
    });

    await expect(reprocessDocument(userId, documentId, v1Id)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("allows reprocess of a non-current failed version", async () => {
    const { reprocessDocument } = await import(
      "../../src/services/documents/documentService"
    );
    const { processDocumentVersion } = await import(
      "../../src/services/documents/processing"
    );

    prismaMock.document.findFirst.mockResolvedValue({
      id: documentId,
      currentVersionId: v1Id,
    });
    prismaMock.documentVersion.findFirst.mockResolvedValue({
      id: v2Id,
      status: DocumentStatus.FAILED,
    });

    const result = await reprocessDocument(userId, documentId, v2Id);
    expect(result.versionId).toBe(v2Id);
    expect(processDocumentVersion).toHaveBeenCalledWith(v2Id);
  });

  it("rejects activate of a non-READY version", async () => {
    const { activateDocumentVersion } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.documentVersion.findFirst.mockResolvedValue({
      id: v2Id,
      status: DocumentStatus.FAILED,
      versionNumber: 2,
    });

    await expect(activateDocumentVersion(userId, documentId, v2Id)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("activates a READY version", async () => {
    const { activateDocumentVersion } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.documentVersion.findFirst.mockResolvedValue({
      id: v2Id,
      status: DocumentStatus.READY,
      versionNumber: 2,
    });
    prismaMock.document.update.mockResolvedValue({});

    const result = await activateDocumentVersion(userId, documentId, v2Id);
    expect(result.currentVersionId).toBe(v2Id);
    expect(prismaMock.document.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { currentVersionId: v2Id },
      }),
    );
  });

  it("uploads a new version without changing currentVersionId", async () => {
    const { uploadDocumentVersion } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.document.findFirst.mockResolvedValue({ id: documentId });
    prismaMock.documentVersion.findFirst.mockResolvedValue({ versionNumber: 1 });
    prismaMock.documentVersion.create.mockResolvedValue({
      id: v2Id,
      versionNumber: 2,
      filename: "next.pdf",
      mimeType: "application/pdf",
      sizeBytes: 12,
      status: DocumentStatus.PENDING,
      pageCount: null,
      errorMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const version = await uploadDocumentVersion({
      userId,
      documentId,
      file: {
        originalname: "next.pdf",
        mimetype: "application/pdf",
        size: 12,
        buffer: Buffer.from("%PDF"),
      } as Express.Multer.File,
    });

    expect(version.isCurrent).toBe(false);
    expect(prismaMock.document.update).not.toHaveBeenCalled();
  });

  it("deletes document-scoped chat sessions and returns storage cleanup status", async () => {
    const { deleteDocument } = await import(
      "../../src/services/documents/documentService"
    );
    const { deleteStorageKeyWithRetry } = await import(
      "../../src/services/storage/orphanCleanup"
    );

    prismaMock.document.findFirst.mockResolvedValue({
      id: documentId,
      userId,
      versions: [{ storageKey: "users/a/doc/v1/f.pdf" }],
    });

    const result = await deleteDocument(userId, documentId);
    expect(result.storageCleanup).toBe("complete");
    expect(prismaMock.$transaction).toHaveBeenCalled();
    expect(deleteStorageKeyWithRetry).toHaveBeenCalledWith(
      "users/a/doc/v1/f.pdf",
      expect.objectContaining({ userId, documentId }),
    );
  });

  it("verifies deletion clears scoped chats and document row", async () => {
    const { deleteDocument } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.document.findFirst.mockResolvedValue({
      id: documentId,
      userId,
      versions: [{ storageKey: "k1" }, { storageKey: "k2" }],
    });
    prismaMock.chatSession.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.document.update.mockResolvedValue({});
    prismaMock.document.delete.mockResolvedValue({});

    await deleteDocument(userId, documentId);

    expect(prismaMock.chatSession.deleteMany).toHaveBeenCalledWith({
      where: { documentId, userId },
    });
    expect(prismaMock.document.delete).toHaveBeenCalledWith({ where: { id: documentId } });
  });

  it("does not promote currentVersionId when processing ends FAILED", async () => {
    // Simulate promote helper path: only READY newest versions promote
    const { maybePromoteVersionOnReady } = await import(
      "../../src/services/documents/documentService"
    );

    prismaMock.documentVersion.findUnique.mockResolvedValue({
      id: v2Id,
      documentId,
      userId,
      versionNumber: 2,
      status: "FAILED",
    });

    await maybePromoteVersionOnReady(v2Id);
    expect(prismaMock.document.updateMany).not.toHaveBeenCalled();
  });
});

describe("duplicate uploads", () => {
  it("creates a new document for each upload of the same bytes", async () => {
    const { createDocumentFromUpload } = await import(
      "../../src/services/documents/documentService"
    );

    const file = {
      originalname: "same.pdf",
      mimetype: "application/pdf",
      size: 20,
      buffer: Buffer.from("%PDF-1.4 same-bytes"),
    } as Express.Multer.File;

    prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof prismaMock) => unknown) => {
      prismaMock.document.create.mockResolvedValue({ id: "doc-new" });
      prismaMock.documentVersion.create.mockResolvedValue({});
      prismaMock.document.update.mockResolvedValue({
        id: "doc-new",
        title: "same",
        createdAt: new Date(),
        updatedAt: new Date(),
        currentVersion: {
          id: "ver-new",
          versionNumber: 1,
          filename: "same.pdf",
          mimeType: "application/pdf",
          sizeBytes: 20,
          status: "PENDING",
          pageCount: null,
          errorMessage: null,
        },
        _count: { chunks: 0 },
      });
      return fn(prismaMock);
    });

    const first = await createDocumentFromUpload({ userId, file });
    const second = await createDocumentFromUpload({ userId, file });
    expect(first.id).toBeTruthy();
    expect(second.id).toBeTruthy();
    // Product does not dedupe by content hash — each call creates a document
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  });
});

describe("retrieval current-version filter", () => {
  it("binds current_version_id when currentVersionOnly is true", async () => {
    const { queryVectors } = await import(
      "../../src/services/retrieval/vectorQuery"
    );

    prismaMock.$queryRawUnsafe.mockResolvedValue([]);

    await queryVectors({
      userId,
      embedding: [0.1, 0.2],
      limit: 5,
      maxDistance: 1,
      currentVersionOnly: true,
    });

    const sql = String(prismaMock.$queryRawUnsafe.mock.calls[0]?.[0] ?? "");
    expect(sql).toMatch(/current_version_id/);
    expect(prismaMock.$queryRawUnsafe.mock.calls[0]?.[2]).toBe(userId);
  });
});
