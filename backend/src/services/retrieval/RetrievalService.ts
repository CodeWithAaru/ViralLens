import { env } from "../../config/env";
import { NotFoundError, ValidationError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getEmbeddingProvider } from "../ai";
import { reciprocalRankFusion, queryKeywords, toRetrievedChunk } from "./hybrid";
import { postProcessChunks } from "./postProcess";
import type {
  RetrieveInput,
  RetrievalDeps,
  RetrievalResult,
  RetrievedChunk,
} from "./types";
import { queryVectors } from "./vectorQuery";

async function defaultAssertDocumentAccess(userId: string, documentId: string): Promise<void> {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: {
      id: true,
      currentVersion: { select: { status: true } },
    },
  });
  if (!doc) throw new NotFoundError("Document not found");
  if (doc.currentVersion?.status !== "READY") {
    throw new ValidationError("Document is not ready for questions yet", {
      status: doc.currentVersion?.status ?? "PENDING",
    });
  }
}

async function defaultEmbedQuestion(question: string): Promise<number[]> {
  const provider = getEmbeddingProvider();
  const [embedding] = await provider.embed([question]);
  if (!embedding) {
    throw new Error("Embedding provider returned an empty query vector");
  }
  return embedding;
}

/**
 * Standalone retrieval engine.
 * Always scopes search to authenticated userId — never cross-user.
 */
export async function retrieve(
  input: RetrieveInput,
  deps: RetrievalDeps = {},
): Promise<RetrievalResult> {
  if (!input.userId) {
    throw new ValidationError("Authenticated user is required for retrieval");
  }

  const question = input.question.trim();
  if (!question) {
    throw new ValidationError("Question is required");
  }

  const topK = input.topK ?? env.RETRIEVAL_TOP_K;
  const similarityThreshold =
    input.similarityThreshold ?? env.RETRIEVAL_SIMILARITY_THRESHOLD;
  const currentVersionOnly =
    input.currentVersionOnly ?? env.RETRIEVAL_CURRENT_VERSION_ONLY;
  const hybrid = input.hybrid ?? env.RETRIEVAL_HYBRID_ENABLED;
  const overfetch = Math.max(1, env.RETRIEVAL_OVERFETCH);
  const maxPerDocument = env.RETRIEVAL_MAX_PER_DOCUMENT;
  const maxDistance = 1 - similarityThreshold;

  const documentIds = [
    ...(input.documentIds ?? []),
    ...(input.documentId ? [input.documentId] : []),
  ].filter(Boolean);

  const assertAccess = deps.assertDocumentAccess ?? defaultAssertDocumentAccess;
  for (const documentId of documentIds) {
    await assertAccess(input.userId, documentId);
  }

  const embedQuestion = deps.embedQuestion ?? defaultEmbedQuestion;
  const runVectors = deps.queryVectors ?? queryVectors;
  const runKeywords = deps.queryKeywords ?? queryKeywords;

  const queryEmbedding = await embedQuestion(question);
  const fetchLimit = topK * overfetch;

  const vectorHits = await runVectors({
    userId: input.userId,
    embedding: queryEmbedding,
    documentIds: documentIds.length ? documentIds : undefined,
    limit: fetchLimit,
    maxDistance,
    currentVersionOnly,
    metadataFilter: input.metadataFilter,
  });

  let mergedHits = vectorHits;

  if (hybrid) {
    const keywordHits = await runKeywords({
      userId: input.userId,
      question,
      documentIds: documentIds.length ? documentIds : undefined,
      limit: fetchLimit,
      currentVersionOnly,
    });
    if (keywordHits.length > 0) {
      mergedHits = reciprocalRankFusion(vectorHits, keywordHits);
    }
  }

  const asRetrieved: RetrievedChunk[] = mergedHits.map(toRetrievedChunk);
  const chunks = postProcessChunks(asRetrieved, {
    similarityThreshold,
    topK,
    maxPerDocument,
    dedupe: true,
  });

  return { queryEmbedding, chunks };
}
