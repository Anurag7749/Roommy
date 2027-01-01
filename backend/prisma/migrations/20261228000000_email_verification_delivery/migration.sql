-- AlterTable: add non-destructive email delivery tracking fields to EmailVerification
ALTER TABLE "EmailVerification"
  ADD COLUMN IF NOT EXISTS "delivery_status" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "delivery_attempted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "delivered_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "delivery_error" TEXT;
