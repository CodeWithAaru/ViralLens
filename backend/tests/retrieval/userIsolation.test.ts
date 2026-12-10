import { describe, expect, it, vi } from "vitest";
import "../helpers/prismaMock";
import { prismaMock } from "../helpers/prismaMock";

describe("cross-user retrieval SQL binding", () => {
  it("binds authenticated userId in vector queries", async () => {
    const { queryVectors } = await import("../../src/services/retrieval/vectorQuery");
    prismaMock.$queryRawUnsafe.mockResolvedValue([]);

    await queryVectors({
      userId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      embedding: [0.1, 0.2],
      limit: 3,
      maxDistance: 1,
      currentVersionOnly: true,
    });

    const sql = String(prismaMock.$queryRawUnsafe.mock.calls[0]?.[0] ?? "");
    expect(sql).toMatch(/c\.user_id = \$2::uuid/);
    expect(sql).toMatch(/d\.user_id = \$2::uuid/);
    expect(prismaMock.$queryRawUnsafe.mock.calls[0]?.[2]).toBe(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    );
  });

  it("binds authenticated userId in keyword queries", async () => {
    const { queryKeywords } = await import("../../src/services/retrieval/hybrid");
    prismaMock.$queryRawUnsafe.mockResolvedValue([]);

    await queryKeywords({
      userId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      question: "refund policy",
      limit: 3,
      currentVersionOnly: true,
    });

    expect(prismaMock.$queryRawUnsafe).toHaveBeenCalled();
    const sql = String(prismaMock.$queryRawUnsafe.mock.calls[0]?.[0] ?? "");
    expect(sql).toMatch(/c\.user_id = \$1::uuid/);
    expect(sql).toMatch(/d\.user_id = \$1::uuid/);
    expect(prismaMock.$queryRawUnsafe.mock.calls[0]?.[1]).toBe(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    );
  });
});
