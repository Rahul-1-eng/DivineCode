# Referral reservation pilot (review-only; disabled)
This proposal does **not** activate referral rewards or credit wallet coins.
Purchased and earned coins are currently fungible. The proposed 5 coins per
qualifying acquisition, 3 per referrer and 100 total per pilot are conservative
hard ceilings to approve separately, not permission to mint.

- Migration is additive: four tables, guarded membership/start/cancel triggers;
  no existing records touched/backfilled and no pilot is created. The recording
  trigger checks enabled pilot membership, not every user's history.
- Pilot must be created with an explicitly approving admin in the transaction
  that creates a new publicly discoverable SOLO/MASHUP contest, before any
  participants. Only one enabled pilot, no reactivation, immutable budget,
  earliest irrevocable cutoff. The client and API are dark by default; even
  flag-on has no enabled rows. No admin activation endpoint is provided.
- Future activation requires user approval of exact budget, policy, migration,
  retention and verified stable existing BENEFIT_SECRET (do not rotate during
  the pilot or without a separately reviewed migration of benefit fingerprints).
  CONTEST_REFERRALS_PILOT_ENABLED defaults off; neither key nor flag changes are
  part of this release. Existing cohorts, guests, teams, pending memberships and
  virtual contests are excluded. Member verification is checked against current
  account records (verified canonical phone, SMS timestamp, non-guest, active
  non-admin user role). Unique phone and pseudonymous BenefitClaim guard reduce
  duplicate/recycled-account rewards; do not claim perfect human verification.
- Share URL is canonical HTTPS, opaque 192-bit random fragment, hash only in
  DB, never copied into external provider URLs by the app. The recipient chooses
  whether to consent before a direct solo registration; no tracking cookies,
  address lists, sends, or automatic attribution. Recipient can still register
  without referral. If sign-in redirects away, reopen the invitation; no token
  retention across sign-in. At/after cutoff the referral controls disappear and
  V30 normal public sharing remains.
- Database uses strict current database-clock cutoff, row locks, globally unique
  acquisition and BenefitClaim conflict protection. Budget counts even VOID
  claims (no recycle/exploit). First registration audit survives unregister and
  re-registration. Pending claim is voided on relevant membership removal/change,
  cancellation or contest deletion. No cash out, purchased-coin compensation,
  rating change, or credit reversal.
- The pilot stores internal account IDs, membership snapshots, hashed random
  token, timestamp, consent version and referral-domain keyed phone pseudonym only (not shared with signup/coupon scopes);
  no raw phone or email in claim or link. No referrer identity/recipient list
  returned from APIs; referrer sees only own aggregate. Access and retention
  policy must be approved before activation, including withdrawal/manual privacy
  review. Existing benefit key retention is conservative to deter recycling.
- **Settlement absent deliberately.** A later separately approved implementation
  must confirm valid contest completion and attendance independently of judge
  verdict/provider failures, review fraud and cancellations, provide pending
  withdrawal/void controls, check re-enrollment/eligibility and update a unique
  durable ledger + wallet + ActivityLog in one idempotent transaction. No
  settlement is implied by the pending UI. Do not enable real rewards until that
  release and its synthetic concurrency, migration, privacy and payout review.
- CI integration fixture is guarded to disposable loopback PostgreSQL database
  named divinecode_ci only. It exercises concurrent reservations, caps, durable
  first membership, cutoff tightening, cancellation and no wallet mutations.
  Never run the fixture or migrate against production.
