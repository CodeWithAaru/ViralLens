import { MessageRole } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, ValidationError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { getLlmProvider } from "../ai";
import type { LlmProvider } from "../ai/types";
import { retrieve } from "../retrieval";
import type { RetrievalResult } from "../retrieval";
import { buildAnswerSystemPrompt } from "./answerPrompt";
import {
  EVIDENCE_QUALITY_LABELS,
  INSUFFICIENT_ANSWER_TEXT,
  PARSE_FALLBACK_ANSWER_TEXT,
  clampOverallQuality,
  parseLlmAnswer,
  type AnswerSource,
  type AskResponse,
  type EvidenceQuality,
  type StructuredAnswer,
} from "./answerTypes";
import { chunksToSources, publicSources, selectSourcesByExcerptIds } from "./evidence";

export const askSchema = z.object({
  question: z.string().min(1).max(4000),
  documentIds: z.array(z.string().uuid()).max(50).optional(),
  documentId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
});

export const createSessionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  documentId: z.string().uuid().optional(),
});

export type AskDeps = {
  retrieve?: typeof retrieve;
  getLlm?: () => LlmProvider;
};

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

export function resolveDocumentIds(input: {
  documentId?: string;
  documentIds?: string[];
}): string[] {
  const merged = [...(input.documentIds ?? []), ...(input.documentId ? [input.documentId] : [])];
  return [...new Set(merged.filter(Boolean))];
}

function toStructuredAnswer(
  text: string,
  evidenceQuality: EvidenceQuality,
  interpretationNote?: string | null,
): StructuredAnswer {
  return {
    text,
    evidenceQuality,
    evidenceQualityLabel: EVIDENCE_QUALITY_LABELS[evidenceQuality],
    ...(interpretationNote ? { interpretationNote } : {}),
  };
}

function buildInsufficientAnswer(): StructuredAnswer {
  return toStructuredAnswer(INSUFFICIENT_ANSWER_TEXT, "INSUFFICIENT");
}

function buildParseFallbackAnswer(sources: AnswerSource[]): StructuredAnswer {
  const quality = sources.length === 0 ? "INSUFFICIENT" : "WEAK";
  return toStructuredAnswer(PARSE_FALLBACK_ANSWER_TEXT, quality);
}

async function persistAssistant(
  userId: string,
  sessionId: string,
  answer: StructuredAnswer,
  sources: AnswerSource[],
) {
  return prisma.chatMessage.create({
    data: {
      userId,
      chatSessionId: sessionId,
      role: MessageRole.ASSISTANT,
      content: answer.text,
      evidenceQuality: answer.evidenceQuality,
      interpretationNote: answer.interpretationNote ?? null,
      sourceReferences: {
        create: sources.map((source) => ({
          userId,
          documentChunkId: source.chunkId,
          documentId: source.documentId,
          documentVersionId: source.documentVersionId,
          excerpt: source.supportingText,
          pageNumber: source.pageNumber,
          evidenceQuality: source.evidenceQuality,
          score: source.retrievalScore ?? null,
        })),
      },
    },
  });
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
              pageNumber: true,
              evidenceQuality: true,
              document: { select: { title: true } },
              documentChunk: { select: { chunkIndex: true, sectionTitle: true } },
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
    messages: session.messages.map((message) => {
      const sources = message.sourceReferences.map((ref) => {
        const evidenceQuality = (ref.evidenceQuality as EvidenceQuality) || "MODERATE";
        return {
          documentId: ref.documentId,
          documentTitle: ref.document.title,
          pageNumber: ref.pageNumber,
          supportingText: ref.excerpt,
          sectionTitle: ref.documentChunk.sectionTitle,
          chunkId: ref.documentChunkId,
          evidenceQuality,
          evidenceQualityLabel:
            EVIDENCE_QUALITY_LABELS[evidenceQuality] ?? EVIDENCE_QUALITY_LABELS.MODERATE,
        };
      });
      const evidenceQuality = message.evidenceQuality as EvidenceQuality | null;
      return {
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        evidenceQuality: evidenceQuality ?? undefined,
        evidenceQualityLabel: evidenceQuality
          ? EVIDENCE_QUALITY_LABELS[evidenceQuality]
          : undefined,
        interpretationNote: message.interpretationNote ?? undefined,
        citations: sources,
        sources,
      };
    }),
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

export async function askQuestion(
  userId: string,
  input: z.infer<typeof askSchema>,
  deps: AskDeps = {},
): Promise<AskResponse> {
  const question = input.question.trim();
  if (!question) throw new ValidationError("Question is required");

  const documentIds = resolveDocumentIds(input);
  for (const documentId of documentIds) {
    await assertDocumentAccess(userId, documentId);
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
        documentId: documentIds[0],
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

  const runRetrieve = deps.retrieve ?? retrieve;
  const retrieval: RetrievalResult = await runRetrieve({
    userId,
    question,
    documentIds: documentIds.length ? documentIds : undefined,
  });

  let sources = chunksToSources(retrieval.chunks);
  let answer: StructuredAnswer;

  if (sources.length === 0) {
    answer = buildInsufficientAnswer();
  } else {
    const history = await prisma.chatMessage.findMany({
      where: { chatSessionId: sessionId, userId },
      orderBy: { createdAt: "asc" },
      take: 12,
    });

    const llm = (deps.getLlm ?? getLlmProvider)();
    let raw: string;
    try {
      raw = await llm.complete({
        messages: [
          { role: "system", content: buildAnswerSystemPrompt(sources) },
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
    } catch (err) {
      // USER message already saved; surface provider error without inventing an answer
      throw err;
    }

    try {
      const parsed = parseLlmAnswer(raw);
      sources = selectSourcesByExcerptIds(sources, parsed.sourceExcerptIds);
      const evidenceQuality = clampOverallQuality(parsed.evidenceQuality, sources);
      answer = toStructuredAnswer(
        parsed.answer.trim() || INSUFFICIENT_ANSWER_TEXT,
        evidenceQuality,
        parsed.interpretationNote,
      );
      if (evidenceQuality === "INSUFFICIENT" && !parsed.answer.trim()) {
        answer = buildInsufficientAnswer();
      }
    } catch {
      answer = buildParseFallbackAnswer(sources);
    }
  }

  const assistantMessage = await persistAssistant(userId, sessionId, answer, sources);

  const messageCount = await prisma.chatMessage.count({
    where: { chatSessionId: sessionId, userId },
  });
  if (messageCount <= 2) {
    await prisma.chatSession.updateMany({
      where: { id: sessionId, userId },
      data: { title: question.slice(0, 80) },
    });
  }

  const publicSrc = publicSources(sources);

  return {
    sessionId,
    answer,
    sources: publicSrc,
    message: {
      id: assistantMessage.id,
      role: assistantMessage.role,
      content: assistantMessage.content,
      createdAt: assistantMessage.createdAt,
      evidenceQuality: answer.evidenceQuality,
      evidenceQualityLabel: answer.evidenceQualityLabel,
      interpretationNote: answer.interpretationNote,
      citations: publicSrc,
      sources: publicSrc,
    },
  };
}
