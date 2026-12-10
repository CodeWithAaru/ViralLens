-- Track storage objects that failed cleanup after document deletion
CREATE TABLE IF NOT EXISTS "orphan_storage_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storage_key" TEXT NOT NULL,
    "user_id" UUID,
    "document_id" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orphan_storage_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "orphan_storage_keys_storage_key_key"
ON "orphan_storage_keys"("storage_key");

CREATE INDEX IF NOT EXISTS "orphan_storage_keys_created_at_idx"
ON "orphan_storage_keys"("created_at");
