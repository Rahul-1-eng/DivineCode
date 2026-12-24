# Synthetic broker/worker lifecycle experiment (local review only)

This is a second, independently disabled academic test beside the fixed-fixture Isolate runner. It does not change DivineCode's application, judge providers, production settings, contest data, ratings, or hosting. It adds **no network listener, HTTP route or Azure connection**. The local transport is a bounded subprocess stdin/stdout pipe, deliberately not a deployed TLS endpoint. An initial Unix socket local test was unavailable in the development executor; no socket transport is included.

## Scope and guarantees

- Only the existing ten reviewed synthetic fixture IDs and hashes of their fixed tuples are accepted. No source code, arguments, URLs, file paths, account data, hidden tests, user submissions or expected production results cross the broker boundary. The worker calls the fixed sibling runner with exactly one allowlisted fixture, an empty inherited environment apart from required safe variables, and no shell. The hash binds the fixed fixture revision; separately verify the installed runner and toolchain.
- One global leased job, queue cap 10 including the active lease, max 100 persisted broker records and worker receipts, max 256 recent request nonces. There is no unlimited polling loop, automatic job retry, background service or automatic source execution.
- HMAC-SHA256 covers canonical request/response JSON with different domain strings; the request includes protocol version, one fixed worker identity, unique random nonce, timestamp with a 30-second freshness window, operation and exact body. Nonce and lease state commit in SQLite before reply. A forged, stale, duplicate or unscoped request does not execute anything. Responses correlate to that exact request. The key is a local test-only 32-byte random file, mode 0600, never embedded in source or sent to the fixture runner. The same OS user owns both local state directories in this demonstration, so this is not a cross-host authorization boundary. HMAC is not transport encryption.
- A job leased for 120 seconds has one immutable random lease capability. Completion is idempotent for matching outcome and lease; conflicting or unknown completions are rejected. Expiration sets permanent `unknown`, not queued. A lost claim response may leave a lease unused until expiry; it is not rerun. Worker journals running state before starting the subprocess. If it crashes, a subsequent invocation acknowledges `unknown` without repeating execution. Lost completion acknowledgments retry only the stored completion. Runner wall timeout quarantines the worker for manual host inspection.
- Only `passed`, `failed`, `unavailable`, or `unknown` fixture outcome is persisted. These are self-tests, **not** accepted contest submissions or grades; no program output or secrets are persisted by this broker. The existing runner performs the actual fixture assertions. The fake runner in the test suite is a substitute, not actual sandbox evidence.

## Local tests

```sh
cd labs/isolate-runner
python3 -B -m unittest -v test_runner.py test_lease_lab.py
```

The original runner tests mock Isolate, and the new end-to-end test uses actual CLI subprocesses for broker, worker, and a fake sibling runner, actual framed messages, real separate SQLite databases and a temporary random HMAC key. It proves default-off gates, one synthetic invocation, idle afterward, persisted completion, and rejection of a forged message. Additional tests cover replay, expiration, invalid fixture/digest, queue bounds, lost ack and crash recovery. No real provider or Azure request is made.

## Optional future supervised test on the educational Azure VM

Only after the owner approves a separate short test session, review the signed Isolate package, dedicated nonroot identity, immutable root-owned code, prior runner configuration and exact hashes per README. The original ten V32 wrapper fixture runs were observed separately on the Azure host (Isolate 2.7, Python 3.12.3, GCC 13.3.0, Ubuntu 24.04.5 x64). **No actual lease prototype run has been verified there yet.** Do not expose a port. Run Command can launch an expressly approved local command using the existing private VM agent.

After root-owned installation of both `runner.py` and `lease_lab.py`, the operator may create private, fresh test state and a local temporary random key as the dedicated `divine-lab` user. The following are instructions, not a command that this review runs. Choose a private directory in the dedicated operator-owned state path; do not use the production app directory. Keep each command's environment ephemeral. Example:

```sh
umask 077
d=$(mktemp -d /var/lib/divine-isolate-lab/lease.XXXXXXXX)
mkdir -m 700 "$d/broker" "$d/worker"
head -c 32 /dev/urandom > "$d/lab.key"
chmod 600 "$d/lab.key"
lab=/opt/divine-isolate-lab/lease_lab.py

# Explicitly opt in to broker only and add one reviewed fixture.
env -i PATH=/usr/bin:/bin DIVINE_ISOLATE_LAB_BROKER_ENABLED=true \
  /usr/bin/python3 -B "$lab" enqueue --state "$d/broker" --key "$d/lab.key" --fixture python-42

# All three independent gates must be explicitly enabled for the worker.
env -i PATH=/usr/bin:/bin DIVINE_ISOLATE_LAB_BROKER_ENABLED=true \
  DIVINE_ISOLATE_LAB_WORKER_ENABLED=true DIVINE_ISOLATE_LAB_ENABLED=true \
  /usr/bin/python3 -B "$lab" worker-once --state "$d/worker" --broker-state "$d/broker" --key "$d/lab.key"

env -i PATH=/usr/bin:/bin DIVINE_ISOLATE_LAB_BROKER_ENABLED=true \
  /usr/bin/python3 -B "$lab" inspect --state "$d/broker" --key "$d/lab.key"
```

Expect one `passed` result only if the real reviewed runner checks pass; inspect must show one `done` job. A second worker invocation with no new queued fixture must say `idle`. Do not create another job merely because a request failed; inspect state/lease/runner markers. If worker or sandbox has quarantine or active crash marker, stop and inspect before manually clearing anything. Never print the key. No automatic service or restart is installed. Stop/deallocate the VM immediately after the approved lab session to limit student credit usage; check residual disk/IP costs. Any cleanup of the temporary test state is a separately reviewed operator action, not a broad deletion.

## Separate outbound TLS design (not implemented)

A later review-only nonproduction broker may expose a mutually authenticated TLS endpoint in separately authorized infrastructure; the VM remains outbound-only with no inbound ports. Use pinned trusted broker hostname and CA trust, mTLS/scoped rotating identity (or equivalent explicit short-lived credential), TLS-only, no redirects, egress allowlist, disabled-by-default broker and worker gates, separate broker/worker secrets outside sandboxes, time synchronization and immutable fixture/runtime hashes. Retain bounded authenticated payloads, durable atomic leasing and idempotent completions; use independent DB/identity with no production data, never re-execute on ambiguous delivery. Validate disconnect, process kill, expiry, concurrent requests and credential rotation before any network use. Production judge infrastructure, security review (including total disk/inode quotas, isolation and CVEs), user privacy, pricing/terms and equivalent compiler/runtime/timing fairness require separate decisions; student credits are for academic development/testing, not blanket public production authorization. No rated or hidden test integration should be inferred from these educational results.
