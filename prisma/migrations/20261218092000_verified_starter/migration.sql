BEGIN;
-- AlterTable
ALTER TABLE "InterviewSession" ADD COLUMN     "launchKey" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "smsVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "starterPending" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "coins" SET DEFAULT 0;

-- CreateTable
CREATE TABLE "BenefitClaim" (
    "scope" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BenefitClaim_pkey" PRIMARY KEY ("scope","phoneKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "BenefitClaim_scope_accountId_key" ON "BenefitClaim"("scope", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewSession_launchKey_key" ON "InterviewSession"("launchKey");

COMMIT;
