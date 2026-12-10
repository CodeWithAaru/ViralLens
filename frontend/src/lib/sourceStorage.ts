import type { AnswerSource } from "@/lib/api";

const PREFIX = "vl:source:";

export function storeSourceForViewer(source: AnswerSource) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      `${PREFIX}${source.chunkId}`,
      JSON.stringify({
        documentId: source.documentId,
        documentTitle: source.documentTitle,
        pageNumber: source.pageNumber,
        supportingText: source.supportingText,
        sectionTitle: source.sectionTitle ?? null,
        chunkId: source.chunkId,
        evidenceQuality: source.evidenceQuality,
        evidenceQualityLabel: source.evidenceQualityLabel,
      }),
    );
  } catch {
    // Ignore quota / private mode failures
  }
}

export function loadSourceForViewer(chunkId: string): AnswerSource | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${PREFIX}${chunkId}`);
    if (!raw) return null;
    return JSON.parse(raw) as AnswerSource;
  } catch {
    return null;
  }
}

export function viewerHref(source: AnswerSource): string {
  const params = new URLSearchParams();
  if (source.pageNumber != null) params.set("page", String(source.pageNumber));
  params.set("chunkId", source.chunkId);
  const qs = params.toString();
  return `/documents/${source.documentId}${qs ? `?${qs}` : ""}`;
}
