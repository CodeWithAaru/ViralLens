import { MessageRole, Prisma } from "@prisma/client";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getEmbeddingProvider, getLlmProvider } from "../ai";
import { searchSimilarChunks } from "../documents/vectorStore";

export const askSchema = z.object({
  question: z.string().min(1).max(4000),
  documentId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
});

export const createConversationSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  documentId: z.string().uuid().optional(),
});

interface Citation {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  excerpt: string;
  score: number;
}

async function assertDocumentAccess(userId: string, documentId: string) {
  const doc = await prisma.document.findUnique({ where: { id: documentId } });
  if (!doc) throw new NotFoundError("Document not found");
  if (doc.userId !== userId) throw new ForbiddenError("Access denied");
  if (doc.status !== "READY") {
    throw new ValidationError("Document is not ready for questions yet", {
      status: doc.status,
    });
  }
  return doc;
}

export async function listConversations(userId: string) {
  return prisma.conversation.findMany({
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
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { content: true, role: true, createdAt: true },
      },
    },
  });
}

export async function getConversation(userId: string, conversationId: string) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      document: { select: { id: true, title: true, status: true } },
    },
  });

  if (!conversation) throw new NotFoundError("Conversation not found");
  if (conversation.userId !== userId) throw new ForbiddenError("Access denied");
  return conversation;
}

export async function createConversation(
  userId: string,
  input: z.infer<typeof createConversationSchema>,
) {
  if (input.documentId) {
    await assertDocumentAccess(userId, input.documentId);
  }

  return prisma.conversation.create({
    data: {
      userId,
      documentId: input.documentId,
      title: input.title?.trim() || "New conversation",
    },
  });
}

export async function deleteConversation(userId: string, conversationId: string) {
  const conversation = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw new NotFoundError("Conversation not found");
  if (conversation.userId !== userId) throw new ForbiddenError("Access denied");
  await prisma.conversation.delete({ where: { id: conversationId } });
}

function buildSystemPrompt(citations: Citation[]): string {
  const contextBlocks = citations
    .map(
      (c, i) =>
        `[Excerpt ${i + 1}] (document: "${c.documentTitle}", chunk ${c.chunkIndex})\n${c.excerpt}`,
    )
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

  let conversationId = input.conversationId;
  if (conversationId) {
    const existing = await prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!existing) throw new NotFoundError("Conversation not found");
    if (existing.userId !== userId) throw new ForbiddenError("Access denied");
  } else {
    const created = await prisma.conversation.create({
      data: {
        userId,
        documentId: input.documentId,
        title: question.slice(0, 80),
      },
    });
    conversationId = created.id;
  }

  await prisma.message.create({
    data: {
      conversationId,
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
    documentTitle: chunk.documentTitle,
    chunkIndex: chunk.chunkIndex,
    excerpt: chunk.content.slice(0, 600),
    score: 1 - Number(chunk.distance),
  }));

  const history = await prisma.message.findMany({
    where: { conversationId },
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

  const assistantMessage = await prisma.message.create({
    data: {
      conversationId,
      role: MessageRole.ASSISTANT,
      content: answer,
      citations: citations as unknown as Prisma.InputJsonValue,
    },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      ...(history.length <= 1 ? { title: question.slice(0, 80) } : {}),
    },
  });

  return {
    conversationId,
    message: assistantMessage,
    citations,
  };
}
