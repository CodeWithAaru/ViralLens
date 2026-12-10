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
  type ChatSession,
  type DocumentItem,
  type Message,
} from "@/lib/api";
import { ChatComposer } from "./ChatComposer";
import { MessageBubble } from "./MessageBubble";
import { SessionList } from "./SessionList";

type Props = {
  sessionId?: string;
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
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [asking, setAsking] = useState(false);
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
      .catch(() => setReadyDocs([]));
  }, [loadSessions]);

  useEffect(() => {
    if (sessionId) {
      void loadSession(sessionId);
    } else {
      setMessages([]);
    }
  }, [sessionId, loadSession]);

  function toggleDocument(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleAsk(question: string) {
    setAsking(true);
    setError(null);
    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      role: "USER",
      content: question,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const result = await chatApi.ask({
        question,
        sessionId,
        documentIds: selectedIds.length ? selectedIds : undefined,
      });
      router.replace(`/chat/${result.sessionId}${scopeQuery}`);
      await loadSessions();
      await loadSession(result.sessionId);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setError(err instanceof ApiError ? err.message : "Question failed");
    } finally {
      setAsking(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await chatApi.deleteSession(id);
      if (sessionId === id) {
        router.push(`/chat${scopeQuery}`);
        setMessages([]);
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
        ? `Scoped to 1 selected document`
        : `Scoped to ${selectedIds.length} selected documents`;

  return (
    <div className="grid h-[calc(100vh-8.5rem)] gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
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
          <h2 className="font-display text-lg text-ink-950">Ask</h2>
          <p className="text-sm text-ink-600">{scopeLabel}</p>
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
              description="Ask about policies, summaries, dates, clauses, or any detail in your uploaded files."
              className="border-0 bg-transparent py-10"
            />
          )}

          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {asking && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-ink-900/10 bg-white px-4 py-3 text-sm text-ink-500">
                Reading your documents…
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-ink-900/10 px-4 py-4">
          {error && <Alert className="mb-3">{error}</Alert>}
          <ChatComposer busy={asking} onSend={handleAsk} />
        </div>
      </Card>
    </div>
  );
}
