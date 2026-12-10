"use client";

import { useState } from "react";
import type { AnswerSource, Message } from "@/lib/api";
import { CitationCard } from "./CitationCard";

type Props = {
  message: Message;
  activeChunkId?: string | null;
  onSelectSource?: (source: AnswerSource, messageId: string) => void;
};

function messageSources(message: Message): AnswerSource[] {
  const list = message.sources || message.citations || [];
  // Only server-provided sources — never fabricate
  return list.filter((s) => Boolean(s?.chunkId && s?.documentId && s?.supportingText));
}

export function MessageBubble({ message, activeChunkId, onSelectSource }: Props) {
  const isUser = message.role === "USER";
  const sources = messageSources(message);
  const [copied, setCopied] = useState(false);
  const isInsufficient =
    message.evidenceQuality === "INSUFFICIENT" ||
    (!isUser && sources.length === 0 && message.evidenceQuality !== undefined);

  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? "bg-ink-950 text-paper"
            : "border border-ink-900/10 bg-white text-ink-900"
        }`}
      >
        {!isUser && (
          <div className="mb-2 flex items-center justify-between gap-2">
            {message.evidenceQualityLabel ? (
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink-500">
                {message.evidenceQualityLabel}
              </span>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => void copyAnswer()}
              className="text-[11px] font-medium text-ink-500 hover:text-ink-900"
            >
              {copied ? "Copied" : "Copy answer"}
            </button>
          </div>
        )}

        {isInsufficient ? (
          <div className="rounded-lg border border-amber-900/20 bg-amber-50/80 px-3 py-2 text-ink-800">
            <p className="text-xs font-medium uppercase tracking-wide text-amber-900/70">
              No matching evidence
            </p>
            <p className="mt-1 whitespace-pre-wrap">{message.content}</p>
          </div>
        ) : (
          <p className="whitespace-pre-wrap">{message.content}</p>
        )}

        {!isUser && message.interpretationNote && (
          <p className="mt-2 border-t border-ink-900/10 pt-2 text-xs text-ink-500">
            <span className="font-medium text-ink-600">Interpretation: </span>
            {message.interpretationNote}
          </p>
        )}

        {!isUser && sources.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">
              Sources — click to verify
            </p>
            {sources.map((source) => (
              <CitationCard
                key={source.chunkId}
                citation={source}
                active={activeChunkId === source.chunkId}
                onSelect={(s) => onSelectSource?.(s, message.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
