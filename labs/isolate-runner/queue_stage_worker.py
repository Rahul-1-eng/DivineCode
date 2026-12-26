"""One-shot outbound-only client for the reviewed V39 synthetic case.
Does not open a listener, accept source from the command line, or grade users.
"""
import argparse
import base64
import http.client
import json
from datetime import datetime, timezone
import os
import secrets
import time

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import case_runner as case
import lease_lab as lab
import staging_lab as stage

PROTOCOL = "divine-queue-stage-v1"
ROUTE = "/v1/synthetic-case"
GATE = "DIVINE_QUEUE_STAGE_ENABLED"


def signed_body(private, payload):
    raw = lab.canonical(payload)
    return lab.canonical({
        "payload": base64.b64encode(raw).decode("ascii"),
        "signature": base64.b64encode(private.sign(PROTOCOL.encode()+b"\0"+raw)).decode("ascii"),
    })


class QueueRPC(stage.StageRPC):
    def __call__(self, op, body):
        nonce = secrets.token_hex(16)
        p = {"protocol": PROTOCOL, "session": self.session, "instance": self.instance,
             "nonce": nonce, "ts": int(time.time()), "op": op, "body": body}
        res = self.request("POST", ROUTE, signed_body(self.private, p))
        lab.fields(res, ("protocol", "session", "instance", "nonce", "op", "graded", "result"))
        if (res["protocol"], res["session"], res["instance"], res["nonce"], res["op"], res["graded"]) != (
                PROTOCOL, self.session, self.instance, nonce, op, False):
            raise lab.LabError("stage response correlation failed")
        if res["graded"] is not False or type(res["result"]) is not dict:
            raise lab.LabError("invalid response")
        return res["result"]


def once(rpc, state, job_id, execute):
    # Reserve before sending the claim. Any interrupted or lost response
    # requires supervised review, never a second execution.
    marker = state/"queue-attempt"
    fd = os.open(marker, os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(b"one supervised attempt\n")
        f.flush()
        os.fsync(f.fileno())
    dirfd = os.open(state, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        os.fsync(dirfd)
    finally:
        os.close(dirfd)
    lease = rpc("claim", {})
    lab.fields(lease, ("kind", "request", "leaseId", "expiresAt"))
    if lease["kind"] != "lease" or not lab.hexid(lease["leaseId"]) or not isinstance(lease["expiresAt"], str):
        raise lab.LabError("unavailable lease")
    expiry = datetime.fromisoformat(lease["expiresAt"].replace("Z","+00:00"))
    if expiry.tzinfo is None or (expiry-datetime.now(timezone.utc)).total_seconds() < 45:
        raise lab.LabError("lease too close to expiry")
    req = lease["request"]
    if case.check_request(req) != "python-42" or req != case.fixture_request("python-42", job_id):
        raise lab.LabError("unexpected leased source")
    receipt = execute(req)
    if not case.match_fixture("python-42", receipt):
        # The real receipt is not fabricated; no claim of success.
        raise lab.LabError("fixture did not pass; review required")
    ack = rpc("complete", {"jobId": job_id, "leaseId": lease["leaseId"], "receipt": receipt})
    lab.fields(ack, ("kind",))
    if ack["kind"] != "ack":
        raise lab.LabError("receipt not acknowledged")
    return "passed"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--state", required=True)
    p.add_argument("--host", required=True)
    p.add_argument("--session", required=True)
    p.add_argument("--job", required=True)
    args = p.parse_args()
    os.umask(0o077)
    if any(os.environ.get(k)!="true" for k in (GATE, stage.GATE, case.GATE, "DIVINE_ISOLATE_LAB_ENABLED")) or not lab.hexid(args.job):
        print(json.dumps({"status":"DISABLED","graded":False}))
        return 2
    try:
        cfg = case.preflight()
        state = lab.private_dir(args.state)
        key = Ed25519PrivateKey.from_private_bytes(lab.private_file(state/"worker.key", 32))
        rpc = QueueRPC(args.host, args.session, key, state)
        result = once(rpc, state, args.job, lambda req: case.execute(req,cfg))
        print(json.dumps({"status":"LAB_ONLY","graded":False,"outcome":result}))
        return 0
    except (lab.LabError, case.runner.LabError, OSError, ValueError, KeyError, TypeError,
            http.client.HTTPException):
        print(json.dumps({"status":"LAB_UNAVAILABLE","graded":False}))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
