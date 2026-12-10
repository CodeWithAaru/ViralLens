import { prisma } from "../../lib/prisma";

function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

export async function upsertChunkEmbedding(chunkId: string, embedding: number[]): Promise<void> {
  const vector = toVectorLiteral(embedding);
  await prisma.$executeRawUnsafe(
    `UPDATE document_chunks SET embedding = $1::vector WHERE id = $2::uuid`,
    vector,
    chunkId,
  );
}
