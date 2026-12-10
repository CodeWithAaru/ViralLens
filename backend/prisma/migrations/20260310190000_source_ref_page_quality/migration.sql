-- Persist page and qualitative evidence labels on chat source references
ALTER TABLE "document_source_references"
ADD COLUMN IF NOT EXISTS "page_number" INTEGER,
ADD COLUMN IF NOT EXISTS "evidence_quality" TEXT;
