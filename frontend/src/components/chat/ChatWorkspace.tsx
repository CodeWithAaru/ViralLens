"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import {
  ApiError,
  chatApi,
  documentsApi,
  type AnswerSource,
  type AskStage,
  type ChatSession,
  type DocumentItem,
  type Message,
} from "@/lib/api";
import { AskStatus } from "./AskStatus";
import { ChatComposer } from "./ChatComposer";
import { MessageBubble } from "./MessageBubble";
import { SessionList } from "./SessionList";
import { SourcePanel } from "./SourcePanel";

type Props = {
  sessionId?: string;
};

type SelectedCitation = {
  messageId: string;
  source: AnswerSource;
};

export function ChatWorkspace({ sessionId }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const documentIdParam = searchParams.get("documentId") || undefined;
  const documentIdsParam = searchParams.get("documentIds");

  const initialSelected = useMemo(() => {
    if (documentIdsParam) {
      return documentIdsParam.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return documentIdParam ? [documentIdParam] : [];
  }, [documentIdParam, documentIdsParam]);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [readyDocs, setReadyDocs] = useState<DocumentItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelected);
  const [selectedCitation, setSelectedCitation] = useState<SelectedCitation | null>(null);
  const [sourceOpenMobile, setSourceOpenMobile] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [askStage, setAskStage] = useState<AskStage>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds(initialSelected);
  }, [initialSelected]);

  const scopeQuery = useMemo(() => {
    if (selectedIds.length === 0) return "";
    if (selectedIds.length === 1) return `?documentId=${selectedIds[0]}`;
    return `?documentIds=${selectedIds.join(",")}`;
  }, [selectedIds]);

  const loadSessions = useCallback(async () => {
    try {
      const data = await chatApi.listSessions();
      setSessions(data.sessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load chat history");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const loadSession = useCallback(async (id: string) => {
    setLoadingMessages(true);
    setError(null);
    try {
      const data = await chatApi.getSession(id);
      setMessages(data.session.messages || []);
      setSelectedCitation(null);
    } catch (err) {
      setMessages([]);
      setError(err instanceof ApiError ? err.message : "Failed to load conversation");
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    void documentsApi
      .list()
      .then((data) => {
        const docs = (data.documents || []).filter((d) => d.status === "READY");
        setReadyDocs(docs);
      })
      .catch((err) => {
        setReadyDocs([]);
        setError(err instanceof ApiError ? err.message : "Failed to load ready documents");
      });
  }, [loadSessions]);

  useEffect(() => {
    if (sessionId) {
      void loadSession(sessionId);
    } else {
      setMessages([]);
      setSelectedCitation(null);
    }
  }, [sessionId, loadSession]);

  function toggleDocument(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function handleSelectSource(source: AnswerSource, messageId: string) {
    setSelectedCitation({ source, messageId });
    setSourceOpenMobile(true);
  }

  async function handleAsk(question: string) {
    setAskStage("retrieving");
    setError(null);
    const optimisticId = `temp-${Date.now()}`;
    const optimistic: Message = {
      id: optimisticId,
      role: "USER",
      content: question,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    const stageTimer = window.setTimeout(() => {
      setAskStage((current) => (current === "retrieving" ? "generating" : current));
    }, 400);

    try {
      const result = await chatApi.ask({
        question,
        sessionId,
        documentIds: selectedIds.length ? selectedIds : undefined,
      });

      // Apply answer + sources from the same response — never fabricate citations
      const assistantMessage: Message = {
        ...result.message,
        content: result.answer.text,
        evidenceQuality: result.answer.evidenceQuality,
        evidenceQualityLabel: result.answer.evidenceQualityLabel,
        interpretationNote: result.answer.interpretationNote,
        sources: result.sources,
        citations: result.sources,
      };

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticId),
        { ...optimistic, id: `user-${result.message.id}` },
        assistantMessage,
      ]);

      if (result.sources.length > 0) {
        setSelectedCitation({
          messageId: assistantMessage.id,
          source: result.sources[0]!,
        });
      } else {
        setSelectedCitation(null);
      }

      router.replace(`/chat/${result.sessionId}${scopeQuery}`);
      await loadSessions();
      // Soft-refresh history; keep optimistic answer if refresh fails
      void chatApi
        .getSession(result.sessionId)
        .then((data) => {
          setMessages(data.session.messages || []);
        })
        .catch(() => {
          /* keep local synchronized ask response */
        });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setError(err instanceof ApiError ? err.message : "Question failed");
    } finally {
      window.clearTimeout(stageTimer);
      setAskStage("idle");
    }
  }

  async function handleDelete(id: string) {
    try {
      await chatApi.deleteSession(id);
      if (sessionId === id) {
        router.push(`/chat${scopeQuery}`);
        setMessages([]);
        setSelectedCitation(null);
      }
      await loadSessions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete session");
    }
  }

  const scopeLabel =
    selectedIds.length === 0
      ? "Searching across all ready documents"
      : selectedIds.length === 1
        ? "Scoped to 1 selected document"
        : `Scoped to ${selectedIds.length} selected documents`;

  const asking = askStage !== "idle";

  return (
    <div className="grid h-[calc(100vh-8.5rem)] gap-4 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
      <Card className="overflow-hidden">
        {loadingSessions ? (
          <div className="flex h-full items-center justify-center gap-2 text-ink-600">
            <Spinner />
            Loading history…
          </div>
        ) : (
          <SessionList
            sessions={sessions}
            activeId={sessionId || null}
            onSelect={(id) => router.push(`/chat/${id}${scopeQuery}`)}
            onDelete={(id) => void handleDelete(id)}
            onNew={() => router.push(`/chat${scopeQuery}`)}
          />
        )}
      </Card>

      <Card className="flex min-h-[28rem] flex-col overflow-hidden">
        <div className="border-b border-ink-900/10 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-ink-950">Ask</h2>
              <p className="text-sm text-ink-600">{scopeLabel}</p>
            </div>
            <button
              type="button"
              className="text-xs font-medium text-ink-500 hover:text-ink-900 lg:hidden"
              onClick={() => setSourceOpenMobile(true)}
            >
              Sources
            </button>
          </div>
          {readyDocs.length > 0 && (
            <div className="mt-3 flex max-h-28 flex-wrap gap-2 overflow-y-auto">
              {readyDocs.map((doc) => {
                const checked = selectedIds.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className={`cursor-pointer rounded-md border px-2 py-1 text-xs ${
                      checked
                        ? "border-ink-900 bg-ink-950 text-paper"
                        : "border-ink-900/15 bg-paper-muted text-ink-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleDocument(doc.id)}
                    />
                    {doc.title}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {loadingMessages && (
            <div className="flex items-center gap-2 text-ink-600">
              <Spinner />
              Loading conversation…
            </div>
          )}

          {!loadingMessages && messages.length === 0 && !asking && (
            <EmptyState
              title="What do you want to know?"
              description="Ask about policies, summaries, dates, clauses, or any detail in your uploaded files. Every answer links back to its sources."
              className="border-0 bg-transparent py-10"
            />
          )}

          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              activeChunkId={
                selectedCitation?.messageId === message.id
                  ? selectedCitation.source.chunkId
                  : null
              }
              onSelectSource={handleSelectSource}
            />
          ))}

          <AskStatus stage={askStage} />
        </div>

        <div className="border-t border-ink-900/10 px-4 py-4">
          {error && <Alert className="mb-3">{error}</Alert>}
          <ChatComposer busy={asking} onSend={handleAsk} />
        </div>
      </Card>

      <Card className="hidden overflow-hidden lg:block">
        <SourcePanel
          source={selectedCitation?.source ?? null}
          onClose={() => setSelectedCitation(null)}
        />
      </Card>

      {sourceOpenMobile && (
        <div className="fixed inset-0 z-40 bg-ink-950/40 lg:hidden" onClick={() => setSourceOpenMobile(false)}>
          <div
            className="absolute inset-y-0 right-0 w-[min(100%,22rem)] bg-paper shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <SourcePanel
              source={selectedCitation?.source ?? null}
              onClose={() => {
                setSourceOpenMobile(false);
                setSelectedCitation(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
