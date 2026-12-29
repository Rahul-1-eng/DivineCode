# V34: private HTTPS transport experiment

This is **not** the live DivineCode judge, a remote deployment, or an arbitrary-code execution API. It is a local, educational integration test for the existing ten fixed synthetic fixture IDs. It adds no production route, service, secret, database migration or billing change. The VM remains closed to inbound public connections. The endpoint binds only 127.0.0.1 on a temporary allocated port, has one request handler, does not run in the background after the test, and refuses operation unless all four lab gates are explicitly on.

A temporary private CA issues distinct server and worker certificates for mutual TLS. The client checks the server's CA and hostname; the server requires a CA-signed client certificate. The application protocol additionally authenticates the exact message using the existing HMAC, freshness, nonce, correlation and scope controls. The client sends only bounded frames to one fixed route, never follows redirects, and uses no proxy. The existing immutable lease, journal and no-reexecution semantics remain unchanged. Synthetic fixtures contain no hidden tests, personal data, contestant uploads or real grades.

Local tests make actual TLS connections to a real loopback broker with distinct SQLite journals and a mocked fixture executor. The actual Isolate fixture runner requires the separately verified Azure lab. No external network host is contacted by these tests.

## Regression

    python3 -B -m unittest -v test_runner.py test_lease_lab.py test_https_lab.py

## One supervised Azure session

Use exactly reviewed files verified by SHA-256 in the existing root-owned install directory. The previously installed runner.py is unchanged; lease_lab.py has a small callable transport adapter. Do not replace a running worker or clear old audit state. On the educational VM as the dedicated divine-lab user, create a new mode-0700 state folder beneath its existing private workspace, then run:

    env -i PATH=/usr/bin:/bin LC_ALL=C DIVINE_ISOLATE_LAB_ENABLED=true DIVINE_ISOLATE_LAB_BROKER_ENABLED=true DIVINE_ISOLATE_LAB_WORKER_ENABLED=true DIVINE_ISOLATE_LAB_HTTPS_ENABLED=true /usr/bin/python3 -B /opt/divine-isolate-lab/https_lab.py --state "$state" --all-fixtures

Expected: LAB_ONLY, graded false, ten checks recorded as passed/done, refusal of a missing client certificate, untrusted CA, wrong hostname, invalid HMAC, unauthorized worker operation, replay, and one final idle worker. The ephemeral TLS certificates and temporary CA are removed automatically as the local transport closes. Never print a private key. Retain broker/worker receipts for review; do not re-run blindly if an outcome is ambiguous. If any fixture fails, stop and inspect the reviewed state before proceeding. Deallocate after the session.

## Remaining real integration gates

No cross-host connection is implemented or proved here. Next: an independently authorized staging broker with restricted HTTPS identity, bounded requests and persistent receipts, and a separate outbound worker connecting to that broker. Do not repurpose the local HTTPServer for public serving. Plan a service identity/key provisioning and rotation method (never SSH private keys), and secure deployment, availability, network and resource quotas, monitoring and failure handling. A real public judge requires explicit source/submission scope, separate appropriate hosting authorization and cost review, authenticated admission, isolated compilation and execution, secure hidden-case handling, output comparison, verdict consistency, load tests, security review and controlled rollout. Never use this fixed fixture lab to issue real verdicts or ratings. Student credits are for the educational development/test stage, not a presumed authorization for production use.
