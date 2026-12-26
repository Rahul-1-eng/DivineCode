import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import case_runner as c
import runner
from test_runner import metadata


class CaseRunnerTests(unittest.TestCase):
    def test_v36_cross_language_golden_digest(self):
        req=c.fixture_request("python-42","a"*32)
        self.assertEqual(req["requestDigest"],"c19ca4ac670300475290baa7a97fd4a209e9316d26cf167928197348e2f2ea58")
        self.assertEqual(c.check_request(req),"python-42")
        self.assertNotIn("expectedOutput",req)
        self.assertEqual(c.read_request(io.BytesIO(json.dumps(req).encode())),req)

    def test_rejects_unapproved_even_with_correct_digest(self):
        for patch_value in ({"sourceCode":"print(9)"},{"stdin":"private data"},{"runtime":"python-other"},
                            {"limits":dict(cpuMs=2000,wallMs=3000,memoryKiB=65536,outputBytes=64000)},
                            {"expectedOutput":"42"},{"jobId":"invalid"}):
            req=c.fixture_request("python-42","a"*32)
            req.update(patch_value)
            req["requestDigest"]=c.digest(req)
            with self.assertRaises(runner.LabError):
                c.check_request(req)
        for value in (b'{"x":1,"x":2}',b'{"x":NaN}',b'x'*(c.MAX_REQUEST+1)):
            with self.assertRaises(runner.LabError):
                c.read_request(io.BytesIO(value))

    def test_default_disabled_cli(self):
        result=subprocess.run([os.sys.executable,str(Path(c.__file__)),"--quota-check"],capture_output=True,
                              env={"PATH":"/usr/bin:/bin"},timeout=5)
        self.assertEqual(result.returncode,2)
        self.assertEqual(json.loads(result.stdout),{"status":"DISABLED","graded":False})

    def test_receipt_contract_strict_encoding_and_evidence(self):
        req=c.fixture_request("python-42","a"*32)
        result=c.parse_receipt(req,metadata(),0,b"42\n",b"",False)
        self.assertEqual(result["status"],"EXECUTED")
        self.assertTrue(result["outputComplete"])
        self.assertEqual(result["cpuMs"],10)
        self.assertEqual(result["wallMs"],11)
        self.assertEqual(result["memoryKiB"],8192)
        self.assertEqual(result["exitCode"],0)
        self.assertEqual(result["limitEvidence"],"none")
        self.assertEqual(c.parse_receipt(req,metadata(),0,b"\xff",b"",False)["status"],"INTERNAL_ERROR")
        overflow=c.parse_receipt(req,metadata(),0,b"x"*64001,b"",False)
        self.assertEqual(overflow["status"],"OUTPUT_LIMIT")
        self.assertEqual(overflow["exitCode"],0)
        self.assertFalse(overflow["outputComplete"])
        self.assertEqual(len(overflow["stdout"]),64000)
        # A file-size signal without actual output exhaustion is not OLE.
        signal_only=c.parse_receipt(req,metadata(None,"SG","exitsig:25\n"),1,b"",b"",False)
        self.assertEqual(signal_only["status"],"RUNTIME_ERROR")
        self.assertEqual(signal_only["limitEvidence"],"none")
        # Compile-phase timeout is an infrastructure failure, not runtime TLE.
        self.assertEqual(c.parse_receipt(req,metadata(None,"TO","killed:1\n"),1,b"",b"",True)["status"],"INTERNAL_ERROR")

    def simulate(self,name,fail_init=False,fail_cleanup=False):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/"boxes";root.mkdir()
            state=Path(d)/"state";state.mkdir()
            cfg={"boxRoot":str(root),"pythonVersion":"3.12.3","cppVersion":"13.3.0"}
            calls=[]
            binary=b"\x7fELF\x02\x01"+b"\0"*12+b"\x3e\x00"+b"fake"
            def fake(argv,**kw):
                calls.append(argv)
                boxid=next(x.split("=")[1] for x in argv if x.startswith("--box-id="))
                box=root/boxid;f=box/"box"
                if "--init" in argv:
                    self.assertTrue(any(x.startswith("--quota=") for x in argv))
                    if fail_init:
                        return subprocess.CompletedProcess(argv,2,b"")
                    f.mkdir(parents=True)
                    return subprocess.CompletedProcess(argv,0,(str(box)+"\n").encode())
                if "--cleanup" in argv:
                    if fail_cleanup:
                        return subprocess.CompletedProcess(argv,2,b"")
                    if box.exists():
                        import shutil
                        shutil.rmtree(box)
                    return subprocess.CompletedProcess(argv,0,b"")
                self.assertIn("--cg",argv)
                self.assertIn("--syscalls=31",argv)
                self.assertIn("--dir=tmp=",argv)
                self.assertIn("--dir=dev/shm=",argv)
                self.assertIn("--env=TMPDIR=/box/tmp",argv)
                self.assertTrue((f/"tmp").is_dir())
                for flag in ("--share-net","--full-env","--inherit-fds","--special-files"):
                    self.assertNotIn(flag,argv)
                meta=Path(next(a.split("=",1)[1] for a in argv if a.startswith("--meta=")))
                cmd=argv[argv.index("--")+1:]
                err=b"";data=metadata();rc=0;out=b"42\n"
                if cmd[0]==runner.CPP:
                    self.assertIn("--cg-mem=262144",argv)
                    self.assertIn("--processes=16",argv)
                    self.assertTrue((f/"main.cpp").is_file())
                    self.assertEqual((f/"input.txt").read_bytes(),b"")
                    out=b""
                    if name=="cpp-compile":
                        rc=1;data=metadata(1,"RE");err=b"syntax"
                    else:
                        (f/"program").write_bytes(binary)
                else:
                    self.assertIn("--cg-mem=65536",argv)
                    self.assertIn("--processes=1",argv)
                    self.assertIn("--fsize=63",argv)
                    self.assertIn("--time=1.000",argv)
                    self.assertIn("--wall-time=3.000",argv)
                    if name.startswith("cpp"):
                        self.assertEqual((f/"program").read_bytes(),binary)
                        self.assertFalse((f/"main.cpp").exists())
                    if name=="python-stdin":
                        self.assertEqual((f/"input.txt").read_bytes(),b"6\n")
                    if name=="python-stderr":err=b"warning\n"
                    if name=="python-exit":rc=1;data=metadata(7,"RE");out=b""
                    if name=="python-timeout":rc=1;data=metadata(None,"TO","killed:1\n");out=b""
                    if name=="python-memory":rc=1;data=metadata(None,"SG","exitsig:9\ncg-oom-killed:1\n");out=b""
                    if name=="python-network":out=b"lo\n"
                    if name=="python-output":rc=1;data=metadata(None,"SG","exitsig:25\n");out=b"x"*64001
                    if name in c.EXTRA_FIXTURES:out=b"quota\n"
                meta.write_bytes(data)
                (f/"stderr.txt").write_bytes(err)
                kw["stdout"].write(out)
                return subprocess.CompletedProcess(argv,rc)
            with patch.object(runner,"STATE",state),patch.object(runner,"invoke",side_effect=fake):
                if fail_init or fail_cleanup:
                    with self.assertRaises(runner.LabError):
                        c.execute(c.fixture_request(name,"a"*32),cfg)
                    if fail_init:
                        self.assertFalse(any("--run" in call for call in calls))
                    if fail_cleanup:
                        self.assertTrue((state/"quarantine").exists())
                    return
                result=c.execute(c.fixture_request(name,"a"*32),cfg)
                self.assertTrue(c.match_fixture(name,result),result)
                self.assertFalse(list(root.iterdir()))
                self.assertFalse((state/"active").exists())
                init=[a for a in calls if "--init" in a]
                self.assertEqual(len(init),2 if name=="cpp-42" else 1)
                self.assertEqual(len({next(x for x in a if x.startswith("--box-id=")) for a in init}),len(init))

    def test_all_fixed_cases_and_quota_command(self):
        for name in c.FIXTURES:
            with self.subTest(name=name):
                self.simulate(name)

    def test_failed_quota_or_cleanup_fail_closed(self):
        self.simulate("python-42",fail_init=True)
        self.simulate("python-42",fail_cleanup=True)


if __name__=="__main__":
    unittest.main()
