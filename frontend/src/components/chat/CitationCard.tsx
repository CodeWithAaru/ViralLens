"use client";

import type { AnswerSource } from "@/lib/api";

type Props = {
  citation: AnswerSource;
  active?: boolean;
  onSelect?: (citation: AnswerSource) => void;
};

export function CitationCard({ citation, active, onSelect }: Props) {
  const page =
    citation.pageNumber != null ? ` · page ${citation.pageNumber}` : "";
  const section = citation.sectionTitle ? ` · ${citation.sectionTitle}` : "";

  return (
    <button
      type="button"
      onClick={() => onSelect?.(citation)}
      className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
        active
          ? "border-ink-900 bg-ink-950 text-paper"
          : "border-ink-900/10 bg-paper-muted/60 text-ink-700 hover:border-ink-900/30"
      }`}
    >
      <p className={`font-medium ${active ? "text-paper" : "text-ink-800"}`}>
        {citation.documentTitle}
        {page}
        {section}
      </p>
      <p className={`mt-1 ${active ? "text-paper/70" : "text-ink-500"}`}>
        {citation.evidenceQualityLabel}
      </p>
      <p
        className={`mt-2 line-clamp-2 whitespace-pre-wrap leading-relaxed ${
          active ? "text-paper/80" : "text-ink-600"
        }`}
      >
        {citation.supportingText}
      </p>
    </button>
  );
}
