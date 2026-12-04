ALTER TABLE "InterviewTurn"
ADD COLUMN "requestId" TEXT,
ADD COLUMN "replayResponse" JSONB;

CREATE UNIQUE INDEX "InterviewTurn_roundId_requestId_key"
ON "InterviewTurn"("roundId", "requestId");
