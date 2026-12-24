# V39 — synthetic durable queue transport (review only)

The real Azure V38 test passed all 12 reviewed cases, including disk/inode
quota probes on a temporary private 128 MiB tmpfs with user quotas. The
normal root mount did not support quotas. The temporary mount is not a
persistent service configuration.

This change joins the V37 durable queue and V38's structured fixed-fixture
runner. One short-lived session and raw Ed25519 public key authorize exactly
one reviewed python-42 job ID and request digest. An authenticated worker
can claim that scoped lease and deliver its actual structured receipt;
the backend owns the expected output. Replays, wrong boot/session/key/job,
conflicting receipts, and expired leases fail closed. Hidden diagnostics
remain redacted. The worker records a durable one-attempt marker *before*
claiming, even if the response is lost; do not remove it to retry.

There is deliberately no production API route, automatic worker start,
real contest enqueue, live DB migration, rating update, or cloud service
activation. The test HTTP listener is local only. Native PostgreSQL CI
uses fabricated test receipts (not a real Azure execution); the real
Azure runner was independently verified at V38. A real cross-host test
requires a dedicated staging database, a short-lived dedicated service,
and the verified private quota-enabled mount. Do not supply the Azure
SSH PEM, production database URL, or other production secrets.

Before any public judge activation: security review of untrusted code
execution, eligible production hosting and costs, real end-to-end staged
execution, recovery/load testing, and explicit deployment approval.
