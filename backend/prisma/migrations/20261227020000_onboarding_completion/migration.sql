-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "onboarding_completed_at" TIMESTAMP(3),
ADD COLUMN     "show_avatar" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "visibility" SET DEFAULT 'HIDDEN';


-- Backfill existing complete active profiles so current users are not forced back into onboarding.
UPDATE "UserProfile" up
SET "onboarding_completed_at" = COALESCE(up."onboarding_completed_at", NOW())
FROM "User" u
WHERE u."id" = up."user_id"
  AND u."status" IN ('ACTIVE', 'PAUSED')
  AND up."display_name" IS NOT NULL
  AND LENGTH(BTRIM(up."display_name")) >= 2
  AND up."visibility" = 'PUBLIC';
