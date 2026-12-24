-- Review-only; no activation, backfill, reward or wallet movement.
ALTER TABLE "ContestReferralClaim" DROP CONSTRAINT "ContestReferralClaim_state_check";
ALTER TABLE "ContestReferralClaim" ADD CONSTRAINT "ContestReferralClaim_state_check"
  CHECK (state IN ('PENDING_REVIEW','VOID','SETTLED'));
CREATE TABLE "ContestReferralCampaign" (
  "contestId" TEXT PRIMARY KEY,
  "approvedById" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "startTime" TIMESTAMP(3) NOT NULL,
  "endTime" TIMESTAMP(3) NOT NULL,
  "invalidatedAt" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3),
  CHECK ("startTime"<"endTime")
);
CREATE UNIQUE INDEX "ContestReferralCampaign_one_open" ON "ContestReferralCampaign" ((TRUE)) WHERE "closedAt" IS NULL;
CREATE TABLE "ContestReferralSettlement" (
  "contestId" TEXT PRIMARY KEY,
  "approvedById" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "reviewDigest" TEXT NOT NULL CHECK ("reviewDigest" ~ '^[0-9a-f]{64}$'),
  "paidCoins" INTEGER NOT NULL CHECK ("paidCoins" BETWEEN 0 AND 100),
  "paidClaims" INTEGER NOT NULL CHECK ("paidClaims" BETWEEN 0 AND 20),
  "voidClaims" INTEGER NOT NULL CHECK ("voidClaims" BETWEEN 0 AND 20)
);
CREATE TABLE "ContestReferralCredit" (
  "inviteeId" TEXT PRIMARY KEY,
  "contestId" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "coins" INTEGER NOT NULL CHECK ("coins" = 5),
  "activityLogId" TEXT NOT NULL UNIQUE,
  "inviteeSubmissionIds" TEXT[] NOT NULL CHECK (cardinality("inviteeSubmissionIds") = 2),
  "referrerSubmissionIds" TEXT[] NOT NULL CHECK (cardinality("referrerSubmissionIds") = 2),
  "creditedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("inviteeId" <> "referrerId")
);
CREATE INDEX "ContestReferralCredit_contestId_idx" ON "ContestReferralCredit" ("contestId");
-- A schedule edit or reopening invalidates reward eligibility permanently,
-- but does not interfere with the existing contest operation. No ordinary rows
-- or wallets are touched. Existing V31 reservations cannot be settled because
-- they have no corresponding campaign activation record from this version.
CREATE FUNCTION "contest_referral_invalidate_campaign"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "ContestReferralCampaign" SET "invalidatedAt"=coalesce("invalidatedAt",clock_timestamp() AT TIME ZONE 'UTC'),
    "closedAt"=CASE WHEN NEW.status='CANCELLED' THEN coalesce("closedAt",clock_timestamp() AT TIME ZONE 'UTC') ELSE "closedAt" END
  WHERE "contestId"=NEW.id AND ("invalidatedAt" IS NULL OR (NEW.status='CANCELLED' AND "closedAt" IS NULL));
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_invalidate_campaign_trigger"
  AFTER UPDATE OF "startTime","endTime","status" ON "Contest"
  FOR EACH ROW WHEN (OLD."startTime" IS DISTINCT FROM NEW."startTime" OR OLD."endTime" IS DISTINCT FROM NEW."endTime"
    OR NEW.status='CANCELLED' OR (OLD.status='ENDED' AND NEW.status<>'ENDED'))
  EXECUTE FUNCTION "contest_referral_invalidate_campaign"();


CREATE FUNCTION "contest_referral_close_deleted_campaign"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "ContestReferralCampaign" SET "invalidatedAt"=coalesce("invalidatedAt",clock_timestamp() AT TIME ZONE 'UTC'),
    "closedAt"=coalesce("closedAt",clock_timestamp() AT TIME ZONE 'UTC')
  WHERE "contestId"=OLD.id AND "closedAt" IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER "contest_referral_close_deleted_campaign_trigger" AFTER DELETE ON "Contest"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_close_deleted_campaign"();

CREATE FUNCTION "contest_referral_campaign_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."contestId"<>OLD."contestId" OR NEW."approvedById"<>OLD."approvedById" OR NEW."approvedAt"<>OLD."approvedAt"
      OR NEW."startTime"<>OLD."startTime" OR NEW."endTime"<>OLD."endTime"
      OR (OLD."invalidatedAt" IS NOT NULL AND NEW."invalidatedAt" IS DISTINCT FROM OLD."invalidatedAt")
      OR (OLD."closedAt" IS NOT NULL AND NEW."closedAt" IS DISTINCT FROM OLD."closedAt") THEN
    RAISE EXCEPTION 'Referral campaign approval, window and terminal states cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_campaign_guard_trigger" BEFORE UPDATE ON "ContestReferralCampaign"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_campaign_guard"();
