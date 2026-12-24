"""One-session synthetic staging broker and outbound-only worker, disabled by default."""
import argparse
import base64
import contextlib
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import ssl
import tempfile
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

import lease_lab as lab

GATE="DIVINE_STAGE_LAB_ENABLED"
ROUTE="/v1/synthetic-lease"
HOST=re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.onrender\.com\Z")
PREFIX=b"divine-stage-worker-v1\0"
FIXTURE="python-42"
MAX_LIFETIME=3600


def encode_sig(key,session,instance,payload):
    message={"session":session,"instance":instance,"payload":payload}
    return dict(message,signature=base64.b64encode(key.sign(PREFIX+lab.canonical(message))).decode("ascii"))


def check_sig(key,session,instance,envelope):
    lab.fields(envelope,("session","instance","payload","signature"))
    if envelope["session"]!=session or envelope["instance"]!=instance:
        raise lab.LabError("session mismatch")
    if not isinstance(envelope["signature"],str) or len(envelope["signature"])!=88:
        raise lab.LabError("invalid signature")
    raw=base64.b64decode(envelope["signature"],validate=True)
    if len(raw)!=64:
        raise lab.LabError("invalid signature")
    message={k:envelope[k] for k in ("session","instance","payload")}
    key.verify(raw,PREFIX+lab.canonical(message))
    return envelope["payload"]


def public_key(value):
    if not isinstance(value,str) or len(value)!=44:
        raise lab.LabError("expected raw public Ed25519 key")
    return Ed25519PublicKey.from_public_bytes(base64.b64decode(value,validate=True))


def response(start,status,value):
    data=lab.canonical(value)+b"\n"
    start(status,[("Content-Type","application/json"),("Content-Length",str(len(data))),
                  ("Cache-Control","no-store"),("X-Content-Type-Options","nosniff")])
    return [data]


def disabled(environ,start):
    health=environ.get("PATH_INFO")=="/health" and environ.get("REQUEST_METHOD")=="GET"
    return response(start,"200 OK" if health else "503 Service Unavailable",{"status":"disabled","graded":False})


class Stage:
    def __init__(self,state,session,expires,key):
        now=int(time.time())
        if not lab.hexid(session) or type(expires) is not int or not now<expires<=now+MAX_LIFETIME:
            raise lab.LabError("invalid short session")
        self.state=lab.private_dir(state)
        self.session,self.expires,self.pub=session,expires,key
        self.instance=secrets.token_hex(16)
        self.secret=secrets.token_bytes(32) # internal-only broker HMAC
        self.recent=[]
        broker=lab.Broker(self.state,self.secret)
        try:
            # Stable job ID for the session, so a restart cannot introduce a
            # different job for the same supervised worker journal.
            self.job=hashlib.sha256(("stage-v1:"+session+":"+FIXTURE).encode()).hexdigest()[:32]
            with lab.transaction(broker.db):
                if broker.db.execute("SELECT count(*) FROM jobs").fetchone()[0]:
                    raise lab.LabError("fresh broker state required")
                broker.db.execute("INSERT INTO jobs(id,fixture,digest,state) VALUES(?,?,?,'queued')",
                                  (self.job,FIXTURE,lab.FIXTURE_DIGESTS[FIXTURE]))
        finally:
            broker.db.close()

    def __call__(self,environ,start):
        now=int(time.time())
        if now>=self.expires or os.environ.get(GATE)!="true":
            return disabled(environ,start)
        path=environ.get("PATH_INFO")
        method=environ.get("REQUEST_METHOD")
        if path=="/health" and method=="GET":
            return response(start,"200 OK",{"status":"ready","graded":False,"instance":self.instance})
        if path!=ROUTE or method!="POST" or environ.get("QUERY_STRING"):
            return response(start,"404 Not Found",{"status":"rejected"})
        # Single process / one synchronous worker only; fixed wall window and
        # cap on authentication operations. No job sources or admin routes.
        self.recent=[t for t in self.recent if now-t<60]
        if len(self.recent)>=60:
            return response(start,"429 Too Many Requests",{"status":"rejected"})
        self.recent.append(now)
        try:
            if environ.get("CONTENT_TYPE")!="application/json" or environ.get("HTTP_TRANSFER_ENCODING"):
                raise lab.LabError("invalid framing")
            length=environ.get("CONTENT_LENGTH","")
            if not length.isascii() or not length.isdigit() or len(length)>5 or not 1<=int(length)<=lab.MAX_FRAME:
                raise lab.LabError("invalid length")
            data=environ["wsgi.input"].read(int(length))
            if len(data)!=int(length):
                raise lab.LabError("short frame")
            req=check_sig(self.pub,self.session,self.instance,lab.decode(data))
            broker=lab.Broker(self.state,self.secret)
            try:
                signed=broker.request(lab.sign(self.secret,"request",req))
                result=lab.verify(self.secret,"response",signed)
            finally:
                broker.db.close()
            # TLS authenticates the specific staging origin. The wrapper binds
            # the response to this precise boot and session.
            return response(start,"200 OK",{"session":self.session,"instance":self.instance,"payload":result})
        except (lab.LabError, InvalidSignature, ValueError, TypeError, KeyError,
                OSError, sqlite3.Error, RecursionError):
            return response(start,"400 Bad Request",{"status":"rejected"})


def make_app():
    if os.environ.get(GATE)!="true":
        return disabled
    try:
        state=Path(tempfile.mkdtemp(prefix="divine-stage."))
        state.chmod(0o700)
        return Stage(state,os.environ["DIVINE_STAGE_SESSION"],int(os.environ["DIVINE_STAGE_EXPIRES"]),
                     public_key(os.environ["DIVINE_STAGE_WORKER_PUBLIC"]))
    except (lab.LabError,KeyError,ValueError,TypeError,OSError,sqlite3.Error):
        return disabled


class StageRPC:
    def __init__(self,hostname,session,private,state,connect=None):
        if not HOST.fullmatch(hostname) or not lab.hexid(session):
            raise lab.LabError("invalid pinned staging origin")
        self.host,self.session,self.private=hostname,session,private
        self.state=lab.private_dir(state)
        self.ctx=ssl.create_default_context()
        self.ctx.minimum_version=ssl.TLSVersion.TLSv1_2
        self.connect=connect or (lambda:http.client.HTTPSConnection(self.host,443,timeout=10,context=self.ctx))
        marker=self.state/"stage-instance"
        data=self.request("GET","/health")
        lab.fields(data,("status","graded","instance"))
        if data["status"]!="ready" or data["graded"] is not False or not lab.hexid(data["instance"]):
            raise lab.LabError("stage unavailable")
        self.instance=data["instance"]
        expected=(self.host+"\n"+self.session+"\n"+self.instance+"\n").encode()
        try:
            fd=os.open(marker,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        except FileExistsError:
            if lab.private_file(marker,len(expected))!=expected:
                raise lab.LabError("broker restarted or session changed; do not replay")
        else:
            with os.fdopen(fd,"wb") as f:
                f.write(expected)
                f.flush()
                os.fsync(f.fileno())

    def request(self,method,path,body=None):
        conn=self.connect()
        try:
            conn.request(method,path,body=body,headers={"Content-Type":"application/json","Connection":"close"})
            res=conn.getresponse()
            if res.status!=200 or res.getheader("Content-Type")!="application/json" or res.getheader("Content-Encoding","identity").lower()!="identity":
                raise lab.LabError("stage request rejected")
            transfer=res.getheader("Transfer-Encoding")
            length_header=res.getheader("Content-Length")
            if transfer is not None:
                # Render's HTTPS edge may replace Content-Length with chunked
                # framing. HTTPResponse decodes chunks; cap decoded bytes.
                if transfer.lower()!="chunked" or length_header is not None:
                    raise lab.LabError("ambiguous response framing")
                data=res.read(lab.MAX_FRAME+1)
                if not 1<=len(data)<=lab.MAX_FRAME:
                    raise lab.LabError("invalid response size")
            else:
                length=int(length_header or "-1")
                if not 1<=length<=lab.MAX_FRAME:
                    raise lab.LabError("invalid response size")
                data=res.read(length)
                if len(data)!=length:
                    raise lab.LabError("short response")
            return lab.decode(data)
        finally:
            conn.close()

    def __call__(self,_key,op,body):
        req={"protocol":lab.PROTOCOL,"worker":lab.WORKER,"nonce":secrets.token_hex(16),
             "ts":int(time.time()),"op":op,"body":body}
        envelope=encode_sig(self.private,self.session,self.instance,req)
        data=self.request("POST",ROUTE,lab.canonical(envelope)+b"\n")
        lab.fields(data,("session","instance","payload"))
        if data["session"]!=self.session or data["instance"]!=self.instance:
            raise lab.LabError("stage response instance mismatch")
        res=data["payload"]
        lab.fields(res,("protocol","worker","nonce","op","result"))
        if (res["protocol"],res["worker"],res["nonce"],res["op"])!=(lab.PROTOCOL,lab.WORKER,req["nonce"],op):
            raise lab.LabError("stage response correlation failed")
        if not isinstance(res["result"],dict):
            raise lab.LabError("invalid result")
        if op=="claim" and res["result"].get("kind")=="lease":
            expected=hashlib.sha256(("stage-v1:"+self.session+":"+FIXTURE).encode()).hexdigest()[:32]
            if res["result"].get("fixture")!=FIXTURE or res["result"].get("id")!=expected:
                raise lab.LabError("stage scope mismatch")
        return res["result"]


def make_key(path):
    # Generate raw public key; private key never leaves owner-only file.
    key=Ed25519PrivateKey.generate()
    raw=key.private_bytes(serialization.Encoding.Raw,serialization.PrivateFormat.Raw,
                          serialization.NoEncryption())
    fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"wb") as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    pub=key.public_key().public_bytes(serialization.Encoding.Raw,serialization.PublicFormat.Raw)
    return base64.b64encode(pub).decode("ascii")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("keygen","worker-once"))
    parser.add_argument("--state",required=True)
    parser.add_argument("--host")
    parser.add_argument("--session")
    args=parser.parse_args()
    os.umask(0o077)
    if os.environ.get(GATE)!="true":
        print(json.dumps({"status":"DISABLED","graded":False}))
        return 2
    try:
        state=lab.private_dir(args.state)
        path=state/"worker.key"
        if args.action=="keygen":
            if args.host or args.session:
                raise lab.LabError("unexpected options")
            print(json.dumps({"status":"PUBLIC_KEY_ONLY","public_key":make_key(path)}))
            return 0
        if any(os.environ.get(k)!="true" for k in ("DIVINE_ISOLATE_LAB_ENABLED","DIVINE_ISOLATE_LAB_BROKER_ENABLED","DIVINE_ISOLATE_LAB_WORKER_ENABLED")):
            raise lab.LabError("worker disabled")
        key=Ed25519PrivateKey.from_private_bytes(lab.private_file(path,32))
        rpc=StageRPC(args.host,args.session,key,state)
        outcome=lab.worker_once(state,rpc,b"")
        print(json.dumps({"status":"LAB_ONLY","graded":False,"outcome":outcome,"instance":rpc.instance}))
        return 0 if outcome in ("passed","idle") else 2
    except (lab.LabError,InvalidSignature,OSError,ValueError,TypeError,KeyError,AttributeError,sqlite3.Error,http.client.HTTPException):
        print(json.dumps({"status":"LAB_UNAVAILABLE","graded":False}))
        return 2


# Gunicorn factory called once in the sole synchronous worker.
if __name__=="__main__":
    raise SystemExit(main())
