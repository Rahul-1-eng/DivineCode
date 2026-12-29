# V37 durable isolated queue — review only

The additive migration and server-side module are not wired into the application, judge provider, public API or any real contest. A production schema application and provider activation require independent review and explicit approval.

The trusted backend scheduler snapshots each validated mandatory case using the V36 contract. A batch is keyed uniquely by the existing internal-judge submission. Immutable source/input/runtime/limit digests and backend-only expected output/checker/visibility bind the complete batch. Enqueue requires the existing internal submission's code/language and queued/running status; retries must reuse the same server-issued case IDs and cannot swap expected outputs or reorder cases. Admission is globally serialized and capped at 1,000 active cases, at most 100 per batch.

Claim uses a per-authenticated-worker transaction advisory lock, partial unique active-lease index, row locking and SKIP LOCKED. The fixed 120-second lease binds a case to its designated worker. The worker receives only its request and lease capability; hidden inputs are data required for execution and must only ever be sent to an authorized dedicated worker, with expected output and checker kept server-side. No actual hidden input was sent in these tests. Worker authentication, scope binding and host authorization remain separate prerequisites. Worker journal from the previous lab stage is required for safe completion-only retry; the queue is not a stand-in for that worker journal.

Completion locks the case and checks identity, lease, expiry and receipt fingerprint. An identical completion is acknowledged idempotently; conflicting/foreign/expired receipts cannot change the case. Expiry is permanent UNKNOWN/JUDGE_ERROR, never an automatic requeue or rerun. A worker whose old lease expires returns unknown and requires supervised review. A bounded one-case sweeper can handle abandoned leases without submitting new work. Database triggers enforce immutable requests, forward-only states and consistent terminal batch aggregation. Acceptance can only occur after all uniquely bound mandatory cases have valid receipts; hidden diagnostic contents are never persisted in receipt results. Private source/input/expected snapshots require an appropriate access and retention policy before production use.

The aggregate verdict is stored only in the isolated batch, not applied to real Submission status, score, standings or rating. Later integration must atomically link terminal results to the existing judge transaction and exactly-once effects; no implicit rejudge or provider fallback, especially mid-contest. Production resource quotas, storage cleanup, queue age and backlog alerting still need operational review.

## Verification

- Prisma schema validated and TypeScript compiled.
- Local embedded PostgreSQL (PGlite, single connection) executed the exact migration and shared fixture assertions: immutable admission, competing claim attempts, worker scope, repeated completion ACK, invalid competing receipt, hidden redaction, batch verdict priority, permanent expiry, original submission unchanged.
- Existing CI now runs the same integration assertions on its **native disposable PostgreSQL** service with genuinely concurrent requests. The test refuses non-local/non-disposable database configurations. It uses synthetic users and submissions, cleans them up, and never sends code to a worker.
- No production database connections or data migrations were performed.

Next: generalized isolated runner with bounded compilation/execution, no unreviewed arbitrary code exposure, then connect the durable queue in a private staging environment and independently test public and hidden synthetic submissions end-to-end.
