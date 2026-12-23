# V18 — recover a submission without creating another one

- The problem workspace and legacy submit page show a private browser-scoped receipt. A network interruption before a server ID is received is explicitly **not confirmed**; the UI does not assume the code was received or queued.
- A received ID is retained through refreshes and page navigation. The receipt status action sends only a bounded, retried GET to an authenticated owner-only endpoint. It works independently of the async submission flag and returns an allowlisted summary, not source code or hidden tests.
- A nonterminal response is shown as pending, not rejected. The new-attempt control requires a separate explicit confirmation while the existing attempt is unresolved. No automatic resubmission occurs.
- The browser guard covers rapid same-tab repeats, not arbitrary clients or atomic cross-tab deduplication. There is no server idempotency key in this release. A synchronous request interrupted before a judge starts may remain queued and require organizer investigation; the receipt does not trigger judging again or alter scores.
- CI uses disposable database fixtures for concurrent receipt reads and verifies no duplicate submissions or cross-user exposure. This is not a production traffic benchmark. No live contest submissions or load tests are used for verification.
