-- Review-only additive durable isolated execution queue. Do not activate or
-- apply to production without explicit migration review/approval.
CREATE TABLE "IsolatedJudgeBatch" (
  "submissionId" TEXT PRIMARY KEY REFERENCES "Submission"("id") ON DELETE CASCADE,
  "batchDigest" TEXT NOT NULL CHECK ("batchDigest" ~ '^[a-f0-9]{64}$'),
  "caseCount" INTEGER NOT NULL CHECK ("caseCount" BETWEEN 1 AND 100),
  "state" TEXT NOT NULL DEFAULT 'OPEN',
  "verdict" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMPTZ(3),
  CHECK (("state"='OPEN' AND "verdict" IS NULL AND "finishedAt" IS NULL)
    OR ("state"='DONE' AND "verdict" IN ('ACCEPTED','WRONG_ANSWER','COMPILATION_ERROR','RUNTIME_ERROR','TIME_LIMIT_EXCEEDED','MEMORY_LIMIT_EXCEEDED','JUDGE_ERROR') AND "verdict" IS NOT NULL AND "finishedAt" IS NOT NULL))
);

CREATE TABLE "IsolatedJudgeCase" (
  "jobId" TEXT PRIMARY KEY CHECK ("jobId" ~ '^[a-f0-9]{32}$'),
  "submissionId" TEXT NOT NULL REFERENCES "IsolatedJudgeBatch"("submissionId") ON DELETE CASCADE,
  "position" INTEGER NOT NULL CHECK ("position" BETWEEN 0 AND 99),
  "request" JSONB NOT NULL CHECK (jsonb_typeof("request")='object'),
  "expectedOutput" TEXT NOT NULL CHECK (octet_length("expectedOutput")<=64000),
  "checker" TEXT NOT NULL CHECK ("checker" IN ('EXACT','TOKEN')),
  "visibility" TEXT NOT NULL CHECK ("visibility" IN ('PUBLIC','HIDDEN')),
  "state" TEXT NOT NULL DEFAULT 'QUEUED',
  "workerId" TEXT,
  "leaseId" TEXT UNIQUE,
  "expiresAt" TIMESTAMPTZ(3),
  "receiptDigest" TEXT,
  "result" JSONB,
  "verdict" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMPTZ(3),
  UNIQUE ("submissionId","position"),
  CHECK ("workerId" IS NULL OR "workerId" ~ '^[a-zA-Z0-9_-]{1,64}$'),
  CHECK ("leaseId" IS NULL OR "leaseId" ~ '^[a-f0-9]{32}$'),
  CHECK ("receiptDigest" IS NULL OR "receiptDigest" ~ '^[a-f0-9]{64}$'),
  CHECK ("result" IS NULL OR (jsonb_typeof("result")='object'
    AND "result" ?& ARRAY['jobId','verdict','message','stdout','stderr','compileOutput']
    AND "result"=jsonb_build_object('jobId',"result"->'jobId','verdict',"result"->'verdict','message',"result"->'message',
      'stdout',"result"->'stdout','stderr',"result"->'stderr','compileOutput',"result"->'compileOutput')
    AND ("result"->>'jobId') IS NOT DISTINCT FROM "jobId" AND ("result"->>'verdict') IS NOT DISTINCT FROM "verdict"
    AND ("visibility"='PUBLIC' OR ("result"->'stdout'='null'::jsonb AND "result"->'stderr'='null'::jsonb AND "result"->'compileOutput'='null'::jsonb)))),
  CHECK ("verdict" IS NULL OR "verdict" IN ('ACCEPTED','WRONG_ANSWER','COMPILATION_ERROR','RUNTIME_ERROR','TIME_LIMIT_EXCEEDED','MEMORY_LIMIT_EXCEEDED','JUDGE_ERROR')),
  CHECK (("state"='QUEUED' AND "workerId" IS NULL AND "leaseId" IS NULL AND "expiresAt" IS NULL AND "receiptDigest" IS NULL AND "result" IS NULL AND "verdict" IS NULL AND "finishedAt" IS NULL)
    OR ("state"='LEASED' AND "workerId" IS NOT NULL AND "leaseId" IS NOT NULL AND "expiresAt" IS NOT NULL AND "receiptDigest" IS NULL AND "result" IS NULL AND "verdict" IS NULL AND "finishedAt" IS NULL)
    OR ("state"='COMPLETE' AND "workerId" IS NOT NULL AND "leaseId" IS NOT NULL AND "expiresAt" IS NOT NULL AND "receiptDigest" IS NOT NULL AND "result" IS NOT NULL AND "verdict" IS NOT NULL AND "finishedAt" IS NOT NULL)
    OR ("state"='UNKNOWN' AND "workerId" IS NOT NULL AND "leaseId" IS NOT NULL AND "expiresAt" IS NOT NULL AND "receiptDigest" IS NULL AND "result" IS NOT NULL AND "verdict" IS NOT NULL AND "verdict"='JUDGE_ERROR' AND "finishedAt" IS NOT NULL))
);
CREATE INDEX "IsolatedJudgeCase_state_createdAt_jobId_idx" ON "IsolatedJudgeCase" ("state","createdAt","jobId");
CREATE INDEX "IsolatedJudgeCase_state_expiresAt_idx" ON "IsolatedJudgeCase" ("state","expiresAt");
CREATE UNIQUE INDEX "IsolatedJudgeCase_one_active_lease_per_worker" ON "IsolatedJudgeCase" ("workerId") WHERE "state"='LEASED';

-- Immutable case identity and inputs, one forward-only lifecycle. Never
-- requeue a lost or expired lease; unknown is permanent.
CREATE FUNCTION "guardIsolatedJudgeCase"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW."jobId",NEW."submissionId",NEW."position",NEW."request",NEW."expectedOutput",NEW."checker",NEW."visibility",NEW."createdAt")
    IS DISTINCT FROM ROW(OLD."jobId",OLD."submissionId",OLD."position",OLD."request",OLD."expectedOutput",OLD."checker",OLD."visibility",OLD."createdAt") THEN
    RAISE EXCEPTION 'immutable isolated case';
  END IF;
  IF OLD."state"='QUEUED' AND NEW."state"='LEASED' THEN RETURN NEW; END IF;
  IF OLD."state"='LEASED' AND NEW."state" IN ('COMPLETE','UNKNOWN')
    AND ROW(NEW."workerId",NEW."leaseId",NEW."expiresAt") IS NOT DISTINCT FROM ROW(OLD."workerId",OLD."leaseId",OLD."expiresAt") THEN
    IF NEW."state"='COMPLETE' AND OLD."expiresAt"<=clock_timestamp() THEN RAISE EXCEPTION 'expired isolated lease'; END IF;
    IF NEW."state"='UNKNOWN' AND OLD."expiresAt">clock_timestamp() THEN RAISE EXCEPTION 'active isolated lease'; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'invalid isolated case transition';
END; $$;
CREATE TRIGGER "IsolatedJudgeCase_guard" BEFORE UPDATE ON "IsolatedJudgeCase" FOR EACH ROW EXECUTE FUNCTION "guardIsolatedJudgeCase"();

CREATE FUNCTION "guardIsolatedJudgeBatch"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actual_count integer; remaining_count integer; expected_verdict text;
BEGIN
  IF ROW(NEW."submissionId",NEW."batchDigest",NEW."caseCount",NEW."createdAt") IS DISTINCT FROM ROW(OLD."submissionId",OLD."batchDigest",OLD."caseCount",OLD."createdAt")
    OR OLD."state"<>'OPEN' OR NEW."state"<>'DONE' THEN
    RAISE EXCEPTION 'invalid isolated batch transition';
  END IF;
  SELECT count(*)::int, count(*) FILTER (WHERE "state" IN ('QUEUED','LEASED'))::int
    INTO actual_count,remaining_count FROM "IsolatedJudgeCase" WHERE "submissionId"=OLD."submissionId";
  IF actual_count<>OLD."caseCount" OR remaining_count<>0 THEN RAISE EXCEPTION 'mandatory isolated cases incomplete'; END IF;
  SELECT "verdict" INTO expected_verdict FROM "IsolatedJudgeCase" WHERE "submissionId"=OLD."submissionId" AND "verdict"<>'ACCEPTED'
    ORDER BY CASE WHEN "verdict"='JUDGE_ERROR' THEN 0 ELSE 1 END,"position" LIMIT 1;
  expected_verdict:=COALESCE(expected_verdict,'ACCEPTED');
  IF NEW."verdict" IS DISTINCT FROM expected_verdict THEN RAISE EXCEPTION 'isolated batch verdict inconsistent'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "IsolatedJudgeBatch_guard" BEFORE UPDATE ON "IsolatedJudgeBatch" FOR EACH ROW EXECUTE FUNCTION "guardIsolatedJudgeBatch"();
