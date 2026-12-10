"use client";

import type { DocumentItem } from "@/lib/api";
import { StatusBadge } from "./StatusBadge";

type Props = {
  documents: DocumentItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onDelete: (id: string) => void;
  onUpload: (file: File) => Promise<void>;
  uploading: boolean;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentList({
  documents,
  selectedId,
  onSelect,
  onDelete,
  onUpload,
  uploading,
}: Props) {
  return (
    <aside className="vl-panel flex h-full flex-col overflow-hidden">
      <div className="border-b border-ink-900/10 px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg text-ink-950">Documents</h2>
          <button
            type="button"
            className={`rounded-lg px-2 py-1 text-xs ${
              selectedId ? "bg-ink-100 text-ink-700" : "bg-accent/15 text-accent-deep"
            }`}
            onClick={() => onSelect(null)}
          >
            All docs
          </button>
        </div>
        <label className="vl-button-secondary mt-3 w-full cursor-pointer">
          <input
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            className="hidden"
            disabled={uploading}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) await onUpload(file);
            }}
          />
          {uploading ? "Uploading…" : "Upload document"}
        </label>
        <p className="mt-2 text-xs text-ink-500">PDF, TXT, or Markdown · private storage</p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {documents.length === 0 && (
          <p className="rounded-xl border border-dashed border-ink-900/15 px-3 py-8 text-center text-sm text-ink-500">
            No documents yet. Upload one to begin.
          </p>
        )}
        {documents.map((doc) => {
          const active = selectedId === doc.id;
          return (
            <div
              key={doc.id}
              className={`rounded-xl border px-3 py-3 transition ${
                active
                  ? "border-accent/40 bg-accent/5"
                  : "border-ink-900/10 bg-white/60 hover:border-ink-900/20"
              }`}
            >
              <button type="button" className="w-full text-left" onClick={() => onSelect(doc.id)}>
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 text-sm font-medium text-ink-950">{doc.title}</p>
                  <StatusBadge status={doc.status} />
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {doc.filename} · {formatBytes(doc.sizeBytes)}
                  {doc._count ? ` · ${doc._count.chunks} chunks` : ""}
                </p>
                {doc.errorMessage && (
                  <p className="mt-1 line-clamp-2 text-xs text-red-600">{doc.errorMessage}</p>
                )}
              </button>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  className="text-xs text-ink-500 hover:text-red-700"
                  onClick={() => onDelete(doc.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
