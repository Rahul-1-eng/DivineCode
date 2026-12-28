# V55 — terminal judge recovery

The existing scored execution is still Wandbox-based. This patch fixes a recovery
defect, not the provider itself: the previous dead-letter job ID
`judge-dead-letter:<submissionId>` has two colon-delimited parts, which the
installed BullMQ version rejects. Exhausted queue attempts could therefore mark
a submission JUDGE_ERROR without creating the intended support record.

Use a deterministic hyphen-delimited ID, preserve both FINISHED and FAILED
terminal states, and skip the record and owner notification when another
operation has already settled the submission. Non-exhausted attempts remain
eligible for their normal queue retry. No schema, host, secret, provider,
retention, queue configuration or billing changes.

## Evidence, December 28
- Current main V54: 283 API unit tests passed in CI. A focused local regression
  run passed 84 tests in 17 suites, covering output comparison (including empty
  expected output), compiler/runtime/resource error parsing, malformed and
  unavailable provider responses, hidden-case visibility and replay privacy,
  terminal settlement, receipt authorization, queue-state classification and
  standings. Provider responses were mocked; no arbitrary code was executed.
- Three new tests cover retries, exhausted-attempt dead lettering (including
  actual installed BullMQ ID validation), and idempotent terminal-state handling.
- Full CI and previews must pass before release. Live Redis outage/restart,
  real provider throughput, production database concurrency and the durability
  of an update followed by a failed DLQ write remain unverified; the DLQ is not
  a transactional outbox. This change does not claim perfect reliability.
- PR #35 remains educational staging only. Its twelve fixed sandbox fixtures
  and synthetic signed handoff tests are not production eligibility. No Azure
  VM, external code-execution service or live flags were activated.
