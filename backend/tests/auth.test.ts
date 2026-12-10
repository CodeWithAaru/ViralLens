import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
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

const { createApp } = await import("../src/app");
const { env } = await import("../src/config/env");

function makeUser(overrides: Partial<{
  id: string;
  email: string;
  name: string | null;
  passwordHash: string;
  tokenVersion: number;
  createdAt: Date;
}> = {}) {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    email: "alice@example.com",
    name: "Alice",
    passwordHash: bcrypt.hashSync("password123", 10),
    tokenVersion: 0,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function authHeader(user: ReturnType<typeof makeUser>) {
  const token = jwt.sign({ email: user.email, tv: user.tokenVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: "1h",
  });
  return `Bearer ${token}`;
}

describe("Authentication API", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers a user and returns a public profile + token", async () => {
    const user = makeUser();
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    prismaMock.user.create.mockResolvedValueOnce({
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      tokenVersion: 0,
    });

    const res = await request(app).post("/api/auth/register").send({
      email: "alice@example.com",
      password: "password123",
      name: "Alice",
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt.toISOString(),
    });
    expect(JSON.stringify(res.body)).not.toContain("password");
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
  });

  it("rejects duplicate email registration", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({ id: "exists" });

    const res = await request(app).post("/api/auth/register").send({
      email: "alice@example.com",
      password: "password123",
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("logs in with valid credentials", async () => {
    const user = makeUser();
    prismaMock.user.findUnique.mockResolvedValueOnce(user);

    const res = await request(app).post("/api/auth/login").send({
      email: "alice@example.com",
      password: "password123",
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.email).toBe(user.email);
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
  });

  it("rejects invalid passwords", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(makeUser());

    const res = await request(app).post("/api/auth/login").send({
      email: "alice@example.com",
      password: "wrong-password",
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects unknown email login", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null);

    const res = await request(app).post("/api/auth/login").send({
      email: "nobody@example.com",
      password: "password123",
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects invalid signup payloads", async () => {
    const res = await request(app).post("/api/auth/register").send({
      email: "not-an-email",
      password: "short",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires auth for /me", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("returns the current user for a valid token", async () => {
    const user = makeUser();
    prismaMock.user.findUnique
      .mockResolvedValueOnce({
        id: user.id,
        email: user.email,
        name: user.name,
        tokenVersion: user.tokenVersion,
      })
      .mockResolvedValueOnce({
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
      });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(user.email);
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("rejects revoked tokens after logout", async () => {
    const user = makeUser({ tokenVersion: 0 });
    prismaMock.user.findUnique.mockResolvedValue({
      id: user.id,
      email: user.email,
      name: user.name,
      tokenVersion: 0,
    });
    prismaMock.user.update.mockResolvedValue({ ...user, tokenVersion: 1 });

    const header = authHeader(user);
    const logoutRes = await request(app).post("/api/auth/logout").set("Authorization", header);
    expect(logoutRes.status).toBe(204);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });

    prismaMock.user.findUnique.mockResolvedValue({
      id: user.id,
      email: user.email,
      name: user.name,
      tokenVersion: 1,
    });

    const meRes = await request(app).get("/api/auth/me").set("Authorization", header);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.message).toMatch(/revoked/i);
  });

  it("rejects tokens with missing claims", async () => {
    const token = jwt.sign({ email: "alice@example.com" }, env.JWT_SECRET, {
      subject: "11111111-1111-1111-1111-111111111111",
      expiresIn: "1h",
    });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(401);
  });
});
