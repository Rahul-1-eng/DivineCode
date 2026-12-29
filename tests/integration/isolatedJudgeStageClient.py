"""Cross-language transport regression. Local HTTP only; fabricated CI receipt."""
import base64
import http.client
import json
from pathlib import Path
import sys
import tempfile
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"labs/isolate-runner"))
import case_runner as case
import queue_stage_worker as worker

args=json.load(sys.stdin)
key=Ed25519PrivateKey.from_private_bytes(base64.b64decode(args["key"],validate=True))
with tempfile.TemporaryDirectory() as d:
    rpc=worker.QueueRPC("divinecode-judge-stage.onrender.com",args["session"],key,Path(d),
                        connect=lambda:http.client.HTTPConnection("127.0.0.1",args["port"],timeout=5))
    def synthetic(req):
        return case.receipt(req,"EXECUTED",stdout="42\n",exit_code=0,cpu=2,wall=10,memory=4096,complete=True)
    assert worker.once(rpc,Path(d),args["job"],synthetic)=="passed"
print("PASS Python signed HTTP worker -> PostgreSQL queue; fabricated CI receipt")
