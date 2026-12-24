-- Review-only bridge. Existing lab batches have no ownership record and cannot
-- finish a Submission through this bridge.
CREATE TABLE "IsolatedJudgeHandoff" (
  "submissionId" TEXT PRIMARY KEY REFERENCES "IsolatedJudgeBatch"("submissionId") ON DELETE CASCADE,
  "testcaseIds" JSONB NOT NULL CHECK (jsonb_typeof("testcaseIds")='array' AND jsonb_array_length("testcaseIds") BETWEEN 1 AND 100),
  "finalizedAt" TIMESTAMPTZ(3),
  "effectsAt" TIMESTAMPTZ(3),
  CHECK ("effectsAt" IS NULL OR ("finalizedAt" IS NOT NULL AND "effectsAt">="finalizedAt"))
);
CREATE FUNCTION "guardIsolatedJudgeHandoff"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW."submissionId",NEW."testcaseIds") IS DISTINCT FROM ROW(OLD."submissionId",OLD."testcaseIds")
     OR (OLD."finalizedAt" IS NOT NULL AND NEW."finalizedAt" IS DISTINCT FROM OLD."finalizedAt")
     OR (OLD."effectsAt" IS NOT NULL AND NEW."effectsAt" IS DISTINCT FROM OLD."effectsAt") THEN
    RAISE EXCEPTION 'immutable judge handoff';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "IsolatedJudgeHandoff_guard" BEFORE UPDATE ON "IsolatedJudgeHandoff"
  FOR EACH ROW EXECUTE FUNCTION "guardIsolatedJudgeHandoff"();
