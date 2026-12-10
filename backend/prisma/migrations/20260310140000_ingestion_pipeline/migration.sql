-- AlterEnum: DocumentStatus
ALTER TYPE "document_status" ADD VALUE IF NOT EXISTS 'PARTIAL';

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "extraction_method" AS ENUM ('PDF_TEXT', 'DOCX', 'PLAIN_TEXT', 'OCR', 'TABLE', 'LEGACY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "section_type" AS ENUM ('paragraph', 'heading', 'table', 'list', 'unknown');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable document_chunks
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "page_number" INTEGER;
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "extraction_method" "extraction_method" NOT NULL DEFAULT 'LEGACY';
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "section_type" "section_type";
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "section_title" TEXT;

CREATE INDEX IF NOT EXISTS "document_chunks_page_number_idx" ON "document_chunks"("page_number");
