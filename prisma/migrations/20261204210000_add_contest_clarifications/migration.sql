CREATE TABLE "ContestClarification" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "askedById" TEXT NOT NULL,
    "answeredById" TEXT,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "ContestClarification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContestClarification_contestId_createdAt_idx"
ON "ContestClarification"("contestId", "createdAt");

CREATE INDEX "ContestClarification_askedById_contestId_idx"
ON "ContestClarification"("askedById", "contestId");

ALTER TABLE "ContestClarification"
ADD CONSTRAINT "ContestClarification_contestId_fkey"
FOREIGN KEY ("contestId") REFERENCES "Contest"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContestClarification"
ADD CONSTRAINT "ContestClarification_askedById_fkey"
FOREIGN KEY ("askedById") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContestClarification"
ADD CONSTRAINT "ContestClarification_answeredById_fkey"
FOREIGN KEY ("answeredById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
