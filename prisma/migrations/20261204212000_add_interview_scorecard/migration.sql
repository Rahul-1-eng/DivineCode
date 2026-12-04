ALTER TABLE "InterviewTurn"
ADD COLUMN "correctnessScore" INTEGER,
ADD COLUMN "complexityScore" INTEGER,
ADD COLUMN "communicationScore" INTEGER,
ADD COLUMN "hintProvided" BOOLEAN NOT NULL DEFAULT false;
