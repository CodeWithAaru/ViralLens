import type { Citation } from "@/lib/api";

export function CitationCard({ citation }: { citation: Citation }) {
  return (
    <details className="rounded-lg border border-ink-900/10 bg-paper-muted/60 px-3 py-2 text-xs text-ink-700">
      <summary className="cursor-pointer font-medium text-ink-800">
        {citation.documentTitle} · excerpt {citation.chunkIndex + 1}
      </summary>
      <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-600">{citation.excerpt}</p>
    </details>
  );
}
