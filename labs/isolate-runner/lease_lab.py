"""Disabled-by-default, subprocess-pipe-only synthetic academic lease experiment."""
import argparse
import contextlib
import fcntl
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import stat
import subprocess
import sys
import time

from runner import FIXTURES

PROTOCOL = "divine-synthetic-lease-v1"
WORKER = "academic-worker-1"
MAX_FRAME = 4096
MAX_QUEUE = 10
MAX_HISTORY = 100
SKEW = 30
LEASE_SECONDS = 120
OUTCOMES = {"passed", "failed", "unavailable", "unknown"}
HEX = re.compile(r"[a-f0-9]{32}\Z")
FIXTURE_DIGESTS = {
    name: hashlib.sha256(json.dumps(value, separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()
    for name, value in FIXTURES.items()
}


class LabError(Exception):
    pass


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
                      allow_nan=False).encode("ascii")


def strict_pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise LabError("duplicate field")
        result[key] = value
    return result


def decode(data):
    if len(data) > MAX_FRAME or not data.endswith(b"\n"):
        raise LabError("invalid bounded frame")
    return json.loads(data, object_pairs_hook=strict_pairs)


def fields(value, expected):
    if not isinstance(value, dict) or set(value) != set(expected):
        raise LabError("unexpected fields")


def hexid(value):
    return isinstance(value, str) and bool(HEX.fullmatch(value))


def sign(key, direction, value):
    return {"payload":value, "mac":hmac.new(key, direction.encode()+b"\0"+canonical(value),
                                           hashlib.sha256).hexdigest()}


def verify(key, direction, envelope):
    fields(envelope, ("payload","mac"))
    if not isinstance(envelope["mac"], str) or not re.fullmatch(r"[a-f0-9]{64}", envelope["mac"]):
        raise LabError("invalid authentication")
    value = envelope["payload"]
    if not hmac.compare_digest(sign(key,direction,value)["mac"], envelope["mac"]):
        raise LabError("invalid authentication")
    return value


def private_dir(path):
    p = Path(path)
    s = p.lstat()
    if p.resolve(strict=True) != p.absolute() or not stat.S_ISDIR(s.st_mode) or s.st_uid != os.getuid() or s.st_mode & 0o077:
        raise LabError("private owner-only directory required")
    return p.absolute()


def private_file(path, size=None):
    fd = os.open(path, os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise LabError("private owner-only file required")
        if size is not None:
            b=f.read(size+1)
            if len(b)!=size:
                raise LabError("invalid key size")
            return b


@contextlib.contextmanager
def lock(path):
    fd=os.open(path,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"wb") as f:
        s=os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_nlink!=1 or s.st_mode&0o077:
            raise LabError("unsafe lock")
        try:
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            raise LabError("busy") from None
        yield


def connect_db(path, schema):
    try:
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_RDWR|os.O_NOFOLLOW,0o600)
    except FileExistsError:
        private_file(path)
    else:
        os.close(fd)
    db=sqlite3.connect(path,timeout=2,isolation_level=None)
    db.row_factory=sqlite3.Row
    db.execute("PRAGMA journal_mode=DELETE")
    db.execute("PRAGMA synchronous=FULL")
    db.executescript(schema)
    return db


@contextlib.contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        db.rollback()
        raise
    else:
        db.commit()


BROKER_SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, fixture TEXT NOT NULL, digest TEXT NOT NULL,
 state TEXT NOT NULL, lease TEXT UNIQUE, expires INTEGER, outcome TEXT
);
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, ts INTEGER NOT NULL);
"""
WORKER_SCHEMA = """
CREATE TABLE IF NOT EXISTS receipts (
 id TEXT PRIMARY KEY, lease TEXT UNIQUE NOT NULL, fixture TEXT NOT NULL,
 digest TEXT NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, outcome TEXT
);
"""


class Broker:
    def __init__(self,path,key):
        self.db=connect_db(path/"broker.sqlite3",BROKER_SCHEMA)
        self.key=key

    def expire(self,now):
        self.db.execute("UPDATE jobs SET state='unknown', outcome='unknown' WHERE state='leased' AND expires<=?",(now,))

    def enqueue(self,fixture):
        if fixture not in FIXTURES:
            raise LabError("only fixed synthetic fixture IDs")
        with transaction(self.db):
            self.expire(int(time.time()))
            if self.db.execute("SELECT count(*) FROM jobs").fetchone()[0]>=MAX_HISTORY:
                raise LabError("lab history full; no automatic deletion")
            if self.db.execute("SELECT count(*) FROM jobs WHERE state IN ('queued','leased')").fetchone()[0]>=MAX_QUEUE:
                raise LabError("queue full")
            job=secrets.token_hex(16)
            self.db.execute("INSERT INTO jobs(id,fixture,digest,state) VALUES(?,?,?,'queued')",
                            (job,fixture,FIXTURE_DIGESTS[fixture]))
            return job

    def inspect(self):
        with transaction(self.db):
            self.expire(int(time.time()))
            return [dict(row) for row in self.db.execute("SELECT id,fixture,state,outcome FROM jobs ORDER BY rowid")]

    def request(self,envelope,now=None):
        now=int(time.time()) if now is None else now
        req=verify(self.key,"request",envelope)
        fields(req,("protocol","worker","nonce","ts","op","body"))
        if req["protocol"]!=PROTOCOL or req["worker"]!=WORKER or not hexid(req["nonce"]) or type(req["ts"]) is not int or abs(now-req["ts"])>SKEW:
            raise LabError("invalid request identity/time")
        op=req["op"]
        body=req["body"]
        if op=="claim":
            fields(body,())
        elif op=="complete":
            fields(body,("id","lease","outcome"))
            if not hexid(body["id"]) or not hexid(body["lease"]) or not isinstance(body["outcome"],str) or body["outcome"] not in OUTCOMES:
                raise LabError("invalid completion")
        else:
            raise LabError("worker scope denied")
        # Commit nonce and state update before sending response. Invalid/replayed
        # requests cannot mutate a job, and a lost response never requeues it.
        with transaction(self.db):
            self.db.execute("DELETE FROM nonces WHERE ts<?",(now-SKEW,))
            if self.db.execute("SELECT count(*) FROM nonces").fetchone()[0]>=256:
                raise LabError("request cap")
            try:
                self.db.execute("INSERT INTO nonces VALUES(?,?)",(req["nonce"],req["ts"]))
            except sqlite3.IntegrityError:
                raise LabError("replay rejected") from None
            self.expire(now)
            if op=="claim":
                result=self.claim(now)
            else:
                result=self.complete(body)
        return sign(self.key,"response",{"protocol":PROTOCOL,"worker":WORKER,
                                          "nonce":req["nonce"],"op":op,"result":result})

    def claim(self,now):
        if self.db.execute("SELECT 1 FROM jobs WHERE state='leased'").fetchone():
            return {"kind":"busy"}
        row=self.db.execute("SELECT id,fixture,digest FROM jobs WHERE state='queued' ORDER BY rowid LIMIT 1").fetchone()
        if not row:
            return {"kind":"idle"}
        if row["digest"]!=FIXTURE_DIGESTS.get(row["fixture"]):
            raise LabError("unreviewed fixture revision")
        lease=secrets.token_hex(16)
        expires=now+LEASE_SECONDS
        self.db.execute("UPDATE jobs SET state='leased',lease=?,expires=? WHERE id=?",(lease,expires,row["id"]))
        return {"kind":"lease","id":row["id"],"fixture":row["fixture"],"digest":row["digest"],
                "lease":lease,"expires":expires}

    def complete(self,body):
        row=self.db.execute("SELECT state,lease,outcome FROM jobs WHERE id=?",(body["id"],)).fetchone()
        if not row or row["lease"]!=body["lease"]:
            return {"kind":"rejected"}
        if row["state"]=="unknown":
            return {"kind":"expired"}
        if row["state"]=="done":
            return {"kind":"ack"} if row["outcome"]==body["outcome"] else {"kind":"rejected"}
        if row["state"]!="leased":
            return {"kind":"rejected"}
        self.db.execute("UPDATE jobs SET state='done',outcome=? WHERE id=?",(body["outcome"],body["id"]))
        return {"kind":"ack"}


def rpc(endpoint,key,op,body):
    """Local broker by default; explicit callable transport for a gated lab."""
    if callable(endpoint):
        return endpoint(key,op,body)
    broker_state,keyfile=endpoint
    req={"protocol":PROTOCOL,"worker":WORKER,"nonce":secrets.token_hex(16),
         "ts":int(time.time()),"op":op,"body":body}
    command=[sys.executable,"-B",str(Path(__file__).resolve()),"broker-request",
             "--state",str(broker_state),"--key",str(keyfile)]
    env={"PATH":"/usr/bin:/bin","LC_ALL":"C",
         "DIVINE_ISOLATE_LAB_BROKER_ENABLED":"true"}
    result=subprocess.run(command,input=canonical(sign(key,"request",req))+b"\n",
                          stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                          env=env,timeout=5,check=False,close_fds=True,cwd="/")
    if result.returncode:
        raise LabError("broker request unavailable")
    response=verify(key,"response",decode(result.stdout))
    fields(response,("protocol","worker","nonce","op","result"))
    if (response["protocol"],response["worker"],response["nonce"],response["op"])!=(PROTOCOL,WORKER,req["nonce"],op):
        raise LabError("response correlation failed")
    return response["result"]


def validate_lease(value):
    fields(value,("kind","id","lease","fixture","digest","expires"))
    fixture=value["fixture"]
    if value["kind"]!="lease" or not hexid(value["id"]) or not hexid(value["lease"]) or not isinstance(fixture,str) or fixture not in FIXTURE_DIGESTS or value["digest"]!=FIXTURE_DIGESTS[fixture] or type(value["expires"]) is not int or not 0<value["expires"]-int(time.time())<=LEASE_SECONDS:
        raise LabError("invalid or expired fixture lease")


def run_fixed_fixture(fixture):
    # Fixed sibling runner, no broker-supplied file path, args or code. The
    # reviewed runner independently enforces its synthetic fixture allowlist.
    if fixture not in FIXTURES:
        raise LabError("unknown fixture")
    script=Path(__file__).resolve().with_name("runner.py")
    env={"PATH":"/usr/bin:/bin","LC_ALL":"C","DIVINE_ISOLATE_LAB_ENABLED":"true"}
    try:
        result=subprocess.run([sys.executable,"-B",str(script),fixture],env=env,
                              stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                              timeout=70,check=False,close_fds=True,cwd="/")
        # Trusted runner's output is bounded by its own fixture limits.
        if len(result.stdout)>300000:
            return "unavailable"
        value=json.loads(result.stdout)
        if not isinstance(value,dict) or value.get("graded") is not False:
            return "unavailable"
        if result.returncode==2 and value.get("status")=="LAB_UNAVAILABLE":
            return "unavailable"
        if value.get("fixture")!=fixture or value.get("mode")!="synthetic-academic-lab":
            return "unavailable"
        if result.returncode==0 and value.get("fixture_passed") is True and value.get("status")==FIXTURES[fixture][3]:
            return "passed"
        if result.returncode==1 and value.get("fixture_passed") is False:
            return "failed"
        return "unavailable"
    except subprocess.TimeoutExpired:
        # Do not replay; stop further polling until operator checks sandbox
        # quarantine and host process state. The receipt remains running.
        raise LabError("runner timeout; inspect host") from None
    except (OSError,ValueError):
        return "unavailable"


def worker_once(path,endpoint,key):
    with lock(path/"worker.lock"), contextlib.closing(connect_db(path/"worker.sqlite3",WORKER_SCHEMA)) as db:
        if (path/"quarantine").exists():
            raise LabError("worker quarantined; operator must inspect host")
        pending=db.execute("SELECT * FROM receipts WHERE state!='ack'").fetchall()
        if len(pending)>1:
            raise LabError("invalid worker journal")
        if pending:
            row=pending[0]
            # Crash/ambiguous execution => unknown, never start again.
            if row["state"]=="running":
                with transaction(db):
                    db.execute("UPDATE receipts SET state='complete',outcome='unknown' WHERE id=?",(row["id"],))
                row=db.execute("SELECT * FROM receipts WHERE id=?",(row["id"],)).fetchone()
            return finish(db,endpoint,key,row)
        if db.execute("SELECT count(*) FROM receipts").fetchone()[0]>=MAX_HISTORY:
            raise LabError("worker history full")
        lease=rpc(endpoint,key,"claim",{})
        if lease in ({"kind":"idle"},{"kind":"busy"}):
            return lease["kind"]
        validate_lease(lease)
        # Durable unique job and lease, journaled as running BEFORE execution.
        with transaction(db):
            try:
                db.execute("INSERT INTO receipts VALUES(?,?,?,?,?,'running',NULL)",(
                    lease["id"],lease["lease"],lease["fixture"],lease["digest"],lease["expires"]))
            except sqlite3.IntegrityError:
                raise LabError("duplicate lease; no execution") from None
        # Budget for whole subprocess, cleanup and authenticated completion.
        if lease["expires"]-int(time.time())<90:
            outcome="unknown"
        else:
            try:
                outcome=run_fixed_fixture(lease["fixture"])
            except LabError:
                (path/"quarantine").touch(mode=0o600)
                raise
        with transaction(db):
            db.execute("UPDATE receipts SET state='complete',outcome=? WHERE id=?",(outcome,lease["id"]))
        row=db.execute("SELECT * FROM receipts WHERE id=?",(lease["id"],)).fetchone()
        return finish(db,endpoint,key,row)


def finish(db,endpoint,key,row):
    result=rpc(endpoint,key,"complete",{"id":row["id"],"lease":row["lease"],"outcome":row["outcome"]})
    if result not in ({"kind":"ack"},{"kind":"expired"}):
        raise LabError("completion unresolved; keep journal, do not replay")
    outcome="unknown" if result["kind"]=="expired" else row["outcome"]
    with transaction(db):
        db.execute("UPDATE receipts SET state='ack',outcome=? WHERE id=?",(outcome,row["id"]))
    return outcome


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("broker-request","enqueue","inspect","worker-once"))
    parser.add_argument("--state",required=True)
    parser.add_argument("--key",required=True)
    parser.add_argument("--broker-state")
    parser.add_argument("--fixture",choices=sorted(FIXTURES))
    args=parser.parse_args()
    gate="DIVINE_ISOLATE_LAB_WORKER_ENABLED" if args.action=="worker-once" else "DIVINE_ISOLATE_LAB_BROKER_ENABLED"
    if os.environ.get(gate)!="true" or (args.action=="worker-once" and (os.environ.get("DIVINE_ISOLATE_LAB_ENABLED")!="true" or os.environ.get("DIVINE_ISOLATE_LAB_BROKER_ENABLED")!="true")):
        print(json.dumps({"status":"DISABLED","graded":False}))
        return 2
    os.umask(0o077)
    try:
        state=private_dir(args.state)
        key=private_file(args.key,32)
        if args.action=="worker-once":
            if args.fixture is not None or not args.broker_state:
                raise LabError("invalid worker options")
            broker_state=private_dir(args.broker_state)
            if broker_state==state:
                raise LabError("separate worker and broker state required")
            endpoint=(broker_state,Path(args.key).absolute())
            outcome=worker_once(state,endpoint,key)
        else:
            if args.broker_state is not None:
                raise LabError("invalid broker options")
            if args.action=="broker-request":
                if args.fixture is not None:
                    raise LabError("invalid broker request options")
                broker=Broker(state,key)
                try:
                    response=broker.request(decode(sys.stdin.buffer.readline(MAX_FRAME+1)))
                    sys.stdout.buffer.write(canonical(response)+b"\n")
                    return 0
                finally:
                    broker.db.close()
            broker=Broker(state,key)
            try:
                outcome=broker.enqueue(args.fixture) if args.action=="enqueue" else broker.inspect()
            finally:
                broker.db.close()
        print(json.dumps({"status":"LAB_ONLY","graded":False,"result":outcome}))
        return 0
    except (LabError,OSError,ValueError,TypeError,sqlite3.Error,subprocess.SubprocessError):
        print(json.dumps({"status":"LAB_UNAVAILABLE","graded":False}))
        return 2


if __name__=="__main__":
    raise SystemExit(main())
