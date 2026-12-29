# V35 cross-host staging prototype — review only

The V32–V34 educational Azure lab verified ten fixed fixtures, durable local job receipts, and loopback mutual TLS. This adds a separate transport prototype for a **single** synthetic job (`python-42`). It neither imports the production app nor changes DivineCode's Render service, contest data, hidden tests, database, scoring or ratings. There is no arbitrary source path and no public code-execution endpoint.

## Transport design

The staging host terminates HTTPS with a valid certificate for its exact approved Render hostname. The outbound-only VM worker verifies that hostname against its system trust store, uses one fixed route, ignores proxy environment variables and never follows a redirect. Render terminates TLS, so this stage uses an Ed25519 application signature rather than claiming end-to-end mTLS: generate the new private worker key locally in its owner-only Azure state directory. Only the base64 raw **public** key is passed to the staging configuration. Never copy the private key or the VM SSH .pem file elsewhere. The signature binds the exact reviewed protocol request, session and broker boot instance. The broker's in-process HMAC adapter reuses the V33 authenticated broker lease, nonce, scope and expiry checks. The HTTPS response is tied to the origin, boot, session, request nonce and operation.

One synchronous Gunicorn worker owns one short-lived session (maximum hour). No service configured by this code itself. Admission accepts exactly one fixture and deterministic session job ID. If the host restarts and ephemeral SQLite disappears, the same job ID is not a new job; the worker's original private journal also pins the boot instance and refuses to continue across a changed boot. Do not create a fresh worker directory to retry the same session. The free Render filesystem is ephemeral and is **not** suitable for production judging or reliable crash recovery; a missing receipt is an unresolved outcome. The test is supervised, time-limited, no polling loop, no source upload. A new session requires explicit review. Disable or suspend the staging service after verification.

## Development regression

    python3 -m pip install -r requirements-stage.txt
    python3 -B -m unittest -v test_runner.py test_lease_lab.py test_https_lab.py test_staging_lab.py

The staged protocol tests use real local TLS with a mocked fixture runner. They cover rejected wrong keys, scope, stale and replayed messages, matching job/receipt, idle, restart rejection and expiry. Actual pinned Gunicorn with TLS was also smoke-tested locally with a mocked runner. Cross-host connectivity and the real Azure worker are not yet verified.

## Proposed separate free staging service (requires operator approval)

Use a new free Render web service only for the short educational experiment. Root directory: `labs/isolate-runner`. Draft review branch only; disable automatic deploys; no existing service changes, production env groups, database credentials, paid disk or shared queues.

Build: `python -m pip install -r requirements-stage.txt`

Start: `python -m gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 1 --worker-class sync --timeout 20 --limit-request-line 512 --limit-request-fields 32 --limit-request-field_size 1024 'staging_lab:make_app()'`

Health path: `/health` returns 200 with disabled or ready (no private data). Default disabled. For one approved session set `DIVINE_STAGE_LAB_ENABLED=true`, `DIVINE_STAGE_SESSION` to a fresh 32 lowercase hexadecimal session ID, `DIVINE_STAGE_EXPIRES` to an epoch time no more than 3600 seconds in the future, and `DIVINE_STAGE_WORKER_PUBLIC` to the generated 44-character public key. Readiness must show ready and a boot instance before invoking a worker. No private key or production secrets.

## Azure operator

Use installed Ubuntu package `python3-cryptography` (official repository if absent), and only hash-verified reviewed Python files installed root-owned. As the existing `divine-lab` user, in one fresh mode-0700 state directory under its approved private workspace:

    env -i PATH=/usr/bin:/bin DIVINE_STAGE_LAB_ENABLED=true /usr/bin/python3 -B /opt/divine-isolate-lab/staging_lab.py keygen --state "$state"

Only the public key is emitted. Keep the state directory and private key. After the exact approved staging origin and session are configured and ready:

    env -i PATH=/usr/bin:/bin LC_ALL=C DIVINE_STAGE_LAB_ENABLED=true DIVINE_ISOLATE_LAB_ENABLED=true DIVINE_ISOLATE_LAB_BROKER_ENABLED=true DIVINE_ISOLATE_LAB_WORKER_ENABLED=true /usr/bin/python3 -B /opt/divine-isolate-lab/staging_lab.py worker-once --state "$state" --host "$approved_host" --session "$session"

Expect one passed outcome and then idle when the same command runs once more; if there is a transport error, restart or ambiguity, stop, inspect the retained receipt, do not retry automatically. Stop/deallocate the Azure VM and suspend staging after the experiment. A real production connection, hosting approval, durable broker and arbitrary-submission safety review are separate work.

