"""Private, gated mTLS synthetic fixture transport. Not a production judge."""

import argparse
import contextlib
import http.client
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import secrets
import sqlite3
import ssl
import subprocess
import tempfile
import threading
import time

import lease_lab as lab

GATE = "DIVINE_ISOLATE_LAB_HTTPS_ENABLED"
ROUTE = "/v1/synthetic-lease"
TIMEOUT = 5


def enabled():
    return all(os.environ.get(k) == "true" for k in (
        GATE, "DIVINE_ISOLATE_LAB_ENABLED",
        "DIVINE_ISOLATE_LAB_BROKER_ENABLED", "DIVINE_ISOLATE_LAB_WORKER_ENABLED"))


def context(ca, cert, key, server=False):
    purpose = ssl.Purpose.CLIENT_AUTH if server else ssl.Purpose.SERVER_AUTH
    ctx = ssl.create_default_context(purpose, cafile=str(ca))
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.verify_mode = ssl.CERT_REQUIRED
    ctx.load_cert_chain(str(cert), str(key))
    return ctx


class HTTPSRPC:
    """Fixed HTTPS route; system/proxy environment and redirects are unused."""
    def __init__(self, hostname, port, ctx):
        if hostname != "localhost" or not 1 <= port <= 65535:
            raise lab.LabError("only loopback lab transport")
        if not ctx.check_hostname or ctx.verify_mode != ssl.CERT_REQUIRED:
            raise lab.LabError("TLS peer verification required")
        self.host, self.port, self.ctx = hostname, port, ctx

    def frame(self, frame):
        if not enabled():
            raise lab.LabError("disabled")
        if len(frame) > lab.MAX_FRAME or not frame.endswith(b"\n"):
            raise lab.LabError("invalid request frame")
        conn = http.client.HTTPSConnection(self.host, self.port, context=self.ctx, timeout=TIMEOUT)
        try:
            conn.request("POST", ROUTE, body=frame, headers={
                "Content-Type": "application/json", "Connection": "close"})
            res = conn.getresponse()
            if res.status != 200 or res.getheader("Content-Type") != "application/json":
                raise lab.LabError("transport rejected")
            if res.getheader("Transfer-Encoding") is not None:
                raise lab.LabError("unexpected framing")
            size = int(res.getheader("Content-Length", "-1"))
            if not 1 <= size <= lab.MAX_FRAME:
                raise lab.LabError("invalid response length")
            body = res.read(size)
            if len(body) != size:
                raise lab.LabError("incomplete response")
            return body
        finally:
            conn.close()

    def __call__(self, key, op, body):
        req = {"protocol":lab.PROTOCOL, "worker":lab.WORKER, "nonce":secrets.token_hex(16),
               "ts":int(time.time()), "op":op, "body":body}
        raw = lab.canonical(lab.sign(key,"request",req))+b"\n"
        response = lab.verify(key,"response",lab.decode(self.frame(raw)))
        lab.fields(response,("protocol","worker","nonce","op","result"))
        if (response["protocol"],response["worker"],response["nonce"],response["op"]) != (
            lab.PROTOCOL,lab.WORKER,req["nonce"],op):
            raise lab.LabError("response correlation failed")
        return response["result"]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *_):
        pass

    def reply(self, code, data):
        self.close_connection = True
        self.send_response(code)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.send_header("Connection","close")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            if not enabled() or self.path != ROUTE:
                raise lab.LabError("scope denied")
            if self.headers.get_all("Content-Type") != ["application/json"] or self.headers.get("Transfer-Encoding") is not None:
                raise lab.LabError("invalid content type or framing")
            values = self.headers.get_all("Content-Length")
            if not values or len(values) != 1 or not values[0].isascii() or not values[0].isdigit() or len(values[0]) > 5:
                raise lab.LabError("bad length")
            size = int(values[0])
            if not 1 <= size <= lab.MAX_FRAME:
                raise lab.LabError("bad length")
            data = self.rfile.read(size)
            if len(data) != size:
                raise lab.LabError("short frame")
            broker = lab.Broker(self.server.state,self.server.key)
            with contextlib.closing(broker.db):
                response = broker.request(lab.decode(data))
            body = lab.canonical(response)+b"\n"
            if len(body) > lab.MAX_FRAME:
                raise lab.LabError("response too large")
            self.reply(200,body)
        except (lab.LabError, ValueError, TypeError, OSError, sqlite3.Error, RecursionError):
            try:
                self.reply(400,b'{"error":"rejected"}\n')
            except OSError:
                pass

    def do_GET(self):
        self.reply(405,b'{"error":"rejected"}\n')


class Server(HTTPServer):
    allow_reuse_address = False

    def __init__(self, state, key, ctx):
        if not enabled() or ctx.verify_mode != ssl.CERT_REQUIRED:
            raise lab.LabError("disabled or client authentication missing")
        self.state, self.key, self.ctx = lab.private_dir(state), key, ctx
        super().__init__(("127.0.0.1",0),Handler)

    def get_request(self):
        raw, addr = super().get_request()
        raw.settimeout(TIMEOUT)
        try:
            return self.ctx.wrap_socket(raw,server_side=True), addr
        except BaseException:
            raw.close()
            raise


def certificates(folder):
    """Ephemeral private CA and distinct client/server certs for loopback only."""
    folder=Path(folder)
    def run(*args):
        subprocess.run(["/usr/bin/openssl",*args],cwd=folder,
                       stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL,check=True,timeout=20,
                       env={"PATH":"/usr/bin:/bin","LC_ALL":"C"})
    run("req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=DivineCode Lab CA",
        "-keyout","ca.key","-out","ca.crt","-addext","basicConstraints=critical,CA:TRUE",
        "-addext","keyUsage=critical,keyCertSign,cRLSign")
    for name, extension in (
        ("server","subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth"),
        ("client","extendedKeyUsage=clientAuth"),
    ):
        run("req","-newkey","rsa:2048","-nodes","-subj","/CN="+("localhost" if name=="server" else "synthetic-worker"),
            "-keyout",name+".key","-out",name+".csr")
        (folder/(name+".ext")).write_text("basicConstraints=critical,CA:FALSE\n"+extension+"\n")
        run("x509","-req","-in",name+".csr","-CA","ca.crt","-CAkey","ca.key","-CAcreateserial",
            "-days","1","-out",name+".crt","-extfile",name+".ext")


def check_rejected(call):
    try:
        call()
    except (lab.LabError, ssl.SSLError, http.client.HTTPException, OSError):
        return True
    return False


def selftest(root, fixtures):
    """Only fixed reviewed fixtures; no server left running when the test ends."""
    if not enabled():
        raise lab.LabError("disabled")
    root=lab.private_dir(root)
    for name in ("broker","worker"):
        (root/name).mkdir(mode=0o700)
    key=secrets.token_bytes(32)
    with tempfile.TemporaryDirectory(prefix="certs.",dir=root) as certs:
        p=Path(certs)
        certificates(p)
        srv=Server(root/"broker",key,context(p/"ca.crt",p/"server.crt",p/"server.key",True))
        thread=threading.Thread(target=srv.serve_forever,kwargs={"poll_interval":0.05},daemon=True)
        thread.start()
        try:
            port=srv.server_port
            rpc=HTTPSRPC("localhost",port,context(p/"ca.crt",p/"client.crt",p/"client.key"))
            # Both TLS client identity and application HMAC must be checked.
            no_cert=ssl.create_default_context(cafile=str(p/"ca.crt"))
            missing=HTTPSRPC("localhost",port,no_cert)
            bad_ca=ssl.create_default_context()
            wrong=HTTPSRPC("localhost",port,bad_ca)
            def wrong_host():
                conn=http.client.HTTPSConnection("127.0.0.1",port,
                    context=context(p/"ca.crt",p/"client.crt",p/"client.key"),timeout=TIMEOUT)
                try:
                    conn.connect()
                finally:
                    conn.close()

            checks={
                "hostname_mismatch":check_rejected(wrong_host),
                "worker_scope_denied":check_rejected(lambda:rpc(key,"enqueue",{})),
                "missing_client_certificate":check_rejected(lambda:missing(key,"claim",{})),
                "untrusted_server":check_rejected(lambda:wrong(key,"claim",{})),
                "invalid_hmac":check_rejected(lambda:rpc(secrets.token_bytes(32),"claim",{})),
            }
            req={"protocol":lab.PROTOCOL,"worker":lab.WORKER,"nonce":secrets.token_hex(16),
                 "ts":int(time.time()),"op":"claim","body":{}}
            frame=lab.canonical(lab.sign(key,"request",req))+b"\n"
            first=lab.verify(key,"response",lab.decode(rpc.frame(frame)))
            checks["replay_rejected"]=first["result"]=={"kind":"idle"} and check_rejected(lambda:rpc.frame(frame))
            if not all(checks.values()):
                raise lab.LabError("TLS negative test failed")
            outcomes=[]
            for fixture in fixtures:
                broker=lab.Broker(root/"broker",key)
                try:
                    job=broker.enqueue(fixture)
                finally:
                    broker.db.close()
                outcome=lab.worker_once(root/"worker",rpc,key)
                broker=lab.Broker(root/"broker",key)
                try:
                    item=next(x for x in broker.inspect() if x["id"]==job)
                finally:
                    broker.db.close()
                outcomes.append({"fixture":fixture,"outcome":outcome,"state":item["state"]})
                if outcome!="passed" or item["state"]!="done" or item["outcome"]!="passed":
                    raise lab.LabError("fixture lifecycle failed")
            checks["idle_after_all"]=lab.worker_once(root/"worker",rpc,key)=="idle"
            if not checks["idle_after_all"]:
                raise lab.LabError("duplicate execution guard failed")
            return {"status":"LAB_ONLY","graded":False,"checks":checks,"fixtures":outcomes}
        finally:
            srv.shutdown()
            srv.server_close()
            thread.join(timeout=TIMEOUT)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state",required=True)
    parser.add_argument("--all-fixtures",action="store_true")
    args=parser.parse_args()
    if not enabled():
        print(json.dumps({"status":"DISABLED","graded":False}))
        return 2
    os.umask(0o077)
    try:
        fixtures=list(lab.FIXTURES) if args.all_fixtures else ["python-42"]
        print(json.dumps(selftest(args.state,fixtures)))
        return 0
    except (lab.LabError, OSError, ValueError, TypeError, ssl.SSLError, sqlite3.Error, subprocess.SubprocessError, http.client.HTTPException):
        print(json.dumps({"status":"LAB_UNAVAILABLE","graded":False}))
        return 2


if __name__=="__main__":
    raise SystemExit(main())
