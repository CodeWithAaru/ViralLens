"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { Citation, Message } from "@/lib/api";

type Props = {
  messages: Message[];
  selectedDocumentTitle: string | null;
  busy: boolean;
  error: string | null;
  onAsk: (question: string) => Promise<void>;
};

function CitationCard({ citation }: { citation: Citation }) {
  return (
    <details className="rounded-lg border border-ink-900/10 bg-paper-muted/60 px-3 py-2 text-xs text-ink-700">
      <summary className="cursor-pointer font-medium text-ink-800">
        {citation.documentTitle} · excerpt {citation.chunkIndex + 1}
      </summary>
      <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-600">{citation.excerpt}</p>
    </details>
  );
}

export function ChatPanel({
  messages,
  selectedDocumentTitle,
  busy,
  error,
  onAsk,
}: Props) {
  const [question, setQuestion] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setQuestion("");
    await onAsk(q);
  }

  return (
    <section className="vl-panel flex h-full min-h-[32rem] flex-col overflow-hidden">
      <div className="border-b border-ink-900/10 px-5 py-4">
        <h2 className="font-display text-lg text-ink-950">Ask</h2>
        <p className="text-sm text-ink-600">
          {selectedDocumentTitle
            ? `Scoped to “${selectedDocumentTitle}”`
            : "Searching across all ready documents"}
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {messages.length === 0 && !busy && (
          <div className="rounded-2xl border border-dashed border-ink-900/15 bg-paper-muted/40 px-5 py-10 text-center">
            <p className="font-display text-xl text-ink-900">What do you want to know?</p>
            <p className="mt-2 text-sm text-ink-600">
              Ask about policies, summaries, dates, clauses, or any detail in your uploaded files.
            </p>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === "USER";
          const citations = (message.citations || []) as Citation[];
          return (
            <div
              key={message.id}
              className={`flex ${isUser ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? "bg-ink-950 text-paper"
                    : "border border-ink-900/10 bg-white/80 text-ink-900"
                }`}
              >
                <p className="whitespace-pre-wrap">{message.content}</p>
                {!isUser && citations.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-500">
                      Sources
                    </p>
                    {citations.map((c) => (
                      <CitationCard key={c.chunkId} citation={c} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-ink-900/10 bg-white/80 px-4 py-3 text-sm text-ink-500">
              Reading your documents…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-ink-900/10 px-4 py-4">
        {error && (
          <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <form className="flex gap-2" onSubmit={handleSubmit}>
          <input
            className="vl-input"
            placeholder="Ask a question about your documents…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
          />
          <button className="vl-button-accent shrink-0" type="submit" disabled={busy || !question.trim()}>
            Ask
          </button>
        </form>
      </div>
    </section>
  );
}
