DO $$ BEGIN
    CREATE TYPE "InterviewMode" AS ENUM ('FULL_PIPELINE', 'SINGLE_ROUND');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "InterviewSessionStatus" AS ENUM ('IN_PROGRESS', 'PASSED', 'FAILED', 'ABANDONED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "InterviewRoundType" AS ENUM ('OA_DSA', 'RESUME_BASED', 'BEHAVIORAL');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "TurnRole" AS ENUM ('INTERVIEWER', 'CANDIDATE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "resumeUrl" TEXT,
    "resumeParsed" JSONB,
    "techStack" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InterviewSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "mode" "InterviewMode" NOT NULL DEFAULT 'FULL_PIPELINE',
    "coinsSpent" INTEGER NOT NULL,
    "status" "InterviewSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "currentRound" INTEGER NOT NULL DEFAULT 1,
    "reportJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "InterviewSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InterviewRound" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "type" "InterviewRoundType" NOT NULL,
    "order" INTEGER NOT NULL,
    "cutoffScore" INTEGER NOT NULL,
    "finalScore" INTEGER,
    "passed" BOOLEAN,
    "problemStatement" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "InterviewRound_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InterviewTurn" (
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "role" "TurnRole" NOT NULL,
    "text" TEXT NOT NULL,
    "codeSnapshot" TEXT,
    "technicalScore" INTEGER,
    "fluencyScore" INTEGER,
    "tags" TEXT[] NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InterviewTurn_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CandidateProfile_userId_idx"
    ON "CandidateProfile"("userId");
CREATE INDEX IF NOT EXISTS "InterviewSession_userId_idx"
    ON "InterviewSession"("userId");
CREATE INDEX IF NOT EXISTS "InterviewSession_profileId_idx"
    ON "InterviewSession"("profileId");
CREATE UNIQUE INDEX IF NOT EXISTS "InterviewRound_sessionId_order_key"
    ON "InterviewRound"("sessionId", "order");
CREATE INDEX IF NOT EXISTS "InterviewTurn_roundId_createdAt_idx"
    ON "InterviewTurn"("roundId", "createdAt");

DO $$ BEGIN
    ALTER TABLE "CandidateProfile"
        ADD CONSTRAINT "CandidateProfile_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "InterviewSession"
        ADD CONSTRAINT "InterviewSession_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "InterviewSession"
        ADD CONSTRAINT "InterviewSession_profileId_fkey"
        FOREIGN KEY ("profileId") REFERENCES "CandidateProfile"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "InterviewRound"
        ADD CONSTRAINT "InterviewRound_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "InterviewTurn"
        ADD CONSTRAINT "InterviewTurn_roundId_fkey"
        FOREIGN KEY ("roundId") REFERENCES "InterviewRound"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
