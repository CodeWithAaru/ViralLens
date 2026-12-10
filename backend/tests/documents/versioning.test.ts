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
