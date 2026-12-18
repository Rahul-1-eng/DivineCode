-- Older databases require tags even on a greeting, before topics are assigned.
ALTER TABLE "InterviewTurn" ALTER COLUMN "tags" SET DEFAULT ARRAY[]::TEXT[];
