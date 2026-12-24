-- Review only. No backfill, pilot creation, activation, wallet mutation or
-- settlement. Restrict activation to a separately approved new-contest pilot.
CREATE TABLE "ContestReferralPilot" (
  "contestId" TEXT PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "deadline" TIMESTAMP(3) NOT NULL,
  "coinsPerInvitee" INTEGER NOT NULL DEFAULT 5 CHECK ("coinsPerInvitee" BETWEEN 1 AND 5),
  "maxPerReferrer" INTEGER NOT NULL DEFAULT 3 CHECK ("maxPerReferrer" BETWEEN 1 AND 3),
  "maxContestCoins" INTEGER NOT NULL DEFAULT 100 CHECK ("maxContestCoins" BETWEEN 1 AND 100),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (NOT "enabled" OR ("approvedById" IS NOT NULL AND "approvedAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "ContestReferralPilot_one_enabled" ON "ContestReferralPilot" ("enabled") WHERE "enabled";
CREATE TABLE "ContestReferralCode" (
  "tokenHash" TEXT PRIMARY KEY CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  "contestId" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ContestReferralCode_contestId_referrerId_idx" ON "ContestReferralCode" ("contestId","referrerId");
CREATE TABLE "ContestReferralRegistration" (
  "contestId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "firstParticipantId" TEXT NOT NULL,
  "firstRegisteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("contestId","userId")
);
CREATE TABLE "ContestReferralClaim" (
  "inviteeId" TEXT PRIMARY KEY,
  "contestId" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "referrerPhoneKey" TEXT NOT NULL CHECK ("referrerPhoneKey" ~ '^[0-9a-f]{64}$'),
  "participantId" TEXT NOT NULL,
  "referrerParticipantId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  "coins" INTEGER NOT NULL CHECK ("coins" BETWEEN 1 AND 5),
  "consentVersion" TEXT NOT NULL CHECK ("consentVersion" = 'contest-referral-v1'),
  "qualifiedAt" TIMESTAMP(3) NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK ("state" IN ('PENDING_REVIEW','VOID')),
  "auditReason" TEXT,
  CHECK ("referrerId" <> "inviteeId")
);
CREATE INDEX "ContestReferralClaim_contestId_referrerId_idx" ON "ContestReferralClaim" ("contestId","referrerId");
CREATE INDEX "ContestReferralClaim_contestId_state_idx" ON "ContestReferralClaim" ("contestId","state");
CREATE INDEX "ContestReferralClaim_contestId_referrerPhoneKey_idx" ON "ContestReferralClaim" ("contestId","referrerPhoneKey");
CREATE INDEX "ContestReferralClaim_participantId_idx" ON "ContestReferralClaim" ("participantId");
CREATE INDEX "ContestReferralClaim_referrerParticipantId_idx" ON "ContestReferralClaim" ("referrerParticipantId");

-- No timestamp equality between Prisma's createdAt and the database clock:
-- application timestamps can differ in rounding, time zone and transaction latency.
-- Only a real INSERT event can establish this transaction-local marker; updating
-- an old row cannot. Full transaction ID prevents any pooled-session carryover.
-- It stores no durable information and is discarded at transaction end.
CREATE FUNCTION "contest_referral_mark_creation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('divinecode.referral_new_contest',NEW.id||':'||pg_current_xact_id()::text,TRUE);
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_mark_creation_trigger" AFTER INSERT ON "Contest"
  FOR EACH ROW WHEN (NEW.status='SCHEDULED' AND NEW.type IN ('SOLO','MASHUP'))
  EXECUTE FUNCTION "contest_referral_mark_creation"();

-- Fail closed: only a brand-new contest can receive a pilot, before any
-- participants exist and in the creation transaction. This release has no
-- activation endpoint. Existing contests cannot become retroactively eligible.
CREATE FUNCTION "contest_referral_pilot_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "Contest" c
      WHERE c.id=NEW."contestId"
        AND current_setting('divinecode.referral_new_contest',TRUE)=c.id||':'||pg_current_xact_id()::text
        AND c.xmin=pg_current_xact_id()::xid
        AND c."status"='SCHEDULED' AND c."type" IN ('SOLO','MASHUP')
        AND NEW."deadline"<=c."startTime" AND NEW."deadline">(clock_timestamp() AT TIME ZONE 'UTC')
    ) OR EXISTS (SELECT 1 FROM "ContestParticipant" p WHERE p."contestId"=NEW."contestId") THEN
      RAISE EXCEPTION 'Referral pilot requires a new contest before registration';
    END IF;
  ELSE
    -- Existing policy/budget/cutoff are immutable; disable is allowed.
    IF NEW."contestId"<>OLD."contestId" OR NEW."deadline">OLD."deadline"
      OR NEW."coinsPerInvitee"<>OLD."coinsPerInvitee" OR NEW."maxPerReferrer"<>OLD."maxPerReferrer"
      OR NEW."maxContestCoins"<>OLD."maxContestCoins" OR NEW."createdAt"<>OLD."createdAt"
      OR NEW."approvedById" IS DISTINCT FROM OLD."approvedById" OR NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt" THEN
      RAISE EXCEPTION 'Referral policy cannot change';
    END IF;
    IF NEW."enabled" AND NOT OLD."enabled" THEN
      RAISE EXCEPTION 'Referral pilot cannot be reactivated; approve at creation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_pilot_guard_trigger" BEFORE INSERT OR UPDATE ON "ContestReferralPilot"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_pilot_guard"();

-- Record first membership for ALL routes in a pilot, including manual,
-- non-attributed, pre-added and team routes. No data is recorded for nonpilots
-- or disabled pilots.
-- No cascade by design: unregister/rejoin cannot erase first membership.
CREATE FUNCTION "contest_referral_record_registration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."userId" IS NOT NULL AND EXISTS (SELECT 1 FROM "ContestReferralPilot" p WHERE p."contestId"=NEW."contestId" AND p."enabled") THEN
    INSERT INTO "ContestReferralRegistration" ("contestId","userId","firstParticipantId","firstRegisteredAt")
    VALUES (NEW."contestId",NEW."userId",NEW.id,clock_timestamp() AT TIME ZONE 'UTC')
    ON CONFLICT ("contestId","userId") DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_record_registration_trigger" AFTER INSERT OR UPDATE OF "userId" ON "ContestParticipant"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_record_registration"();

-- Tighten the immutable earliest deadline if an organizer moves the start
-- earlier. Once the contest leaves SCHEDULED, disable the pilot permanently.
CREATE FUNCTION "contest_referral_deadline_sync"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ContestReferralPilot" WHERE "contestId"=NEW.id) THEN RETURN NEW; END IF;
  UPDATE "ContestReferralPilot" SET
    "deadline"=LEAST("deadline",NEW."startTime"),
    "enabled"=("enabled" AND NEW."status"='SCHEDULED')
  WHERE "contestId"=NEW.id AND (NEW."startTime"<"deadline" OR NEW."status"<>'SCHEDULED');
  IF NEW."status"='CANCELLED' THEN
    UPDATE "ContestReferralClaim" SET state='VOID',"auditReason"='contest_cancelled'
    WHERE "contestId"=NEW.id AND state='PENDING_REVIEW';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "contest_referral_deadline_sync_trigger" AFTER UPDATE OF "startTime","status" ON "Contest"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_deadline_sync"();

-- Cancel pending reservations when either original membership is removed or
-- ceases to be official solo membership. No wallet is touched, ever.
CREATE FUNCTION "contest_referral_void_membership"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ContestReferralPilot" WHERE "contestId"=OLD."contestId") THEN RETURN NULL; END IF;
  IF TG_OP='DELETE' THEN
    UPDATE "ContestReferralClaim" SET state='VOID',"auditReason"='membership_removed'
    WHERE ("participantId"=OLD.id OR "referrerParticipantId"=OLD.id) AND state='PENDING_REVIEW';
  ELSIF OLD."userId" IS DISTINCT FROM NEW."userId" OR NOT NEW."isOfficial"
        OR NEW."teamId" IS NOT NULL OR NEW.role<>'PARTICIPANT' THEN
    UPDATE "ContestReferralClaim" SET state='VOID',"auditReason"='membership_changed'
    WHERE ("participantId"=OLD.id OR "referrerParticipantId"=OLD.id) AND state='PENDING_REVIEW';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "contest_referral_void_membership_trigger" AFTER DELETE OR UPDATE OF "userId","isOfficial","teamId","role" ON "ContestParticipant"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_void_membership"();

CREATE FUNCTION "contest_referral_void_deleted_contest"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ContestReferralPilot" WHERE "contestId"=OLD.id) THEN RETURN NULL; END IF;
  UPDATE "ContestReferralPilot" SET enabled=FALSE WHERE "contestId"=OLD.id AND enabled;
  UPDATE "ContestReferralClaim" SET state='VOID',"auditReason"='contest_removed'
  WHERE "contestId"=OLD.id AND state='PENDING_REVIEW';
  RETURN NULL;
END $$;
CREATE TRIGGER "contest_referral_void_deleted_contest_trigger" AFTER DELETE ON "Contest"
  FOR EACH ROW EXECUTE FUNCTION "contest_referral_void_deleted_contest"();
