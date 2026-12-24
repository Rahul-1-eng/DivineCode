# V25 — Reliable judging and safer question authoring

## Contest integrity

AI-generated test cases are **review-only candidates**. A signed-in contest owner may request a bounded draft for an eligible pre-start, owned internal question. The service checks authorization before and after AI generation and never inserts or modifies grading tests. Drafts can be edited, individually confirmed, and copied to the manual authoring workflow. Existing public examples remain supported. Referenced problems retain their canonical tests; organizers can create separately authored problems for additional reviewed cases. Hidden canonical tests and editorial material are not disclosed merely because a caller owns a mashup.

## Execution

Primary Wandbox returns a judge error, not a wrong answer, when an error prevents reliable grading. Source, input, provider payloads and secrets are excluded from diagnostics; successful JSON responses have a bounded size. Scored submissions do not switch providers while judging. No code runs inside the application/DB host. The [trusted Judge0 CE practice fallback](V25_JUDGE_FALLBACK.md) remains disabled unless separately authorized and configured.

The [optional external practice runner](ONLINE_PRACTICE.md) is independent of the judge, only for signed-in users who explicitly consent for each run, and cannot change points, ratings or contest results. It is disabled by default. No provider account or payment is needed for the integrity changes.

All fixtures use synthetic code and data. No production contest, rating, test-case data, billing plan, or existing credentials are changed by this release. No database migration required.
