"use client";

import Link from "next/link";
import type { AnswerSource } from "@/lib/api";
import { storeSourceForViewer, viewerHref } from "@/lib/sourceStorage";

type Props = {
  source: AnswerSource | null;
  onClose: () => void;
};

export function SourcePanel({ source, onClose }: Props) {
  if (!source) {
    return (
      <aside className="flex h-full flex-col border-l border-ink-900/10 bg-paper-muted/40 p-5">
        <h3 className="font-display text-base text-ink-950">Source</h3>
        <p className="mt-3 text-sm leading-relaxed text-ink-600">
          Select a citation to verify this answer against its original source.
        </p>
      </aside>
    );
  }

  function openDocument() {
    storeSourceForViewer(source!);
  }

  return (
    <aside className="flex h-full flex-col border-l border-ink-900/10 bg-paper-muted/40">
      <div className="flex items-start justify-between gap-2 border-b border-ink-900/10 px-5 py-4">
        <div>
          <h3 className="font-display text-base text-ink-950">Source</h3>
          <p className="mt-1 text-xs text-ink-500">{source.evidenceQualityLabel}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium text-ink-500 hover:text-ink-900"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-500">Document</p>
          <p className="mt-1 font-medium text-ink-950">{source.documentTitle}</p>
        </div>
        {source.pageNumber != null && (
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-500">Page</p>
            <p className="mt-1 font-medium text-ink-950">{source.pageNumber}</p>
          </div>
        )}
        {source.sectionTitle && (
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-500">Section</p>
            <p className="mt-1 font-medium text-ink-950">{source.sectionTitle}</p>
          </div>
        )}
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-500">Supporting text</p>
          <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-700">
            {source.supportingText}
          </p>
        </div>
      </div>

      <div className="border-t border-ink-900/10 px-5 py-4">
        <Link
          href={viewerHref(source)}
          onClick={openDocument}
          className="vl-button-accent flex w-full items-center justify-center"
        >
          Open document
          {source.pageNumber != null ? ` · page ${source.pageNumber}` : ""}
        </Link>
      </div>
    </aside>
  );
}
