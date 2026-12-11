import type { ExtractedSection } from "../documents/processing/types";
import { replaceVersionChunks } from "./ChunkRepository";
import { embedAndStore } from "./EmbeddingPipeline";
import { planChunks } from "./SemanticChunker";
import type { EmbeddingPipelineDeps, RagIngestionResult, SemanticChunkerOptions } from "./types";

export interface IndexVersionInput {
  userId: string;
  documentId: string;
  documentVersionId: string;
  filename: string;
  versionNumber: number;
  sections: ExtractedSection[];
  warnings?: string[];
  incompleteExtraction?: boolean;
  pageCount?: number | null;
  chunkerOptions?: SemanticChunkerOptions;
  embeddingDeps?: EmbeddingPipelineDeps;
}

/**
 * Reusable RAG ingestion: plan chunks → replace version indexes → embed with retries.
 */
export async function indexExtractedSections(
  input: IndexVersionInput,
): Promise<RagIngestionResult> {
  const warnings = input.warnings ?? [];
  const planned = planChunks(input.sections, input.chunkerOptions);

  if (planned.length === 0) {
    return {
      chunks: [],
      embeddedCount: 0,
      failedChunkIds: [],
      errors: ["No text chunks could be produced"],
      incompleteExtraction: input.incompleteExtraction ?? false,
      warnings,
      pageCount: input.pageCount ?? null,
    };
  }

  const chunks = await replaceVersionChunks({
    userId: input.userId,
    documentId: input.documentId,
    documentVersionId: input.documentVersionId,
    filename: input.filename,
    versionNumber: input.versionNumber,
    chunks: planned,
    warnings,
  });

  const embedResult = await embedAndStore(
    chunks.map((c, idx) => {
      const sectionTitle = planned[idx]?.sectionTitle;
      return {
        chunkId: c.chunkId,
        content: sectionTitle ? `${sectionTitle}\n\n${c.content}` : c.content,
      };
    }),
    {},
    input.embeddingDeps,
  );

  return {
    chunks,
    embeddedCount: embedResult.embeddedCount,
    failedChunkIds: embedResult.failedChunkIds,
    errors: embedResult.errors,
    incompleteExtraction: input.incompleteExtraction ?? false,
    warnings,
    pageCount: input.pageCount ?? null,
  };
}

export function isFullyIndexed(result: RagIngestionResult): boolean {
  return (
    result.chunks.length > 0 &&
    result.embeddedCount === result.chunks.length &&
    result.failedChunkIds.length === 0 &&
    !result.incompleteExtraction
  );
}
