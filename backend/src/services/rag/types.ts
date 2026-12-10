import type {
  ExtractionMethod,
  ExtractedSection,
  SectionType,
} from "../documents/processing/types";

export type { ExtractedSection, ExtractionMethod, SectionType };

/** In-memory chunk prior to persistence */
export interface PlannedChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber: number | null;
  extractionMethod: ExtractionMethod;
  sectionType: SectionType | null;
  sectionTitle: string | null;
  metadata: Record<string, unknown>;
}

/** Persisted chunk contract for the embedding pipeline */
export interface RagChunk {
  chunkId: string;
  userId: string;
  documentId: string;
  documentVersionId: string;
  content: string;
  pageNumber: number | null;
  chunkIndex: number;
  metadata: Record<string, unknown>;
  embedding?: number[] | null;
}

export interface SemanticChunkerOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

export interface EmbeddingPipelineOptions {
  batchSize?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  failFast?: boolean;
}

export interface EmbeddingPipelineResult {
  embeddedCount: number;
  failedChunkIds: string[];
  errors: string[];
}

export type EmbedUpsertFn = (chunkId: string, embedding: number[]) => Promise<void>;

export interface EmbeddingPipelineDeps {
  provider?: import("../ai/types").EmbeddingProvider;
  upsert?: EmbedUpsertFn;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface RagIngestionResult {
  chunks: RagChunk[];
  embeddedCount: number;
  failedChunkIds: string[];
  errors: string[];
  incompleteExtraction: boolean;
  warnings: string[];
  pageCount: number | null;
}
