-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "public"."AccountStatus" AS ENUM ('ACTIVE', 'PAUSED', 'DELETED');

-- CreateEnum
CREATE TYPE "public"."ConnectionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "public"."ContactConsentStatus" AS ENUM ('GRANTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "public"."ContactFieldType" AS ENUM ('EMAIL', 'PHONE');

-- CreateEnum
CREATE TYPE "public"."ConversationStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "public"."GroupMemberRole" AS ENUM ('OWNER', 'MEMBER');

-- CreateEnum
CREATE TYPE "public"."GroupMemberStatus" AS ENUM ('INVITED', 'ACTIVE', 'DECLINED', 'LEFT');

-- CreateEnum
CREATE TYPE "public"."GroupStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "public"."MessageModerationStatus" AS ENUM ('VISIBLE', 'FLAGGED', 'REMOVED');

-- CreateEnum
CREATE TYPE "public"."PreferenceLevel" AS ENUM ('MUST', 'PREFERRED', 'FLEXIBLE');

-- CreateEnum
CREATE TYPE "public"."ProfileVisibility" AS ENUM ('PUBLIC', 'PRIVATE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "public"."ReportStatus" AS ENUM ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "public"."ReportTargetType" AS ENUM ('USER', 'MESSAGE', 'GROUP');

-- CreateEnum
CREATE TYPE "public"."ScheduleVisibility" AS ENUM ('SUMMARY', 'CONNECTIONS', 'HIDDEN');

-- CreateEnum
CREATE TYPE "public"."UserRole" AS ENUM ('USER', 'MODERATOR', 'ADMIN');

-- CreateTable
CREATE TABLE "public"."AuditLog" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "outcome" TEXT NOT NULL,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Block" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BudgetPreference" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "min_monthly" DECIMAL(12,2),
    "max_monthly" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "period" TEXT NOT NULL DEFAULT 'MONTHLY',
    "expense_assumptions" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ConnectionRequest" (
    "id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "status" "public"."ConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "ConnectionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ConsentRecord" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "notice_version" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ContactShare" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "field_type" "public"."ContactFieldType" NOT NULL,
    "consent_status" "public"."ContactConsentStatus" NOT NULL,
    "consented_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "ContactShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Conversation" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "status" "public"."ConversationStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMP(3),

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ConversationMember" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMP(3),
    "last_read_at" TIMESTAMP(3),

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Group" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "city_id" TEXT,
    "area_id" TEXT,
    "budget_min" DECIMAL(12,2),
    "budget_max" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "move_window_start" TIMESTAMP(3),
    "move_window_end" TIMESTAMP(3),
    "max_members" INTEGER NOT NULL DEFAULT 4,
    "status" "public"."GroupStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."GroupMember" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "public"."GroupMemberRole" NOT NULL DEFAULT 'MEMBER',
    "status" "public"."GroupMemberStatus" NOT NULL DEFAULT 'INVITED',
    "joined_at" TIMESTAMP(3),
    "left_at" TIMESTAMP(3),

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LifestylePreference" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "level" "public"."PreferenceLevel" NOT NULL DEFAULT 'FLEXIBLE',
    "value" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LifestylePreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LocationPreference" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "city_id" TEXT,
    "area_id" TEXT,
    "level" "public"."PreferenceLevel" NOT NULL DEFAULT 'FLEXIBLE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Match" (
    "id" UUID NOT NULL,
    "user_a" UUID NOT NULL,
    "user_b" UUID NOT NULL,
    "score" DECIMAL(5,2),
    "category_scores" JSONB NOT NULL,
    "score_version" TEXT NOT NULL,
    "calculated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Message" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "moderation_status" "public"."MessageModerationStatus" NOT NULL DEFAULT 'VISIBLE',

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PasswordReset" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Report" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "target_type" "public"."ReportTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "details" TEXT,
    "status" "public"."ReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolution_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Schedule" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "day_pattern" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "approximate" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_seen_at" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "password_hash" TEXT NOT NULL,
    "role" "public"."UserRole" NOT NULL DEFAULT 'USER',
    "status" "public"."AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "email_verified_at" TIMESTAMP(3),
    "phone_verified_at" TIMESTAMP(3),
    "paused_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."UserProfile" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name" TEXT,
    "bio" TEXT,
    "occupation_type" TEXT,
    "visibility" "public"."ProfileVisibility" NOT NULL DEFAULT 'PUBLIC',
    "move_window_start" TIMESTAMP(3),
    "move_window_end" TIMESTAMP(3),
    "move_flexibility_days" INTEGER,
    "freshness_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "current_city" TEXT,
    "schedule_visibility" "public"."ScheduleVisibility" NOT NULL DEFAULT 'SUMMARY',

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."VerificationRecord" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "provider_ref" TEXT,
    "status" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "VerificationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_action_timestamp_idx" ON "public"."AuditLog"("action" ASC, "timestamp" ASC);

-- CreateIndex
CREATE INDEX "AuditLog_actor_id_timestamp_idx" ON "public"."AuditLog"("actor_id" ASC, "timestamp" ASC);

-- CreateIndex
CREATE INDEX "AuditLog_resource_type_resource_id_idx" ON "public"."AuditLog"("resource_type" ASC, "resource_id" ASC);

-- CreateIndex
CREATE INDEX "AuditLog_timestamp_idx" ON "public"."AuditLog"("timestamp" ASC);

-- CreateIndex
CREATE INDEX "Block_blocked_id_idx" ON "public"."Block"("blocked_id" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Block_blocker_id_blocked_id_key" ON "public"."Block"("blocker_id" ASC, "blocked_id" ASC);

-- CreateIndex
CREATE INDEX "BudgetPreference_min_monthly_max_monthly_idx" ON "public"."BudgetPreference"("min_monthly" ASC, "max_monthly" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "BudgetPreference_user_id_key" ON "public"."BudgetPreference"("user_id" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ConnectionRequest_idempotency_key_key" ON "public"."ConnectionRequest"("idempotency_key" ASC);

-- CreateIndex
CREATE INDEX "ConnectionRequest_recipient_id_status_idx" ON "public"."ConnectionRequest"("recipient_id" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "ConnectionRequest_sender_id_recipient_id_idx" ON "public"."ConnectionRequest"("sender_id" ASC, "recipient_id" ASC);

-- CreateIndex
CREATE INDEX "ConnectionRequest_sender_id_status_idx" ON "public"."ConnectionRequest"("sender_id" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "ConnectionRequest_status_expires_at_idx" ON "public"."ConnectionRequest"("status" ASC, "expires_at" ASC);

-- CreateIndex
CREATE INDEX "ConsentRecord_user_id_purpose_idx" ON "public"."ConsentRecord"("user_id" ASC, "purpose" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ContactShare_connection_id_owner_id_field_type_key" ON "public"."ContactShare"("connection_id" ASC, "owner_id" ASC, "field_type" ASC);

-- CreateIndex
CREATE INDEX "ContactShare_owner_id_idx" ON "public"."ContactShare"("owner_id" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_connection_id_key" ON "public"."Conversation"("connection_id" ASC);

-- CreateIndex
CREATE INDEX "Conversation_last_message_at_idx" ON "public"."Conversation"("last_message_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMember_conversation_id_user_id_key" ON "public"."ConversationMember"("conversation_id" ASC, "user_id" ASC);

-- CreateIndex
CREATE INDEX "ConversationMember_user_id_idx" ON "public"."ConversationMember"("user_id" ASC);

-- CreateIndex
CREATE INDEX "ConversationMember_user_id_left_at_idx" ON "public"."ConversationMember"("user_id" ASC, "left_at" ASC);

-- CreateIndex
CREATE INDEX "Group_creator_id_idx" ON "public"."Group"("creator_id" ASC);

-- CreateIndex
CREATE INDEX "Group_status_idx" ON "public"."Group"("status" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "GroupMember_group_id_user_id_key" ON "public"."GroupMember"("group_id" ASC, "user_id" ASC);

-- CreateIndex
CREATE INDEX "GroupMember_user_id_status_idx" ON "public"."GroupMember"("user_id" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "LifestylePreference_category_idx" ON "public"."LifestylePreference"("category" ASC);

-- CreateIndex
CREATE INDEX "LifestylePreference_user_id_category_idx" ON "public"."LifestylePreference"("user_id" ASC, "category" ASC);

-- CreateIndex
CREATE INDEX "LifestylePreference_user_id_idx" ON "public"."LifestylePreference"("user_id" ASC);

-- CreateIndex
CREATE INDEX "LocationPreference_city_id_area_id_idx" ON "public"."LocationPreference"("city_id" ASC, "area_id" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "LocationPreference_user_id_key" ON "public"."LocationPreference"("user_id" ASC);

-- CreateIndex
CREATE INDEX "Match_user_a_score_idx" ON "public"."Match"("user_a" ASC, "score" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Match_user_a_user_b_score_version_key" ON "public"."Match"("user_a" ASC, "user_b" ASC, "score_version" ASC);

-- CreateIndex
CREATE INDEX "Match_user_b_score_idx" ON "public"."Match"("user_b" ASC, "score" ASC);

-- CreateIndex
CREATE INDEX "Message_conversation_id_created_at_idx" ON "public"."Message"("conversation_id" ASC, "created_at" ASC);

-- CreateIndex
CREATE INDEX "PasswordReset_status_expires_at_idx" ON "public"."PasswordReset"("status" ASC, "expires_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "PasswordReset_token_hash_key" ON "public"."PasswordReset"("token_hash" ASC);

-- CreateIndex
CREATE INDEX "PasswordReset_user_id_idx" ON "public"."PasswordReset"("user_id" ASC);

-- CreateIndex
CREATE INDEX "Report_reporter_id_idx" ON "public"."Report"("reporter_id" ASC);

-- CreateIndex
CREATE INDEX "Report_status_created_at_idx" ON "public"."Report"("status" ASC, "created_at" ASC);

-- CreateIndex
CREATE INDEX "Report_target_type_target_id_idx" ON "public"."Report"("target_type" ASC, "target_id" ASC);

-- CreateIndex
CREATE INDEX "Schedule_user_id_idx" ON "public"."Schedule"("user_id" ASC);

-- CreateIndex
CREATE INDEX "Session_status_expires_at_idx" ON "public"."Session"("status" ASC, "expires_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_hash_key" ON "public"."Session"("token_hash" ASC);

-- CreateIndex
CREATE INDEX "Session_user_id_idx" ON "public"."Session"("user_id" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "public"."User"("email" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "public"."User"("phone" ASC);

-- CreateIndex
CREATE INDEX "UserProfile_move_window_start_move_window_end_idx" ON "public"."UserProfile"("move_window_start" ASC, "move_window_end" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_user_id_key" ON "public"."UserProfile"("user_id" ASC);

-- CreateIndex
CREATE INDEX "UserProfile_visibility_freshness_updated_at_idx" ON "public"."UserProfile"("visibility" ASC, "freshness_updated_at" ASC);

-- CreateIndex
CREATE INDEX "UserProfile_visibility_idx" ON "public"."UserProfile"("visibility" ASC);

-- CreateIndex
CREATE INDEX "VerificationRecord_user_id_status_idx" ON "public"."VerificationRecord"("user_id" ASC, "status" ASC);

-- AddForeignKey
ALTER TABLE "public"."AuditLog" ADD CONSTRAINT "AuditLog_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Block" ADD CONSTRAINT "Block_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Block" ADD CONSTRAINT "Block_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BudgetPreference" ADD CONSTRAINT "BudgetPreference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ConnectionRequest" ADD CONSTRAINT "ConnectionRequest_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ConnectionRequest" ADD CONSTRAINT "ConnectionRequest_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ConsentRecord" ADD CONSTRAINT "ConsentRecord_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ContactShare" ADD CONSTRAINT "ContactShare_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."ConnectionRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ContactShare" ADD CONSTRAINT "ContactShare_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Conversation" ADD CONSTRAINT "Conversation_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."ConnectionRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ConversationMember" ADD CONSTRAINT "ConversationMember_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ConversationMember" ADD CONSTRAINT "ConversationMember_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Group" ADD CONSTRAINT "Group_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."GroupMember" ADD CONSTRAINT "GroupMember_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."GroupMember" ADD CONSTRAINT "GroupMember_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LifestylePreference" ADD CONSTRAINT "LifestylePreference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LocationPreference" ADD CONSTRAINT "LocationPreference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Match" ADD CONSTRAINT "Match_user_a_fkey" FOREIGN KEY ("user_a") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Match" ADD CONSTRAINT "Match_user_b_fkey" FOREIGN KEY ("user_b") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Message" ADD CONSTRAINT "Message_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Message" ADD CONSTRAINT "Message_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PasswordReset" ADD CONSTRAINT "PasswordReset_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Schedule" ADD CONSTRAINT "Schedule_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Session" ADD CONSTRAINT "Session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."UserProfile" ADD CONSTRAINT "UserProfile_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."VerificationRecord" ADD CONSTRAINT "VerificationRecord_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

