-- CreateEnum
CREATE TYPE "LivenessStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'PASSED', 'RETRY_REQUIRED', 'REVIEW_REQUIRED', 'EXPIRED', 'FAILED');

-- CreateTable
CREATE TABLE "LivenessChallenge" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "nonce_hash" TEXT NOT NULL,
    "sequence" TEXT[],
    "status" "LivenessStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "summary" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LivenessChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LivenessChallenge_nonce_hash_key" ON "LivenessChallenge"("nonce_hash");

-- CreateIndex
CREATE INDEX "LivenessChallenge_user_id_status_idx" ON "LivenessChallenge"("user_id", "status");

-- CreateIndex
CREATE INDEX "LivenessChallenge_status_expires_at_idx" ON "LivenessChallenge"("status", "expires_at");

-- AddForeignKey
ALTER TABLE "LivenessChallenge" ADD CONSTRAINT "LivenessChallenge_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

