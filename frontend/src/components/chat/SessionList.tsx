"use client";

import type { ChatSession } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";

type Props = {
  sessions: ChatSession[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
};

export function SessionList({ sessions, activeId, onSelect, onDelete, onNew }: Props) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ink-900/10 p-3">
        <Button variant="accent" className="w-full" onClick={onNew}>
          New chat
        </Button>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {sessions.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-ink-500">No chat history yet</p>
        )}
        {sessions.map((session) => {
          const active = session.id === activeId;
          return (
            <div
              key={session.id}
              className={`rounded-xl border px-3 py-2.5 ${
                active
                  ? "border-accent/40 bg-accent/5"
                  : "border-transparent hover:border-ink-900/10 hover:bg-white/70"
              }`}
            >
              <button type="button" className="w-full text-left" onClick={() => onSelect(session.id)}>
                <p className="line-clamp-2 text-sm font-medium text-ink-950">{session.title}</p>
                <p className="mt-1 text-xs text-ink-500">{formatDate(session.updatedAt)}</p>
              </button>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  className="text-xs text-ink-500 hover:text-red-700"
                  onClick={() => onDelete(session.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
