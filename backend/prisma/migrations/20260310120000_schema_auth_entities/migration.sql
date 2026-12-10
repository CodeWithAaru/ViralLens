-- Add token version for JWT invalidation
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;

-- Create document_versions and migrate file metadata off documents
CREATE TABLE IF NOT EXISTS "document_versions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'PENDING',
    "page_count" INTEGER,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- Backfill version 1 from existing document columns (when present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'documents' AND column_name = 'storage_key'
  ) THEN
    INSERT INTO "document_versions" (
      "id", "user_id", "document_id", "version_number", "filename", "mime_type",
      "size_bytes", "storage_key", "status", "page_count", "error_message",
      "created_at", "updated_at"
    )
    SELECT
      gen_random_uuid(),
      d."user_id",
      d."id",
      1,
      d."filename",
      d."mime_type",
      d."size_bytes",
      d."storage_key",
      d."status",
      d."page_count",
      d."error_message",
      d."created_at",
      d."updated_at"
    FROM "documents" d
    WHERE NOT EXISTS (
      SELECT 1 FROM "document_versions" v WHERE v."document_id" = d."id"
    );
  END IF;
END $$;

-- Add current_version_id to documents
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "current_version_id" UUID;

UPDATE "documents" d
SET "current_version_id" = v."id"
FROM "document_versions" v
WHERE v."document_id" = d."id" AND v."version_number" = 1
  AND d."current_version_id" IS NULL;

-- Drop old document file columns if they exist
ALTER TABLE "documents" DROP COLUMN IF EXISTS "filename";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "mime_type";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "size_bytes";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "storage_key";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "status";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "page_count";
ALTER TABLE "documents" DROP COLUMN IF EXISTS "error_message";

-- Evolve document_chunks for ownership + version linkage
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "user_id" UUID;
ALTER TABLE "document_chunks" ADD COLUMN IF NOT EXISTS "document_version_id" UUID;

UPDATE "document_chunks" c
SET
  "user_id" = d."user_id",
  "document_version_id" = v."id"
FROM "documents" d
JOIN "document_versions" v ON v."document_id" = d."id" AND v."version_number" = 1
WHERE c."document_id" = d."id"
  AND (c."user_id" IS NULL OR c."document_version_id" IS NULL);

-- Fail loudly if orphan chunks remain without ownership/version
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "document_chunks"
    WHERE "user_id" IS NULL OR "document_version_id" IS NULL
  ) THEN
    RAISE EXCEPTION 'document_chunks backfill incomplete: null user_id or document_version_id';
  END IF;
END $$;

ALTER TABLE "document_chunks" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "document_chunks" ALTER COLUMN "document_version_id" SET NOT NULL;

DROP INDEX IF EXISTS "document_chunks_document_id_chunk_index_key";
CREATE UNIQUE INDEX IF NOT EXISTS "document_chunks_document_version_id_chunk_index_key"
  ON "document_chunks"("document_version_id", "chunk_index");
CREATE INDEX IF NOT EXISTS "document_chunks_user_id_idx" ON "document_chunks"("user_id");
CREATE INDEX IF NOT EXISTS "document_chunks_document_version_id_idx" ON "document_chunks"("document_version_id");

-- Rename conversations -> chat_sessions
ALTER TABLE IF EXISTS "conversations" RENAME TO "chat_sessions";
ALTER INDEX IF EXISTS "conversations_user_id_idx" RENAME TO "chat_sessions_user_id_idx";
ALTER TABLE "chat_sessions" RENAME CONSTRAINT "conversations_pkey" TO "chat_sessions_pkey";
ALTER TABLE "chat_sessions" RENAME CONSTRAINT "conversations_user_id_fkey" TO "chat_sessions_user_id_fkey";
ALTER TABLE "chat_sessions" RENAME CONSTRAINT "conversations_document_id_fkey" TO "chat_sessions_document_id_fkey";

-- Rename messages -> chat_messages and add ownership
ALTER TABLE IF EXISTS "messages" RENAME TO "chat_messages";
ALTER INDEX IF EXISTS "messages_conversation_id_idx" RENAME TO "chat_messages_chat_session_id_idx";
ALTER TABLE "chat_messages" RENAME CONSTRAINT "messages_pkey" TO "chat_messages_pkey";
ALTER TABLE "chat_messages" RENAME CONSTRAINT "messages_conversation_id_fkey" TO "chat_messages_chat_session_id_fkey";
ALTER TABLE "chat_messages" RENAME COLUMN "conversation_id" TO "chat_session_id";

ALTER TABLE "chat_messages" ADD COLUMN IF NOT EXISTS "user_id" UUID;

UPDATE "chat_messages" m
SET "user_id" = s."user_id"
FROM "chat_sessions" s
WHERE m."chat_session_id" = s."id" AND m."user_id" IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "chat_messages" WHERE "user_id" IS NULL) THEN
    RAISE EXCEPTION 'chat_messages backfill incomplete: null user_id';
  END IF;
END $$;

ALTER TABLE "chat_messages" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "chat_messages" DROP COLUMN IF EXISTS "citations";
CREATE INDEX IF NOT EXISTS "chat_messages_user_id_idx" ON "chat_messages"("user_id");

-- Source references table
CREATE TABLE IF NOT EXISTS "document_source_references" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "chat_message_id" UUID NOT NULL,
    "document_chunk_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "document_version_id" UUID NOT NULL,
    "excerpt" TEXT NOT NULL,
    "score" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_source_references_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "documents_current_version_id_key" ON "documents"("current_version_id");
CREATE UNIQUE INDEX IF NOT EXISTS "document_versions_document_id_version_number_key"
  ON "document_versions"("document_id", "version_number");
CREATE INDEX IF NOT EXISTS "document_versions_user_id_idx" ON "document_versions"("user_id");
CREATE INDEX IF NOT EXISTS "document_versions_document_id_idx" ON "document_versions"("document_id");
CREATE INDEX IF NOT EXISTS "document_versions_status_idx" ON "document_versions"("status");
CREATE INDEX IF NOT EXISTS "document_source_references_user_id_idx" ON "document_source_references"("user_id");
CREATE INDEX IF NOT EXISTS "document_source_references_chat_message_id_idx" ON "document_source_references"("chat_message_id");
CREATE INDEX IF NOT EXISTS "document_source_references_document_chunk_id_idx" ON "document_source_references"("document_chunk_id");
CREATE INDEX IF NOT EXISTS "document_source_references_document_id_idx" ON "document_source_references"("document_id");

-- Foreign keys (idempotent via DO blocks)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_versions_user_id_fkey') THEN
    ALTER TABLE "document_versions"
      ADD CONSTRAINT "document_versions_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_versions_document_id_fkey') THEN
    ALTER TABLE "document_versions"
      ADD CONSTRAINT "document_versions_document_id_fkey"
      FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_current_version_id_fkey') THEN
    ALTER TABLE "documents"
      ADD CONSTRAINT "documents_current_version_id_fkey"
      FOREIGN KEY ("current_version_id") REFERENCES "document_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_chunks_user_id_fkey') THEN
    ALTER TABLE "document_chunks"
      ADD CONSTRAINT "document_chunks_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_chunks_document_version_id_fkey') THEN
    ALTER TABLE "document_chunks"
      ADD CONSTRAINT "document_chunks_document_version_id_fkey"
      FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_user_id_fkey') THEN
    ALTER TABLE "chat_messages"
      ADD CONSTRAINT "chat_messages_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_source_references_user_id_fkey') THEN
    ALTER TABLE "document_source_references"
      ADD CONSTRAINT "document_source_references_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_source_references_chat_message_id_fkey') THEN
    ALTER TABLE "document_source_references"
      ADD CONSTRAINT "document_source_references_chat_message_id_fkey"
      FOREIGN KEY ("chat_message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_source_references_document_chunk_id_fkey') THEN
    ALTER TABLE "document_source_references"
      ADD CONSTRAINT "document_source_references_document_chunk_id_fkey"
      FOREIGN KEY ("document_chunk_id") REFERENCES "document_chunks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_source_references_document_id_fkey') THEN
    ALTER TABLE "document_source_references"
      ADD CONSTRAINT "document_source_references_document_id_fkey"
      FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_source_references_document_version_id_fkey') THEN
    ALTER TABLE "document_source_references"
      ADD CONSTRAINT "document_source_references_document_version_id_fkey"
      FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
