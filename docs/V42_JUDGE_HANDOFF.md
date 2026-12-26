# V42: scheduler handoff and finalization (review only)

The existing production Render/Vercel site is unchanged. V40 proved a real Azure
fixed-fixture round trip to a separate Render PostgreSQL staging service. V41
proved priority routing in disposable CI; its logical standbys are not physical
servers. V42 adds the durable backend handoff from an already authorized
submission to the isolated case queue and the reverse finalization transaction.

- Admission is opt-in, strictly server-side, and must replace rather than race
  the legacy provider. It reads validated test cases, pins deterministic case
  IDs, snapshots visibility and expected answers, and records queue ownership.
- In-flight work stays pending when all eligible workers are unavailable; only
  a complete, consistent owned batch can finalize. A staging-only batch lacks
  the ownership record and cannot grade an original submission.
- One transaction stores the terminal verdict and result rows, preserves existing
  terminal verdicts, never copies hidden diagnostics, and records pending
  post-finalization effects durably. The eventual poller must recompute standings
  and enqueue idempotent plagiarism checks before acknowledging effects.
- Unsupported languages, MCQs, official-platform redirects, invalid test sets
  and ambiguous claims must not silently migrate or fall back after ownership.
- The backend bridge is **not imported by any live route or worker**. Its
  PostgreSQL regression uses synthetic, disposable data and simulated receipts.

## Release gates: still outstanding
1. Obtain operator-approved production-eligible isolated compute. Azure for
   Students is explicitly for education, noncommercial research, and related
   development/test/demonstration. Do not infer that public commercial workloads
   are eligible. Do not add paid services without a budget decision.
2. Independently validate durable worker lifecycle, patching, resource quotas,
   authenticated per-worker transport, isolation, reboot/recovery, resource and
   egress limits, and three physical failure domains. The existing supervised
   worker executes only fixed synthetic fixtures, not arbitrary submissions.
3. Implement and test single-owner routing at every legacy submission entry
   point, bounded recovery scheduling, durable post-finalization processing,
   language compatibility, and full contest regression. Do not deploy a partial
   migration or award points on unavailable or unknown execution.
4. Run controlled staging exercises for all actual workers before operator
   approval to migrate production. No SSH key in application configuration.
