import { MessageRole } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, ValidationError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getEmbeddingProvider, getLlmProvider } from "../ai";
import { searchSimilarChunks } from "../documents/vectorStore";

export const askSchema = z.object({
  question: z.string().min(1).max(4000),
  documentId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
});

export const createSessionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  documentId: z.string().uuid().optional(),
});

interface Citation {
  chunkId: string;
  documentId: string;
  documentVersionId: string;
  documentTitle: string;
  chunkIndex: number;
  pageNumber: number | null;
  excerpt: string;
  score: number;
}

async function assertDocumentAccess(userId: string, documentId: string) {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: {
      id: true,
      title: true,
      currentVersion: { select: { status: true } },
    },
  });
  if (!doc) throw new NotFoundError("Document not found");
  if (doc.currentVersion?.status !== "READY") {
    throw new ValidationError("Document is not ready for questions yet", {
      status: doc.currentVersion?.status ?? "PENDING",
    });
  }
  return doc;
}

export async function listSessions(userId: string) {
  return prisma.chatSession.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      documentId: true,
      createdAt: true,
      updatedAt: true,
      document: { select: { id: true, title: true } },
      messages: {
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { content: true, role: true, createdAt: true },
      },
    },
  });
}

export async function getSession(userId: string, sessionId: string) {
  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId },
    include: {
      messages: {
        where: { userId },
        orderBy: { createdAt: "asc" },
        include: {
          sourceReferences: {
            where: { userId },
            select: {
              id: true,
              documentChunkId: true,
              documentId: true,
              documentVersionId: true,
              excerpt: true,
              score: true,
              document: { select: { title: true } },
              documentChunk: { select: { chunkIndex: true } },
            },
          },
        },
      },
      document: {
        select: {
          id: true,
          title: true,
          currentVersion: { select: { status: true } },
        },
      },
    },
  });

  if (!session) throw new NotFoundError("Chat session not found");

  return {
    ...session,
    document: session.document
      ? {
          id: session.document.id,
          title: session.document.title,
          status: session.document.currentVersion?.status ?? null,
        }
      : null,
    messages: session.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      createdAt: message.createdAt,
      citations: message.sourceReferences.map((ref) => ({
        chunkId: ref.documentChunkId,
        documentId: ref.documentId,
        documentVersionId: ref.documentVersionId,
        documentTitle: ref.document.title,
        chunkIndex: ref.documentChunk.chunkIndex,
        excerpt: ref.excerpt,
        score: ref.score ?? 0,
      })),
    })),
  };
}

export async function createSession(userId: string, input: z.infer<typeof createSessionSchema>) {
  if (input.documentId) {
    await assertDocumentAccess(userId, input.documentId);
  }

  return prisma.chatSession.create({
    data: {
      userId,
      documentId: input.documentId,
      title: input.title?.trim() || "New conversation",
    },
  });
}

export async function deleteSession(userId: string, sessionId: string) {
  const result = await prisma.chatSession.deleteMany({
    where: { id: sessionId, userId },
  });
  if (result.count === 0) throw new NotFoundError("Chat session not found");
}

function buildSystemPrompt(citations: Citation[]): string {
  const contextBlocks = citations
    .map((c, i) => {
      const page = c.pageNumber != null ? `, page ${c.pageNumber}` : "";
      return `[Excerpt ${i + 1}] (document: "${c.documentTitle}", chunk ${c.chunkIndex}${page})\n${c.excerpt}`;
    })
    .join("\n\n");

  return [
    "You are ViralLens, a private document intelligence assistant.",
    "Answer the user's question using only the provided document excerpts.",
    "If the excerpts do not contain enough information, say so clearly.",
    "Be concise, accurate, and cite excerpt numbers when helpful (e.g. [Excerpt 1]).",
    "Do not invent facts that are not supported by the excerpts.",
    "",
    "Document excerpts:",
    contextBlocks || "(No excerpts retrieved.)",
  ].join("\n");
}

export async function askQuestion(userId: string, input: z.infer<typeof askSchema>) {
  const question = input.question.trim();
  if (!question) throw new ValidationError("Question is required");

  if (input.documentId) {
    await assertDocumentAccess(userId, input.documentId);
  }

  let sessionId = input.sessionId;
  if (sessionId) {
    const existing = await prisma.chatSession.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError("Chat session not found");
  } else {
    const created = await prisma.chatSession.create({
      data: {
        userId,
        documentId: input.documentId,
        title: question.slice(0, 80),
      },
    });
    sessionId = created.id;
  }

  await prisma.chatMessage.create({
    data: {
      userId,
      chatSessionId: sessionId,
      role: MessageRole.USER,
      content: question,
    },
  });

  const embedder = getEmbeddingProvider();
  const [queryEmbedding] = await embedder.embed([question]);
  const similar = await searchSimilarChunks({
    userId,
    embedding: queryEmbedding!,
    documentId: input.documentId,
    limit: 6,
  });

  const citations: Citation[] = similar.map((chunk) => ({
    chunkId: chunk.id,
    documentId: chunk.documentId,
    documentVersionId: chunk.documentVersionId,
    documentTitle: chunk.documentTitle,
    chunkIndex: chunk.chunkIndex,
    pageNumber: chunk.pageNumber ?? null,
    excerpt: chunk.content.slice(0, 600),
    score: 1 - Number(chunk.distance),
  }));

  const history = await prisma.chatMessage.findMany({
    where: { chatSessionId: sessionId, userId },
    orderBy: { createdAt: "asc" },
    take: 12,
  });

  const llm = getLlmProvider();
  const answer = await llm.complete({
    messages: [
      { role: "system", content: buildSystemPrompt(citations) },
      ...history
        .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
        .map((m) => ({
          role: (m.role === "USER" ? "user" : "assistant") as "user" | "assistant",
          content: m.content,
        })),
    ],
    temperature: 0.2,
    maxTokens: 1200,
  });

  const assistantMessage = await prisma.chatMessage.create({
    data: {
      userId,
      chatSessionId: sessionId,
      role: MessageRole.ASSISTANT,
      content: answer,
      sourceReferences: {
        create: citations.map((citation) => ({
          userId,
          documentChunkId: citation.chunkId,
          documentId: citation.documentId,
          documentVersionId: citation.documentVersionId,
          excerpt: citation.excerpt,
          score: citation.score,
        })),
      },
    },
    include: {
      sourceReferences: {
        where: { userId },
        select: {
          documentChunkId: true,
          documentId: true,
          documentVersionId: true,
          excerpt: true,
          score: true,
        },
      },
    },
  });

  await prisma.chatSession.updateMany({
    where: { id: sessionId, userId },
    data: {
      ...(history.length <= 1 ? { title: question.slice(0, 80) } : {}),
    },
  });

  return {
    sessionId,
    message: {
      id: assistantMessage.id,
      role: assistantMessage.role,
      content: assistantMessage.content,
      createdAt: assistantMessage.createdAt,
      citations,
    },
    citations,
  };
}
