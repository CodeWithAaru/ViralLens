export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentVersionId: string;
  content: string;
  score: number;
  distance: number;
  pageNumber: number | null;
  chunkIndex: number;
  documentTitle: string;
  sectionType: string | null;
  sectionTitle: string | null;
  extractionMethod: string | null;
  metadata: Record<string, unknown> | null;
}

export interface RetrieveInput {
  userId: string;
  question: string;
  documentId?: string;
  documentIds?: string[];
  topK?: number;
  similarityThreshold?: number;
  metadataFilter?: Record<string, unknown>;
  currentVersionOnly?: boolean;
  hybrid?: boolean;
}

export interface RetrievalResult {
  queryEmbedding: number[];
  chunks: RetrievedChunk[];
}

export interface VectorHit {
  chunkId: string;
  documentId: string;
  documentVersionId: string;
  content: string;
  distance: number;
  pageNumber: number | null;
  chunkIndex: number;
  documentTitle: string;
  sectionType: string | null;
  sectionTitle: string | null;
  extractionMethod: string | null;
  metadata: Record<string, unknown> | null;
}

export type QueryVectorsFn = (args: {
  userId: string;
  embedding: number[];
  documentIds?: string[];
  limit: number;
  maxDistance: number;
  currentVersionOnly: boolean;
  metadataFilter?: Record<string, unknown>;
}) => Promise<VectorHit[]>;

export type QueryKeywordsFn = (args: {
  userId: string;
  question: string;
  documentIds?: string[];
  limit: number;
  currentVersionOnly: boolean;
}) => Promise<VectorHit[]>;

export type EmbedQuestionFn = (question: string) => Promise<number[]>;

export interface RetrievalDeps {
  embedQuestion?: EmbedQuestionFn;
  queryVectors?: QueryVectorsFn;
  queryKeywords?: QueryKeywordsFn;
  assertDocumentAccess?: (userId: string, documentId: string) => Promise<void>;
}
