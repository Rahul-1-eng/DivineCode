"""Structured case execution adapter; fixed synthetic source allowlist, no network or public entry point."""
import argparse
import contextlib
from decimal import Decimal, ROUND_CEILING
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import tempfile

import runner

PROTOCOL="divine-isolated-case-v1"
RUNTIMES={"python":"python-3.12.3","c++":"gcc-13.3.0"}
GATE="DIVINE_ISOLATED_CASE_LAB_ENABLED"
MAX_REQUEST=1024*1024
MAX_TEXT=64000
# Fixed smoke inputs only; the structured request cannot enable other source.
EXTRA_FIXTURES={
    "python-inodes":("python","import errno\nfor i in range(140):\n try:\n  with open('f'+str(i),'x'): pass\n except OSError as e:\n  print('quota' if e.errno in (errno.EDQUOT,errno.ENOSPC) else 'other')\n  break\nelse:\n print('quota missing')\n","","EXECUTED","quota\n"),
    "python-blocks":("python","import errno\nfor i in range(80):\n try:\n  with open('f'+str(i),'xb') as f: f.write(b'x'*60000)\n except OSError as e:\n  print('quota' if e.errno in (errno.EDQUOT,errno.ENOSPC) else 'other')\n  break\nelse:\n print('quota missing')\n","","EXECUTED","quota\n"),
}
FIXTURES={**runner.FIXTURES,**EXTRA_FIXTURES}
RUN_QUOTA=(4096,128)
COMPILE_QUOTA=(16384,512)


def fail():
    raise runner.LabError("invalid or unapproved structured lab case")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def fields(value,keys):
    if type(value) is not dict or set(value)!=set(keys):
        fail()


def checked_text(value,max_bytes):
    if type(value) is not str or len(value.encode("utf-8","strict"))>max_bytes:
        fail()
    return value


def digest(req):
    limits=req["limits"]
    data=[req["protocol"],req["jobId"],req["language"],req["runtime"],
          sha(req["sourceCode"].encode("utf-8")),sha(req["stdin"].encode("utf-8")),
          limits["cpuMs"],limits["wallMs"],limits["memoryKiB"],limits["outputBytes"]]
    return sha(json.dumps(data,separators=(",",":"),ensure_ascii=True).encode("ascii"))


def fixture_request(name,job_id):
    lang,source,stdin,_,_=FIXTURES[name]
    lang="c++" if lang=="cpp" else lang
    # Match the reviewed V36 caps; quota fixtures need sufficient block/file limits.
    limits={"cpuMs":1000,"wallMs":3000,"memoryKiB":65536,"outputBytes":64000}
    request={"protocol":PROTOCOL,"jobId":job_id,"language":lang,"runtime":RUNTIMES[lang],
             "sourceCode":source,"stdin":stdin,"limits":limits}
    return dict(request,requestDigest=digest(request))


def check_request(req):
    fields(req,("protocol","jobId","language","runtime","sourceCode","stdin","limits","requestDigest"))
    if (req["protocol"]!=PROTOCOL or type(req["jobId"]) is not str or not re.fullmatch(r"[a-f0-9]{32}",req["jobId"])
            or type(req["language"]) is not str or req["language"] not in RUNTIMES or req["runtime"]!=RUNTIMES[req["language"]]):
        fail()
    checked_text(req["sourceCode"],100000)
    checked_text(req["stdin"],MAX_TEXT)
    limits=req["limits"]
    fields(limits,("cpuMs","wallMs","memoryKiB","outputBytes"))
    for name,lo,hi in (("cpuMs",100,5000),("wallMs",100,10000),("memoryKiB",32768,262144),("outputBytes",1,MAX_TEXT)):
        if type(limits[name]) is not int or not lo<=limits[name]<=hi:
            fail()
    if limits["wallMs"]<limits["cpuMs"] or type(req["requestDigest"]) is not str or req["requestDigest"]!=digest(req):
        fail()
    # A digest is NOT authorization. Only the immutable, exact reviewed
    # fixture request including resource profile is admitted in this lab.
    for name in FIXTURES:
        if req==fixture_request(name,req["jobId"]):
            return name
    fail()


def no_duplicates(items):
    result={}
    for key,value in items:
        if key in result:
            fail()
        result[key]=value
    return result


def read_request(stream):
    data=stream.read(MAX_REQUEST+1)
    if not data or len(data)>MAX_REQUEST:
        fail()
    return json.loads(data.decode("utf-8","strict"),object_pairs_hook=no_duplicates,parse_constant=lambda _:fail())


def preflight():
    cfg=runner.read_config()
    runner.preflight(cfg)
    if cfg["pythonVersion"]!="3.12.3" or cfg["cppVersion"]!="13.3.0":
        raise runner.LabError("case runtime pin differs")
    return cfg


@contextlib.contextmanager
def quota_box(cfg,used,quota):
    choices=set(runner.BOX_IDS)-used
    if not choices:
        raise runner.LabError("no lab box available")
    box_id=secrets.choice(sorted(choices))
    used.add(box_id)
    base=[runner.ISOLATE,"--cg",f"--box-id={box_id}"]
    parent=Path(cfg["boxRoot"])/str(box_id)
    directory=parent/"box"
    if parent.exists() or parent.is_symlink():
        runner.quarantine()
        raise runner.LabError("stale box; inspect host")
    try:
        init=runner.invoke([*base,f"--quota={quota[0]},{quota[1]}","--init"])
        if init.returncode or init.stdout.decode("ascii","strict").strip()!=str(parent):
            raise runner.LabError("disk and inode quota initialization unavailable")
        fd=os.open(directory,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            if directory.resolve(strict=True)!=directory:
                raise runner.LabError("invalid sandbox directory")
            yield base,fd
        finally:
            os.close(fd)
    finally:
        try:
            if runner.invoke([*base,"--cleanup"]).returncode:
                raise runner.LabError("cleanup failed")
        except Exception:
            runner.quarantine()
            raise runner.LabError("cleanup failed; inspect host") from None


def receipt(req,status,stdout="",stderr="",compile_output="",exit_code=None,sig=None,
            cpu=0,wall=0,memory=0,evidence="none",complete=False):
    return {"protocol":PROTOCOL,"jobId":req["jobId"],"requestDigest":req["requestDigest"],
            "runtime":req["runtime"],"status":status,"stdout":stdout,"stderr":stderr,
            "compileOutput":compile_output,"exitCode":exit_code,"signal":sig,
            "cpuMs":cpu,"wallMs":wall,"memoryKiB":memory,"limitEvidence":evidence,
            "outputComplete":complete}


def parse_receipt(req,raw,rc,stdout,stderr,compiling):
    outcome=runner.parse_meta(raw,rc)
    meta=dict(line.split(":",1) for line in raw.decode("ascii","strict").splitlines())
    cpu=int((Decimal(meta["time"])*1000).to_integral_value(rounding=ROUND_CEILING))
    wall=int((Decimal(meta["time-wall"])*1000).to_integral_value(rounding=ROUND_CEILING))
    sig=int(meta["exitsig"]) if "exitsig" in meta else None
    fields={"exit_code":outcome.exit_code,"sig":sig,"cpu":cpu,"wall":wall,"memory":outcome.memory_kib}
    if cpu>30000 or wall>60000:
        return receipt(req,"INTERNAL_ERROR")
    if compiling:
        if outcome.status=="EXECUTED":
            if len(stdout)+len(stderr)>MAX_TEXT:
                return receipt(req,"INTERNAL_ERROR")
            return receipt(req,"EXECUTED",complete=True,**fields)
        if outcome.status=="RUNTIME_ERROR" and sig is None and outcome.exit_code not in (None,0) and len(stdout)+len(stderr)<=MAX_TEXT:
            try:
                message=(stdout+stderr).decode("utf-8","strict")
            except UnicodeError:
                return receipt(req,"INTERNAL_ERROR")
            return receipt(req,"COMPILE_ERROR",compile_output=message,complete=True,**fields)
        # Compiler infrastructure/time/memory/output failure is not a program verdict.
        return receipt(req,"INTERNAL_ERROR")
    limit=req["limits"]["outputBytes"]
    overflow=len(stdout)>limit or len(stderr)>limit
    try:
        result=stdout[:limit].decode("utf-8","strict") if not overflow else stdout[:limit].decode("utf-8","ignore")
        diag=stderr[:limit].decode("utf-8","strict") if not overflow else stderr[:limit].decode("utf-8","ignore")
    except UnicodeError:
        return receipt(req,"INTERNAL_ERROR")
    status=outcome.status
    evidence="none"
    if status=="TIME_LIMIT":
        evidence="time"
    elif status=="MEMORY_LIMIT":
        evidence="memory"
    elif overflow:
        status,evidence="OUTPUT_LIMIT","output"
    elif status=="OUTPUT_LIMIT":
        # SIGXFSZ alone may be an unrelated file limit. Only classify it as
        # output exhaustion if one output stream reached its configured bound.
        if len(stdout)>=limit or len(stderr)>=limit:
            evidence="output"
        else:
            status="RUNTIME_ERROR"
    if status=="EXECUTED" and (cpu>req["limits"]["cpuMs"] or wall>req["limits"]["wallMs"] or outcome.memory_kib>req["limits"]["memoryKiB"]):
        return receipt(req,"INTERNAL_ERROR")
    return receipt(req,status,result,diag,evidence=evidence,
                   complete=not overflow and status not in ("OUTPUT_LIMIT","TIME_LIMIT","MEMORY_LIMIT"),**fields)


def run_stage(req,base,fd,work,argv,compiling=False):
    meta=work/"meta"
    meta.unlink(missing_ok=True)
    limits=req["limits"]
    # Only writable /box and its quota-controlled TMPDIR; remove the two
    # automatic additional writable directory mounts.
    os.mkdir("tmp",mode=0o700,dir_fd=fd)
    fsize=1024 if compiling else (limits["outputBytes"]+1023)//1024
    cpu=8 if compiling else limits["cpuMs"]/1000
    wall=15 if compiling else limits["wallMs"]/1000
    cmd=[*base,"--silent",f"--meta={meta}","--stdin=input.txt","--stderr=stderr.txt",
         "--env=PATH=/usr/bin:/bin","--env=LANG=C","--env=LC_ALL=C","--env=TMPDIR=/box/tmp",
         "--dir=tmp=","--dir=dev/shm=","--syscalls=31","--core=0","--open-files=32","--stack=8192",
         f"--cg-mem={262144 if compiling else limits['memoryKiB']}",f"--time={cpu:.3f}",f"--wall-time={wall:.3f}",
         f"--processes={16 if compiling else 1}",f"--fsize={fsize}","--run","--",*argv]
    with tempfile.TemporaryFile(dir=work) as out:
        try:
            response=runner.invoke(cmd,timeout=25 if compiling else 15,stdout=out)
        except subprocess.TimeoutExpired:
            runner.quarantine()
            raise runner.LabError("sandbox manager timeout; inspect host") from None
        parent=os.open(work,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            raw=runner.regular_read(parent,"meta",8192,owner=os.getuid())
        finally:
            os.close(parent)
        out.seek(0)
        stdout=out.read(MAX_TEXT+1 if compiling else limits["outputBytes"]+1)
    # Prevent symlink/special files and bound reads even if sandbox output was hostile.
    stderr=runner.regular_read(fd,"stderr.txt",fsize*1024,owner=os.getuid())
    return parse_receipt(req,raw,response.returncode,stdout,stderr,compiling)


def execute(req,cfg):
    check_request(req)
    used=set()
    with runner.admission(),tempfile.TemporaryDirectory(dir=runner.STATE) as root:
        work=Path(root)
        binary=None
        if req["language"]=="c++":
            with quota_box(cfg,used,COMPILE_QUOTA) as (base,fd):
                runner.new_file(fd,"main.cpp",req["sourceCode"].encode("utf-8"))
                runner.new_file(fd,"input.txt",b"")
                compile_result=run_stage(req,base,fd,work,[runner.CPP,"-std=c++17","-O2","-pipe","main.cpp","-o","program"],True)
                if compile_result["status"]!="EXECUTED":
                    return compile_result
                binary=runner.regular_read(fd,"program",runner.MAX_BINARY,owner=os.getuid())
                if len(binary)<20 or binary[:6]!=b"\x7fELF\x02\x01" or binary[18:20]!=b"\x3e\x00":
                    raise runner.LabError("unreviewed executable format")
        with quota_box(cfg,used,RUN_QUOTA) as (base,fd):
            runner.new_file(fd,"input.txt",req["stdin"].encode("utf-8"))
            if binary is None:
                runner.new_file(fd,"main.py",req["sourceCode"].encode("utf-8"))
                argv=[runner.PYTHON,"-I","-B","/box/main.py"]
            else:
                runner.new_file(fd,"program",binary,0o700)
                argv=["/box/program"]
            return run_stage(req,base,fd,work,argv)


def match_fixture(name,result):
    _,_,_,expected,expected_stdout=FIXTURES[name]
    ok=result["status"]==expected and (expected_stdout is None or result["stdout"]==expected_stdout)
    if name=="python-stderr":
        ok=ok and result["stderr"]=="warning\n"
    if name=="python-exit":
        ok=ok and result["exitCode"]==7
    if name=="python-output":
        ok=ok and result["limitEvidence"]=="output" and result["outputComplete"] is False
    return ok


def main():
    p=argparse.ArgumentParser(description=__doc__)
    mode=p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--fixture",choices=FIXTURES)
    mode.add_argument("--all-fixtures",action="store_true")
    mode.add_argument("--request",action="store_true")
    mode.add_argument("--quota-check",action="store_true")
    args=p.parse_args()
    if os.environ.get(GATE)!="true" or os.environ.get("DIVINE_ISOLATE_LAB_ENABLED")!="true":
        print(json.dumps({"status":"DISABLED","graded":False}))
        return 2
    try:
        cfg=preflight()
        if args.quota_check:
            with runner.admission():
                used=set()
                for quota in (COMPILE_QUOTA,RUN_QUOTA):
                    with quota_box(cfg,used,quota):
                        pass
            print(json.dumps({"status":"QUOTA_INIT_OK","graded":False,"sourceExecuted":False}))
            return 0
        if args.request:
            req=read_request(sys.stdin.buffer)
            name=check_request(req)
            value=execute(req,cfg)
            passed=match_fixture(name,value)
            print(json.dumps({"status":"LAB_ONLY","graded":False,"fixture":name,"fixture_passed":passed,"receipt":value}))
            return 0 if passed else 1
        if args.fixture:
            req=fixture_request(args.fixture,secrets.token_hex(16))
            value=execute(req,cfg)
            passed=match_fixture(args.fixture,value)
            print(json.dumps({"status":"LAB_ONLY","graded":False,"fixture":args.fixture,"fixture_passed":passed,"receipt":value}))
            return 0 if passed else 1
        checks=[]
        for name in FIXTURES:
            value=execute(fixture_request(name,secrets.token_hex(16)),cfg)
            ok=match_fixture(name,value)
            checks.append({"fixture":name,"status":value["status"],"passed":ok})
            if not ok:
                break
        print(json.dumps({"status":"LAB_ONLY","graded":False,"checks":checks}))
        return 0 if len(checks)==len(FIXTURES) and all(x["passed"] for x in checks) else 1
    except (runner.LabError,OSError,ValueError,KeyError,TypeError,ArithmeticError,RecursionError,subprocess.SubprocessError):
        print(json.dumps({"status":"LAB_UNAVAILABLE","graded":False}))
        return 2


if __name__=="__main__":
    raise SystemExit(main())
