import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import "./helpers/prismaMock";
import { prismaMock } from "./helpers/prismaMock";

vi.mock("../src/services/documents/vectorStore", () => ({
  upsertChunkEmbedding: vi.fn(),
}));

vi.mock("../src/services/retrieval", () => ({
  retrieve: vi.fn().mockResolvedValue({ queryEmbedding: [], chunks: [] }),
}));

vi.mock("../src/services/storage", () => ({
  getStorage: () => ({
    name: "local",
    put: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    exists: vi.fn(),
  }),
}));

vi.mock("../src/services/ai", () => ({
  getEmbeddingProvider: () => ({
    name: "mock",
    dimensions: 1536,
    embed: vi.fn().mockResolvedValue([new Array(1536).fill(0)]),
  }),
  getLlmProvider: () => ({
    name: "mock",
    complete: vi.fn().mockResolvedValue("Mock answer"),
  }),
}));

const { createApp } = await import("../src/app");
const { env } = await import("../src/config/env");

const userA = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  email: "a@example.com",
  name: "A",
  tokenVersion: 0,
};
const userB = {
  id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  email: "b@example.com",
  name: "B",
  tokenVersion: 0,
};

function authHeader(user: typeof userA) {
  const token = jwt.sign({ email: user.email, tv: user.tokenVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: "1h",
  });
  return `Bearer ${token}`;
}

describe("Ownership enforcement", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) => {
      if (where.id === userA.id) return userA;
      if (where.id === userB.id) return userB;
      return null;
    });
  });

  it("returns 404 when user A requests user B document", async () => {
    prismaMock.document.findUnique.mockResolvedValueOnce({
      id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
      userId: userB.id,
      title: "Secret",
      currentVersionId: "vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv",
    });

    const res = await request(app)
      .get("/api/documents/dddddddd-dddd-dddd-dddd-dddddddddddd")
      .set("Authorization", authHeader(userA));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 404 when user A deletes user B chat session", async () => {
    prismaMock.chatSession.findUnique.mockResolvedValueOnce({
      id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
      userId: userB.id,
      documentId: null,
      title: "Private",
    });

    const res = await request(app)
      .delete("/api/chat/sessions/cccccccc-cccc-cccc-cccc-cccccccccccc")
      .set("Authorization", authHeader(userA));

    expect(res.status).toBe(404);
  });

  it("blocks asking against another user's documentId", async () => {
    prismaMock.document.findFirst.mockResolvedValueOnce(null);

    const res = await request(app)
      .post("/api/chat/ask")
      .set("Authorization", authHeader(userA))
      .send({
        question: "What is in this document?",
        documentId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
      });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("lists only the authenticated user's documents via userId filter", async () => {
    prismaMock.document.findMany.mockResolvedValueOnce([]);

    const res = await request(app)
      .get("/api/documents")
      .set("Authorization", authHeader(userA));

    expect(res.status).toBe(200);
    expect(prismaMock.document.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: userA.id },
      }),
    );
  });

  it("rejects unauthenticated document file downloads", async () => {
    const res = await request(app).get(
      "/api/documents/dddddddd-dddd-dddd-dddd-dddddddddddd/file",
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 for cross-user document file downloads", async () => {
    prismaMock.document.findUnique.mockResolvedValueOnce({
      id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
      userId: userB.id,
      title: "Secret",
      currentVersionId: "vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv",
    });

    const res = await request(app)
      .get("/api/documents/dddddddd-dddd-dddd-dddd-dddddddddddd/file")
      .set("Authorization", authHeader(userA));

    expect(res.status).toBe(404);
  });
});
