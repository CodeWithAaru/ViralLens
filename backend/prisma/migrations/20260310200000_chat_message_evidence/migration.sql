-- Persist answer-level evidence quality on assistant messages for history UI
ALTER TABLE "chat_messages"
ADD COLUMN IF NOT EXISTS "evidence_quality" TEXT,
ADD COLUMN IF NOT EXISTS "interpretation_note" TEXT;
