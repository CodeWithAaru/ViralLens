export type ExtractionMethod =
  | "PDF_TEXT"
  | "DOCX"
  | "PLAIN_TEXT"
  | "OCR"
  | "TABLE"
  | "LEGACY";

export type SectionType = "paragraph" | "heading" | "table" | "list" | "unknown";

export interface ExtractedSection {
  documentId: string;
  documentVersionId: string;
  pageNumber: number | null;
  content: string;
  sectionType: SectionType;
  sectionTitle?: string | null;
  headingLevel?: number | null;
  extractionMethod: ExtractionMethod;
  metadata?: Record<string, unknown>;
}

export interface ExtractionResult {
  sections: ExtractedSection[];
  pageCount: number | null;
  warnings: string[];
  /** True when material content could not be recovered (e.g. scanned PDF without OCR). */
  incomplete: boolean;
}

export interface PreparedChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber: number | null;
  extractionMethod: ExtractionMethod;
  sectionType: SectionType | null;
  sectionTitle: string | null;
  metadata: Record<string, unknown>;
}

export class ExtractionError extends Error {
  readonly code: string;
  readonly incomplete: boolean;

  constructor(message: string, code = "EXTRACTION_FAILED", incomplete = false) {
    super(message);
    this.name = "ExtractionError";
    this.code = code;
    this.incomplete = incomplete;
  }
}
