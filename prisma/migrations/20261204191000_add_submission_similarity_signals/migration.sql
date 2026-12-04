CREATE TYPE "SimilarityReviewStatus" AS ENUM ('PENDING', 'REVIEWED', 'DISMISSED');

CREATE TABLE "SubmissionSimilaritySignal" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "submissionAId" TEXT NOT NULL,
    "submissionBId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "algorithm" TEXT NOT NULL DEFAULT 'winnowing-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewStatus" "SimilarityReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,

    CONSTRAINT "SubmissionSimilaritySignal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubmissionSimilaritySignal_submissionAId_submissionBId_algorithm_key"
    ON "SubmissionSimilaritySignal"("submissionAId", "submissionBId", "algorithm");
CREATE INDEX "SubmissionSimilaritySignal_contestId_reviewStatus_score_idx"
    ON "SubmissionSimilaritySignal"("contestId", "reviewStatus", "score" DESC);

ALTER TABLE "SubmissionSimilaritySignal"
    ADD CONSTRAINT "SubmissionSimilaritySignal_contestId_fkey"
    FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionSimilaritySignal"
    ADD CONSTRAINT "SubmissionSimilaritySignal_submissionAId_fkey"
    FOREIGN KEY ("submissionAId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionSimilaritySignal"
    ADD CONSTRAINT "SubmissionSimilaritySignal_submissionBId_fkey"
    FOREIGN KEY ("submissionBId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionSimilaritySignal"
    ADD CONSTRAINT "SubmissionSimilaritySignal_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
