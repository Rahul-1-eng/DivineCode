# Judge continuity (V41 review-only)
 
V40 verified an actual Azure sandbox execution over signed HTTPS, persisted
as ACCEPTED in separate staging PostgreSQL. V41 adds the durable readiness
and routing policy for up to three independently validated workers.

Priority: primary → standby → reserve. Each worker must have a different
identity and failure domain. No automatic fallback to a public service for
graded hidden test cases. A verified operator/transport must authenticate
each worker before updating readiness. Heartbeats are fresh for 35 seconds;
an explicit not-ready signal expires immediately. Election and a scoped
durable claim are performed in a single transaction. If everyone is
unavailable, unclaimed work remains QUEUED; a restored worker can resume it.
Already leased work is never transferred to another worker because execution
may have happened. Existing V37 expiry rules permanently mark unresolved
leases unknown; manual review is required. Retained receipts are checked by
the backend, not the worker. Existing submission/standings remain unchanged.

The standby/reserve entries are logical facilities, not commissioned cloud
hosts. No additional infrastructure has been provisioned and no actual
production judge provider, public API route, or migration is activated.
Production requires independently secured workers, matching language
runtimes, persistent quotas, key management, watchdog/recovery, appropriate
hosting terms and cost review, and a separate authorized deployment. If
budget permits only the Azure educational VM, durable hold is the honest
backup, not a promise of always-on code execution. Public practice may use
a separately validated approved fallback; never export hidden tests.
