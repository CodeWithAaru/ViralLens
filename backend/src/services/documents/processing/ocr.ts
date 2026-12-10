import { env } from "../../../config/env";
import { ExtractionError } from "./types";

export interface OcrPageInput {
  pageNumber: number;
  /** Raw image bytes (png/jpeg) when a renderer is available */
  image?: Buffer;
  /** Optional pre-rendered text fallback */
  hint?: string;
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
}

export interface OcrProvider {
  readonly name: string;
  extractPages(pages: OcrPageInput[]): Promise<OcrPageResult[]>;
}

/**
 * Default OCR provider is intentionally a clear no-op failure.
 * Enable OCR_ENABLED and implement/swap a real provider (e.g. tesseract.js)
 * for scanned PDF support.
 */
class DisabledOcrProvider implements OcrProvider {
  readonly name = "disabled";

  async extractPages(_pages: OcrPageInput[]): Promise<OcrPageResult[]> {
    throw new ExtractionError(
      "This PDF appears to be scanned or image-only. OCR is disabled. Set OCR_ENABLED=true and configure OCR_PROVIDER to process scanned documents.",
      "OCR_REQUIRED",
      true,
    );
  }
}

class UnsupportedOcrProvider implements OcrProvider {
  readonly name: string;

  constructor(name: string) {
    this.name = name;
  }

  async extractPages(_pages: OcrPageInput[]): Promise<OcrPageResult[]> {
    throw new ExtractionError(
      `OCR provider "${this.name}" is not installed in this build. Scanned PDFs cannot be processed.`,
      "OCR_UNAVAILABLE",
      true,
    );
  }
}

let ocrInstance: OcrProvider | null = null;

export function getOcrProvider(): OcrProvider {
  if (ocrInstance) return ocrInstance;

  if (!env.OCR_ENABLED) {
    ocrInstance = new DisabledOcrProvider();
    return ocrInstance;
  }

  // Extension point: swap in tesseract.js or a cloud OCR adapter here.
  ocrInstance = new UnsupportedOcrProvider(env.OCR_PROVIDER);
  return ocrInstance;
}

export function isOcrEnabled(): boolean {
  return env.OCR_ENABLED;
}
