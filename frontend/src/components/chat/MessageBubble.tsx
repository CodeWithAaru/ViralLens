import type { Citation, Message } from "@/lib/api";
import { CitationCard } from "./CitationCard";

export function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "USER";
  const citations = (message.citations || []) as Citation[];

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? "bg-ink-950 text-paper"
            : "border border-ink-900/10 bg-white text-ink-900"
        }`}
      >
        <p className="whitespace-pre-wrap">{message.content}</p>
        {!isUser && citations.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Sources</p>
            {citations.map((citation) => (
              <CitationCard key={`${citation.chunkId}-${citation.chunkIndex}`} citation={citation} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
