import base64
import json
import tempfile
import unittest
from datetime import datetime,timezone,timedelta
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import case_runner as case
import queue_stage_worker as client

class QueueStageTest(unittest.TestCase):
    def test_signature(self):
        key=Ed25519PrivateKey.generate()
        data=json.loads(client.signed_body(key,{"value":"42\n"}))
        payload=base64.b64decode(data["payload"])
        key.public_key().verify(base64.b64decode(data["signature"]),b"divine-queue-stage-v1\0"+payload)
        self.assertEqual(json.loads(payload),{"value":"42\n"})

    def test_one_attempt_and_receipt(self):
        job="a"*32
        request=case.fixture_request("python-42",job)
        calls=[]
        result=case.receipt(request,"EXECUTED",stdout="42\n",exit_code=0,cpu=2,wall=10,memory=4096,complete=True)
        def rpc(op,body):
            calls.append((op,body))
            return {"kind":"lease","request":request,"leaseId":"b"*32,"expiresAt":(datetime.now(timezone.utc)+timedelta(seconds=120)).isoformat()} if op=="claim" else {"kind":"ack"}
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(client.once(rpc,Path(d),job,lambda r: result),"passed")
            with self.assertRaises(FileExistsError):
                client.once(rpc,Path(d),job,lambda r: self.fail("executed twice"))
        self.assertEqual(calls[1][1]["receipt"],result)
        self.assertEqual(len(calls),2)

    def test_source_scope(self):
        job="a"*32
        with tempfile.TemporaryDirectory() as d:
            def rpc(op,body):
                return {"kind":"lease","request":case.fixture_request("python-42","c"*32),"leaseId":"b"*32,"expiresAt":(datetime.now(timezone.utc)+timedelta(seconds=120)).isoformat()}
            with self.assertRaises(client.lab.LabError):
                client.once(rpc,Path(d),job,lambda r:self.fail("unexpected source executed"))

if __name__=="__main__":
    unittest.main()
