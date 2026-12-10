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

/** Clear cached citation excerpts for a deleted document. */
export function clearSourcesForDocument(documentId: string) {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const raw = sessionStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as { documentId?: string };
        if (parsed.documentId === documentId) keys.push(key);
      } catch {
        // ignore malformed
      }
    }
    for (const key of keys) sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}
