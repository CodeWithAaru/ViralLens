import { z } from "zod";

export const EVIDENCE_QUALITIES = ["STRONG", "MODERATE", "WEAK", "INSUFFICIENT"] as const;
export type EvidenceQuality = (typeof EVIDENCE_QUALITIES)[number];

export const EVIDENCE_QUALITY_LABELS: Record<EvidenceQuality, string> = {
  STRONG: "Strong supporting evidence",
  MODERATE: "Moderate supporting evidence",
  WEAK: "Weak supporting evidence",
  INSUFFICIENT: "Insufficient evidence in uploaded documents",
};

export const llmAnswerSchema = z.object({
  answer: z.string().min(1),
  evidenceQuality: z.enum(EVIDENCE_QUALITIES),
  interpretationNote: z.string().optional().nullable(),
  sourceExcerptIds: z.array(z.number().int().positive()).default([]),
});

export type LlmStructuredAnswer = z.infer<typeof llmAnswerSchema>;

export interface AnswerSource {
  documentId: string;
  documentTitle: string;
  documentVersionId: string;
  pageNumber: number | null;
  supportingText: string;
  sectionTitle: string | null;
  chunkId: string;
  chunkIndex: number;
  evidenceQuality: EvidenceQuality;
  evidenceQualityLabel: string;
  /** Internal retrieval similarity; not exposed as confidence. */
  retrievalScore?: number;
}

export interface StructuredAnswer {
  text: string;
  evidenceQuality: EvidenceQuality;
  evidenceQualityLabel: string;
  interpretationNote?: string;
}

export interface AskResponse {
  sessionId: string;
  answer: StructuredAnswer;
  sources: Array<{
    documentId: string;
    documentTitle: string;
    pageNumber: number | null;
    supportingText: string;
    sectionTitle?: string | null;
    chunkId: string;
    evidenceQuality: EvidenceQuality;
    evidenceQualityLabel: string;
  }>;
  message: {
    id: string;
    role: string;
    content: string;
    createdAt: Date;
    evidenceQuality?: EvidenceQuality;
    evidenceQualityLabel?: string;
    interpretationNote?: string;
    citations?: AskResponse["sources"];
    sources?: AskResponse["sources"];
  };
}

/** Map retrieval similarity to a qualitative band (not a calibrated confidence). */
export function qualityFromSimilarity(
  score: number,
  weakFloor = 0.25,
): EvidenceQuality {
  if (score >= 0.75) return "STRONG";
  if (score >= 0.5) return "MODERATE";
  if (score >= weakFloor) return "WEAK";
  return "INSUFFICIENT";
}

const QUALITY_RANK: Record<EvidenceQuality, number> = {
  INSUFFICIENT: 0,
  WEAK: 1,
  MODERATE: 2,
  STRONG: 3,
};

export function minQuality(a: EvidenceQuality, b: EvidenceQuality): EvidenceQuality {
  return QUALITY_RANK[a] <= QUALITY_RANK[b] ? a : b;
}

export function maxQuality(a: EvidenceQuality, b: EvidenceQuality): EvidenceQuality {
  return QUALITY_RANK[a] >= QUALITY_RANK[b] ? a : b;
}

/** Clamp LLM-reported quality by the best available retrieval band. */
export function clampOverallQuality(
  llmQuality: EvidenceQuality,
  sources: Array<{ evidenceQuality: EvidenceQuality }>,
): EvidenceQuality {
  if (sources.length === 0) return "INSUFFICIENT";
  const best = sources.reduce(
    (acc, s) => maxQuality(acc, s.evidenceQuality),
    "INSUFFICIENT" as EvidenceQuality,
  );
  // If every source is WEAK, overall is at most MODERATE
  const allWeak = sources.every((s) => s.evidenceQuality === "WEAK");
  let capped = minQuality(llmQuality, best);
  if (allWeak && QUALITY_RANK[capped] > QUALITY_RANK.MODERATE) {
    capped = "MODERATE";
  }
  return capped;
}

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return JSON.parse(trimmed);
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return JSON.parse(fenced[1].trim());
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1));
  }
  throw new Error("No JSON object found in model response");
}

export function parseLlmAnswer(raw: string): LlmStructuredAnswer {
  const parsed = extractJsonObject(raw);
  return llmAnswerSchema.parse(parsed);
}

export const INSUFFICIENT_ANSWER_TEXT =
  "The answer cannot be found in the uploaded documents. The retrieved excerpts do not contain enough evidence to answer this question.";

export const PARSE_FALLBACK_ANSWER_TEXT =
  "A grounded structured answer could not be produced from the model output. Review the supporting excerpts below, or rephrase the question. No facts beyond the retrieved document evidence should be assumed.";
