-- Bring databases created from the migration history up to the Prisma schema.
-- Some installations already have these objects from prisma db push.
BEGIN;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "RecruiterStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "BookingStatus" AS ENUM ('PENDING_PAYMENT', 'AWAITING_VERIFICATION', 'AWAITING_RECRUITER_CONFIRMATION', 'CONFIRMED', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "LiveRoomStatus" AS ENUM ('LIVE', 'ENDED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "CoinPurchaseStatus" AS ENUM ('PENDING_PAYMENT', 'AWAITING_VERIFICATION', 'CREDITED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "CouponScope" AS ENUM ('COINS', 'AI_SESSION', 'BOTH');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "FeedbackKind" AS ENUM ('AI_INTERVIEW', 'HUMAN_INTERVIEW', 'CONTEST', 'PLATFORM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable
ALTER TABLE "Contest" ADD COLUMN IF NOT EXISTS "openEditing" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ContestStanding" ADD COLUMN IF NOT EXISTS "individualPenalty" INTEGER;

-- AlterTable
ALTER TABLE "Editorial" ADD COLUMN IF NOT EXISTS "videoUrl" TEXT;

-- AlterTable
ALTER TABLE "Problem" ADD COLUMN IF NOT EXISTS "approved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "isCommunity" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "videoUrl" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "banReason" TEXT,
ADD COLUMN IF NOT EXISTS "bannedUntil" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "freeInterviewsUsed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "pendingPhone" TEXT,
ADD COLUMN IF NOT EXISTS "phone" TEXT,
ADD COLUMN IF NOT EXISTS "phoneOtpExpiresAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "phoneOtpHash" TEXT,
ADD COLUMN IF NOT EXISTS "phoneVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "resetPasswordExpires" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "resetPasswordToken" TEXT,
ALTER COLUMN "coins" SET DEFAULT 300;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ActivityLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventDescription" TEXT NOT NULL,
    "ratingDelta" INTEGER NOT NULL DEFAULT 0,
    "coinDelta" INTEGER NOT NULL DEFAULT 0,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INFO',
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BattleKit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BattleKit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HumanRecruiter" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "expertise" TEXT[],
    "bio" TEXT,
    "feeInr" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "RecruiterStatus" NOT NULL DEFAULT 'APPROVED',
    "userId" TEXT,
    "contactPhone" TEXT,

    CONSTRAINT "HumanRecruiter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RecruiterBooking" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recruiterId" TEXT NOT NULL,
    "preferredAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "contactPhone" TEXT,
    "recruiterFeeInr" INTEGER NOT NULL,
    "platformFeeInr" INTEGER NOT NULL,
    "totalInr" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "upiTransactionRef" TEXT,
    "paymentMethod" TEXT,
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "meetingRoomId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecruiterBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LiveRoom" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "topic" TEXT,
    "hostId" TEXT NOT NULL,
    "contestId" TEXT,
    "status" "LiveRoomStatus" NOT NULL DEFAULT 'LIVE',
    "peakViewers" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "LiveRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CoinPurchase" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coins" INTEGER NOT NULL,
    "amountInr" INTEGER NOT NULL,
    "couponCode" TEXT,
    "discountInr" INTEGER NOT NULL DEFAULT 0,
    "listPriceInr" INTEGER,
    "status" "CoinPurchaseStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentMethod" TEXT,
    "upiTransactionRef" TEXT,
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoinPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percentOff" INTEGER NOT NULL,
    "appliesTo" "CouponScope" NOT NULL DEFAULT 'BOTH',
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CouponRedemption" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "refId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "FeedbackKind" NOT NULL,
    "refId" TEXT,
    "rating" INTEGER NOT NULL,
    "comments" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BattleKit_userId_idx" ON "BattleKit"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HumanRecruiter_userId_key" ON "HumanRecruiter"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RecruiterBooking_razorpayOrderId_key" ON "RecruiterBooking"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RecruiterBooking_meetingRoomId_key" ON "RecruiterBooking"("meetingRoomId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RecruiterBooking_userId_idx" ON "RecruiterBooking"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RecruiterBooking_status_idx" ON "RecruiterBooking"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LiveRoom_status_startedAt_idx" ON "LiveRoom"("status", "startedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LiveRoom_hostId_idx" ON "LiveRoom"("hostId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CoinPurchase_razorpayOrderId_key" ON "CoinPurchase"("razorpayOrderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CoinPurchase_userId_idx" ON "CoinPurchase"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CoinPurchase_status_idx" ON "CoinPurchase"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CouponRedemption_userId_idx" ON "CouponRedemption"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CouponRedemption_couponId_userId_key" ON "CouponRedemption"("couponId", "userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Feedback_kind_createdAt_idx" ON "Feedback"("kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Feedback_userId_kind_refId_key" ON "Feedback"("userId", "kind", "refId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContestStanding_participantId_idx" ON "ContestStanding"("participantId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContestStanding_score_idx" ON "ContestStanding"("score");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Submission_participantId_idx" ON "Submission"("participantId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Submission_contestProblemId_idx" ON "Submission"("contestProblemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Submission_teamId_idx" ON "Submission"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_resetPasswordToken_key" ON "User"("resetPasswordToken");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_phone_key" ON "User"("phone");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "BattleKit" ADD CONSTRAINT "BattleKit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "HumanRecruiter" ADD CONSTRAINT "HumanRecruiter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "RecruiterBooking" ADD CONSTRAINT "RecruiterBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "RecruiterBooking" ADD CONSTRAINT "RecruiterBooking_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "HumanRecruiter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "LiveRoom" ADD CONSTRAINT "LiveRoom_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "LiveRoom" ADD CONSTRAINT "LiveRoom_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "CoinPurchase" ADD CONSTRAINT "CoinPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- RenameIndex
ALTER INDEX IF EXISTS "SubmissionSimilaritySignal_submissionAId_submissionBId_algorith" RENAME TO "SubmissionSimilaritySignal_submissionAId_submissionBId_algo_key";

CREATE INDEX IF NOT EXISTS "Submission_userId_createdAt_id_idx" ON "Submission"("userId", "createdAt", "id");
COMMIT;
