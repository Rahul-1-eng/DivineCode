import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import runner


def metadata(code=0, status=None, more=""):
    return ("time:0.010\ntime-wall:0.011\ncg-mem:8192\n"
            + (f"exitcode:{code}\n" if code is not None else "")
            + (f"status:{status}\n" if status else "") + more).encode()


class RunnerTests(unittest.TestCase):
    def test_terminal_mapping(self):
        cases = [(metadata(), 0, "EXECUTED"),
                 (metadata(7, "RE"), 1, "RUNTIME_ERROR"),
                 (metadata(None, "SG", "exitsig:11\ncg-oom-killed:1\n"), 1, "MEMORY_LIMIT"),
                 (metadata(None, "TO", "killed:1\n"), 1, "TIME_LIMIT"),
                 (metadata(None, "SG", "exitsig:25\n"), 1, "OUTPUT_LIMIT")]
        for data, rc, status in cases:
            with self.subTest(status=status):
                self.assertEqual(runner.parse_meta(data, rc).status, status)

    def test_never_accepts_bad_metadata(self):
        for data, rc in [(metadata(), 1), (metadata(7), 0), (metadata(), 2),
                         (metadata(None,"XX"), 1), (metadata()+b"exitcode:1\n", 0),
                         (metadata().replace(b"0.010",b"nan"), 0),
                         (metadata().replace(b"cg-mem:8192\n", b""), 0),
                         (metadata()+b"cg-oom-killed:1\n", 0)]:
            with self.subTest(data=data, rc=rc), self.assertRaises((runner.LabError, ValueError)):
                runner.parse_meta(data, rc)

    def test_regular_files_only(self):
        with tempfile.TemporaryDirectory() as d:
            fd = os.open(d, os.O_RDONLY | os.O_DIRECTORY)
            try:
                runner.new_file(fd,"ok",b"42\n")
                self.assertEqual(runner.regular_read(fd,"ok",3), b"42\n")
                os.symlink("/etc/passwd",Path(d)/"link")
                os.link(Path(d)/"ok",Path(d)/"hard")
                os.mkfifo(Path(d)/"fifo")
                for name in ("link", "hard", "fifo", "../etc/passwd"):
                    with self.assertRaises((runner.LabError,OSError)):
                        runner.regular_read(fd,name,100)
                runner.new_file(fd,"long",b"abcd")
                with self.assertRaises(runner.LabError):
                    runner.regular_read(fd,"long",3)
            finally:
                os.close(fd)

    def test_default_disabled_entry_point(self):
        script = str(Path(__file__).resolve().with_name("runner.py"))
        result = subprocess.run([os.sys.executable, script, "python-42"], capture_output=True,
                                env={"PATH":"/usr/bin:/bin"}, check=False)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(json.loads(result.stdout), {"status":"DISABLED","graded":False})
        self.assertNotEqual(subprocess.run([os.sys.executable,script,"arbitrary"],capture_output=True).returncode,0)

    def test_admission_single_job_and_crash_marker(self):
        with tempfile.TemporaryDirectory() as d, patch.object(runner,"STATE",Path(d)):
            with runner.admission():
                with self.assertRaises(runner.LabError):
                    with runner.admission(): pass
            self.assertFalse((Path(d)/"active").exists())
            (Path(d)/"active").touch()
            with self.assertRaises(runner.LabError):
                with runner.admission(): pass

    def simulate(self, name, failure=None):
        """Mock only isolate subprocess; exercise full CLI fixture and filesystem lifecycle."""
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)/"boxes"
            state = Path(d)/"state"
            root.mkdir(); state.mkdir()
            cfg = {"boxRoot":str(root),"pythonVersion":"3.12.3","cppVersion":"13.3.0"}
            calls = []
            def fake(argv, **kw):
                calls.append(argv)
                boxid = next(x.split("=")[1] for x in argv if x.startswith("--box-id="))
                box = root/boxid
                f = box/"box"
                if "--init" in argv:
                    f.mkdir(parents=True)
                    return subprocess.CompletedProcess(argv,0,(str(box)+"\n").encode())
                if "--cleanup" in argv:
                    if failure=="cleanup":
                        return subprocess.CompletedProcess(argv,2,b"")
                    import shutil
                    shutil.rmtree(box)
                    return subprocess.CompletedProcess(argv,0,b"")
                self.assertIn("--cg",argv)
                self.assertIn("--syscalls=31",argv)
                self.assertNotIn("--share-net",argv)
                self.assertNotIn("--full-env",argv)
                self.assertNotIn("--inherit-fds",argv)
                self.assertNotIn("--special-files",argv)
                meta = Path(next(a.split("=",1)[1] for a in argv if a.startswith("--meta=")))
                code = argv[argv.index("--")+1:]
                err = b""
                data = metadata()
                rc = 0
                out = b"42\n"
                if code[0] == runner.CPP:
                    self.assertIn("--cg-mem=262144",argv)
                    self.assertTrue((f/"main.cpp").is_file())
                    out = b""
                    if name == "cpp-compile":
                        rc=1; data=metadata(1,"RE"); err=b"syntax error"
                    else:
                        (f/"program").write_bytes(b"\x7fELFfake")
                else:
                    self.assertIn("--cg-mem=65536",argv)
                    self.assertIn("--processes=1",argv)
                    if name.startswith("cpp"):
                        self.assertEqual((f/"program").read_bytes(),b"\x7fELFfake")
                    elif name=="python-stdin":
                        self.assertEqual((f/"input.txt").read_bytes(),b"6\n")
                    if name=="python-stderr": err=b"warning\n"
                    if name=="python-exit": rc=1; data=metadata(7,"RE"); out=b""
                    if name=="python-timeout": rc=1; data=metadata(None,"TO","killed:1\n"); out=b""
                    if name=="python-memory": rc=1; data=metadata(None,"SG","exitsig:11\ncg-oom-killed:1\n"); out=b""
                    if name=="python-network": out=b"lo\n"
                    if name=="python-output": rc=1; data=metadata(None,"SG","exitsig:25\n"); out=b"x"*runner.MAX_OUTPUT
                if failure=="manager":
                    raise subprocess.TimeoutExpired(argv,10)
                meta.write_bytes(data)
                (f/"stderr.txt").write_bytes(err)
                kw["stdout"].write(out)
                return subprocess.CompletedProcess(argv,rc)
            with patch.object(runner,"STATE",state), patch.object(runner,"read_config",return_value=cfg), \
                 patch.object(runner,"preflight"), patch.object(runner,"invoke",side_effect=fake), \
                 patch.dict(os.environ,{"DIVINE_ISOLATE_LAB_ENABLED":"true"}), \
                 patch.object(os.sys,"argv",["runner.py",name]), contextlib.redirect_stdout(io.StringIO()) as output:
                rc=runner.main()
            result = json.loads(output.getvalue())
            if failure:
                self.assertEqual(rc,2)
                self.assertEqual(result["status"],"LAB_UNAVAILABLE")
                self.assertTrue((state/"quarantine").is_file())
            else:
                self.assertEqual(rc,0)
                self.assertTrue(result["fixture_passed"])
                self.assertFalse(result["graded"])
                self.assertFalse(list(root.iterdir()))
                self.assertFalse((state/"active").exists())
                ids = [next(x for x in args if x.startswith("--box-id=")) for args in calls if "--init" in args]
                self.assertEqual(len(ids),len(set(ids)))
                self.assertEqual(len(ids),2 if name=="cpp-42" else 1)

    def test_synthetic_entry_point_with_fake_isolate(self):
        for name in runner.FIXTURES:
            with self.subTest(name=name):
                self.simulate(name)

    def test_cleanup_failure_and_manager_timeout_quarantine(self):
        self.simulate("python-42","cleanup")
        self.simulate("python-42","manager")


if __name__ == "__main__":
    unittest.main()
