-- Additive review-only worker readiness registry. No production activation.
CREATE TABLE "IsolatedJudgeReadiness" (
  "poolKey" TEXT NOT NULL CHECK ("poolKey" ~ '^[a-f0-9]{64}$'),
  "workerId" TEXT NOT NULL CHECK ("workerId" ~ '^[A-Za-z0-9_-]{1,64}$'),
  "readyUntil" TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY ("poolKey","workerId")
);
