import type { AnswerSource, Citation } from "@/lib/api";

type SourceLike = AnswerSource | Citation;

export function CitationCard({ citation }: { citation: SourceLike }) {
  const page =
    citation.pageNumber != null ? ` · page ${citation.pageNumber}` : "";
  const section = citation.sectionTitle ? ` · ${citation.sectionTitle}` : "";

  return (
    <details className="rounded-lg border border-ink-900/10 bg-paper-muted/60 px-3 py-2 text-xs text-ink-700">
      <summary className="cursor-pointer font-medium text-ink-800">
        {citation.documentTitle}
        {page}
        {section}
        <span className="ml-2 font-normal text-ink-500">
          {citation.evidenceQualityLabel}
        </span>
      </summary>
      <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-600">
        {citation.supportingText}
      </p>
    </details>
  );
}
