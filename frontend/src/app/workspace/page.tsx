"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChatPanel } from "@/components/ChatPanel";
import { DocumentList } from "@/components/DocumentList";
import { api, ApiError, type Conversation, type DocumentItem, type Message } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function WorkspacePage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  const loadDocuments = useCallback(async () => {
    const data = await api<{ documents: DocumentItem[] }>("/api/documents");
    setDocuments(data.documents);
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadDocuments().catch((err) => {
      setError(err instanceof ApiError ? err.message : "Failed to load documents");
    });
  }, [user, loadDocuments]);

  useEffect(() => {
    if (!user) return;
    const hasPending = documents.some(
      (d) => d.status === "PENDING" || d.status === "PROCESSING",
    );
    if (!hasPending) return;
    const timer = setInterval(() => {
      void loadDocuments().catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [user, documents, loadDocuments]);

  const selectedDocument = useMemo(
    () => documents.find((d) => d.id === selectedDocumentId) || null,
    [documents, selectedDocumentId],
  );

  async function handleUpload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await api("/api/documents", { method: "POST", formData });
      await loadDocuments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api(`/api/documents/${id}`, { method: "DELETE" });
      if (selectedDocumentId === id) {
        setSelectedDocumentId(null);
        setConversationId(null);
        setMessages([]);
      }
      await loadDocuments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
    }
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
      const result = await api<{
        conversationId: string;
        message: Message;
        citations: unknown;
      }>("/api/chat/ask", {
        method: "POST",
        json: {
          question,
          documentId: selectedDocumentId || undefined,
          conversationId: conversationId || undefined,
        },
      });

      setConversationId(result.conversationId);
      const conversation = await api<{ conversation: Conversation }>(
        `/api/chat/conversations/${result.conversationId}`,
      );
      setMessages(conversation.conversation.messages || []);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setError(err instanceof ApiError ? err.message : "Question failed");
    } finally {
      setAsking(false);
    }
  }

  function handleSelectDocument(id: string | null) {
    setSelectedDocumentId(id);
    setConversationId(null);
    setMessages([]);
    setError(null);
  }

  if (loading || !user) {
    return (
      <main className="vl-shell flex min-h-screen items-center justify-center text-ink-600">
        Loading workspace…
      </main>
    );
  }

  return (
    <main className="vl-shell min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-4 md:px-6 md:py-6">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/" className="font-display text-2xl text-ink-950">
              ViralLens
            </Link>
            <p className="text-sm text-ink-600">
              Signed in as {user.name || user.email}
            </p>
          </div>
          <button
            type="button"
            className="vl-button-secondary"
            onClick={() => {
              logout();
              router.replace("/");
            }}
          >
            Sign out
          </button>
        </header>

        <div className="grid flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <DocumentList
            documents={documents}
            selectedId={selectedDocumentId}
            onSelect={handleSelectDocument}
            onDelete={handleDelete}
            onUpload={handleUpload}
            uploading={uploading}
          />
          <ChatPanel
            messages={messages}
            selectedDocumentTitle={selectedDocument?.title || null}
            busy={asking}
            error={error}
            onAsk={handleAsk}
          />
        </div>
      </div>
    </main>
  );
}
