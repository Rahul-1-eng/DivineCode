import base64
import contextlib
import http.client
import io
import os
from pathlib import Path
import secrets
import ssl
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from wsgiref.simple_server import make_server, WSGIRequestHandler

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import https_lab
import lease_lab as lab
import staging_lab as stage


class Quiet(WSGIRequestHandler):
    def log_message(self,*_):
        pass


class StageTests(unittest.TestCase):
    def test_default_disabled(self):
        with patch.dict(os.environ,{},clear=True):
            app=stage.make_app()
            statuses=[]
            result=app({"PATH_INFO":"/health","REQUEST_METHOD":"GET"},lambda s,h:statuses.append(s))
            self.assertEqual(statuses,["200 OK"])
            self.assertEqual(lab.decode(result[0])["status"],"disabled")

    def test_public_key_only_and_exclusive_file(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"k"
            pub=stage.make_key(p)
            self.assertEqual(len(pub),44)
            self.assertEqual(p.stat().st_mode & 0o777,0o600)
            key=Ed25519PrivateKey.from_private_bytes(lab.private_file(p,32))
            sig=stage.encode_sig(key,"s","i",{"fixture":"python-42"})
            self.assertEqual(stage.check_sig(stage.public_key(pub),"s","i",sig),{"fixture":"python-42"})
            with self.assertRaises(FileExistsError):
                stage.make_key(p)

    def test_render_chunked_response_framing(self):
        class Wire:
            def __init__(self, data):
                self.data=data
            def makefile(self,*_):
                return io.BytesIO(self.data)

        class Conn:
            def __init__(self,wire):
                self.wire=wire
            def request(self,*_,**__):
                pass
            def getresponse(self):
                res=http.client.HTTPResponse(Wire(self.wire))
                res.begin()
                return res
            def close(self):
                pass

        rpc=stage.StageRPC.__new__(stage.StageRPC)
        payload=b'{"status":"ready"}\n'
        head=b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n"
        def wire(message, extra=b""):
            return head+extra+b"\r\n"+format(len(message),"x").encode()+b"\r\n"+message+b"\r\n0\r\n\r\n"
        rpc.connect=lambda:Conn(wire(payload))
        self.assertEqual(rpc.request("GET","/health"),{"status":"ready"})
        rpc.connect=lambda:Conn(wire(b"x"*(lab.MAX_FRAME+1)))
        with self.assertRaises(lab.LabError):
            rpc.request("GET","/health")
        rpc.connect=lambda:Conn(wire(payload,b"Content-Length: 20\r\n"))
        with self.assertRaises(lab.LabError):
            rpc.request("GET","/health")

    def test_real_https_staging_worker(self):
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,{stage.GATE:"true"},clear=True):
            root=Path(d)
            for name in ("broker","worker","alt","cert","restart"):
                (root/name).mkdir(mode=0o700)
            key=Ed25519PrivateKey.generate()
            session=secrets.token_hex(16)
            broker=stage.Stage(root/"broker",session,int(time.time())+1800,key.public_key())
            https_lab.certificates(root/"cert")
            p=root/"cert"
            ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.load_cert_chain(p/"server.crt",p/"server.key")
            client=ssl.create_default_context(cafile=str(p/"ca.crt"))
            server=make_server("127.0.0.1",0,broker,handler_class=Quiet)
            server.socket=ctx.wrap_socket(server.socket,server_side=True)
            thread=threading.Thread(target=server.serve_forever,kwargs={"poll_interval":0.05},daemon=True)
            thread.start()
            try:
                connect=lambda:http.client.HTTPSConnection("localhost",server.server_port,context=client,timeout=3)
                rpc=stage.StageRPC("test-stage.onrender.com",session,key,root/"worker",connect)
                wrong=stage.StageRPC("test-stage.onrender.com",session,Ed25519PrivateKey.generate(),root/"alt",connect)
                with self.assertRaises(lab.LabError):
                    wrong(b"","claim",{})
                with self.assertRaises(lab.LabError):
                    rpc(b"","enqueue",{})
                req={"protocol":lab.PROTOCOL,"worker":lab.WORKER,"nonce":secrets.token_hex(16),
                     "ts":int(time.time())-100,"op":"claim","body":{}}
                frame=lab.canonical(stage.encode_sig(key,session,rpc.instance,req))+b"\n"
                with self.assertRaises(lab.LabError):
                    rpc.request("POST",stage.ROUTE,frame)
                # Prove nonce replay without claiming the queued fixture: use
                # an unknown completion with no valid lease; signed response is rejected.
                req={"protocol":lab.PROTOCOL,"worker":lab.WORKER,"nonce":secrets.token_hex(16),
                     "ts":int(time.time()),"op":"complete","body":{"id":"0"*32,"lease":"1"*32,"outcome":"passed"}}
                frame=lab.canonical(stage.encode_sig(key,session,rpc.instance,req))+b"\n"
                self.assertEqual(rpc.request("POST",stage.ROUTE,frame)["payload"]["result"],{"kind":"rejected"})
                with self.assertRaises(lab.LabError):
                    rpc.request("POST",stage.ROUTE,frame)
                with patch.object(lab,"run_fixed_fixture",return_value="passed") as run:
                    self.assertEqual(lab.worker_once(root/"worker",rpc,b""),"passed")
                    self.assertEqual(lab.worker_once(root/"worker",rpc,b""),"idle")
                    self.assertEqual(run.call_count,1)
                    self.assertEqual(run.call_args.args,("python-42",))
                with contextlib.closing(lab.Broker(root/"broker",broker.secret).db) as db:
                    row=db.execute("SELECT state,outcome FROM jobs").fetchone()
                    self.assertEqual(tuple(row),("done","passed"))
                # New boot must not silently reuse the worker journal.
                new=stage.Stage(root/"restart",session,int(time.time())+1800,key.public_key())
                self.assertEqual(broker.job,new.job)
                server.set_app(new)
                with self.assertRaises(lab.LabError):
                    stage.StageRPC("test-stage.onrender.com",session,key,root/"worker",connect)
                new.expires=int(time.time())-1
                self.assertEqual(rpc.request("GET","/health")["status"],"disabled")
                with self.assertRaises(lab.LabError):
                    rpc(b"","claim",{})
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)


if __name__=="__main__":
    unittest.main()
