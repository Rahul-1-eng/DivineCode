"""Local-only academic Isolate 2.7 smoke lab, not a production judge."""
import argparse
import contextlib
import dataclasses
import fcntl
import json
import math
import os
from pathlib import Path
import pwd
import re
import secrets
import signal
import stat
import subprocess
import tempfile

ISOLATE = "/usr/bin/isolate"
PYTHON = "/usr/bin/python3"
CPP = "/usr/bin/g++"
CONFIG = Path("/etc/divine-isolate-lab.json")
STATE = Path("/var/lib/divine-isolate-lab")
ENV = {"PATH": "/usr/bin:/bin", "LANG": "C", "LC_ALL": "C"}
MAX_OUTPUT = 64 * 1024
MAX_BINARY = 1024 * 1024
BOX_IDS = range(100, 200)

# The only exposed inputs are fixed reviewed synthetic fixture names. Never
# allow live submissions, user-supplied source, hidden cases, or remote calls.
FIXTURES = {
    "python-42": ("python", "print(6*7)\n", "", "EXECUTED", "42\n"),
    "cpp-42": ("cpp", "#include <iostream>\nint main(){std::cout << 42 << '\\n';}\n", "", "EXECUTED", "42\n"),
    "python-stdin": ("python", "print(int(input())*7)\n", "6\n", "EXECUTED", "42\n"),
    "python-stderr": ("python", "import sys\nprint('warning',file=sys.stderr)\nprint(42)\n", "", "EXECUTED", "42\n"),
    "python-exit": ("python", "raise SystemExit(7)\n", "", "RUNTIME_ERROR", ""),
    "cpp-compile": ("cpp", "int main(){ syntax error; }\n", "", "COMPILE_ERROR", ""),
    "python-timeout": ("python", "while True: pass\n", "", "TIME_LIMIT", ""),
    "python-memory": ("python", "a=bytearray(128*1024*1024)\nprint(len(a))\n", "", "MEMORY_LIMIT", ""),
    "python-network": ("python", "import socket\nprint(','.join(sorted(n for _,n in socket.if_nameindex())))\n", "", "EXECUTED", "lo\n"),
    "python-output": ("python", "print('x'*70000)\n", "", "OUTPUT_LIMIT", None),
}


class LabError(Exception):
    pass


@dataclasses.dataclass(frozen=True)
class Outcome:
    status: str
    stdout: str = ""
    stderr: str = ""
    compile_output: str = ""
    exit_code: int | None = None
    time_seconds: float | None = None
    memory_kib: int | None = None


def regular_read(fd_dir, name, max_bytes, *, owner=None):
    """No path traversal, symlink, special-file, hardlink, or unbounded read."""
    if "/" in name or name in ("", ".", ".."):
        raise LabError("invalid filename")
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd_dir)
    with os.fdopen(fd, "rb") as f:
        s = os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1 or (owner is not None and s.st_uid != owner):
            raise LabError("unsafe sandbox file")
        if s.st_size > max_bytes:
            raise LabError("file limit exceeded")
        b = f.read(max_bytes + 1)
    if len(b) > max_bytes:
        raise LabError("file limit exceeded")
    return b


def new_file(fd_dir, name, contents, mode=0o600):
    fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode, dir_fd=fd_dir)
    with os.fdopen(fd, "wb") as f:
        f.write(contents)


def parse_meta(data, rc):
    """Isolate's trusted metadata and wrapper status must agree."""
    if len(data) > 8192 or rc not in (0, 1):
        raise LabError("isolate failed")
    fields = {}
    for line in data.decode("ascii", errors="strict").splitlines():
        key, sep, value = line.partition(":")
        if not sep or not re.fullmatch(r"[a-z][a-z0-9-]*", key) or key in fields:
            raise LabError("invalid isolate metadata")
        fields[key] = value
    status = fields.get("status")
    if status not in (None, "RE", "SG", "TO") or (rc == 0) != (status is None):
        raise LabError("inconsistent isolate status")
    def integer(key, limit):
        value = fields.get(key)
        if value is None:
            return None
        if not re.fullmatch(r"[0-9]+", value) or int(value) > limit:
            raise LabError("invalid metric")
        return int(value)
    code = integer("exitcode", 255)
    sig = integer("exitsig", 127)
    memory = integer("cg-mem", 1024*1024)
    elapsed = float(fields["time"])
    wall = float(fields["time-wall"])
    if memory is None or not all(math.isfinite(v) and 0 <= v <= 120 for v in (elapsed, wall)):
        raise LabError("missing or invalid cgroup metrics")
    oom = fields.get("cg-oom-killed")
    if oom is not None and oom not in ("1",):
        raise LabError("invalid OOM metric")
    if rc == 0:
        if code != 0 or sig is not None or oom or "killed" in fields:
            raise LabError("inconsistent success")
        mapped = "EXECUTED"
    elif oom == "1":
        mapped = "MEMORY_LIMIT"
    elif status == "TO":
        mapped = "TIME_LIMIT"
    elif status == "SG" and sig == signal.SIGXFSZ:
        mapped = "OUTPUT_LIMIT"
    elif (status == "RE" and code not in (None, 0) and sig is None) or (status == "SG" and sig not in (None, 0) and code is None):
        mapped = "RUNTIME_ERROR"
    else:
        raise LabError("unrecognized terminal state")
    return Outcome(mapped, exit_code=code, time_seconds=elapsed, memory_kib=memory)


def invoke(argv, *, timeout=10, stdin=None, stdout=None):
    # Only trusted fixed argv. No shell, host environment, or untrusted FD.
    # Trusted manager stderr is intentionally discarded, not user stderr.
    return subprocess.run(argv, stdin=stdin if stdin is not None else subprocess.DEVNULL,
                          stdout=stdout if stdout is not None else subprocess.PIPE,
                          stderr=subprocess.DEVNULL, env=ENV, cwd="/",
                          check=False, timeout=timeout, close_fds=True)


def read_config():
    s = CONFIG.lstat()
    if s.st_uid != 0 or not stat.S_ISREG(s.st_mode) or s.st_mode & 0o022:
        raise LabError("configuration must be root-owned and not writable by users")
    with CONFIG.open("rb") as f:
        value = json.loads(f.read(4097))
    if set(value) != {"boxRoot", "pythonVersion", "cppVersion"}:
        raise LabError("invalid lab configuration")
    if value["boxRoot"] not in ("/var/lib/isolate", "/var/local/lib/isolate"):
        raise LabError("unexpected isolate root")
    if not re.fullmatch(r"3\.12\.[0-9]+", value["pythonVersion"]) or not re.fullmatch(r"13\.3\.[0-9]+", value["cppVersion"]):
        raise LabError("unreviewed toolchain versions")
    return value


def preflight(cfg):
    # Only dedicated, non-root orchestration identity on the academic VM.
    uid = os.getuid()
    if uid == 0 or os.geteuid() != uid or pwd.getpwuid(uid).pw_name != "divine-lab":
        raise LabError("run only as divine-lab, never root")
    s = STATE.lstat()
    if not stat.S_ISDIR(s.st_mode) or s.st_uid != uid or s.st_mode & 0o077:
        raise LabError("private lab state directory required")
    root = Path(cfg["boxRoot"])
    root_stat = root.lstat()
    if root.resolve(strict=True) != root or not stat.S_ISDIR(root_stat.st_mode) or root_stat.st_uid != 0 or root_stat.st_mode & 0o022:
        raise LabError("unexpected isolate root path")
    if not Path("/sys/fs/cgroup/cgroup.controllers").is_file():
        raise LabError("cgroup v2 required")
    if Path("/proc/sys/fs/protected_hardlinks").read_text().strip() != "1":
        raise LabError("protected hardlinks required")
    if len(Path("/proc/swaps").read_text().splitlines()) != 1:
        raise LabError("swap must be disabled for lab memory accounting")
    exe = Path(ISOLATE).lstat()
    if not stat.S_ISREG(exe.st_mode) or exe.st_uid != 0 or exe.st_mode & 0o022 or not exe.st_mode & stat.S_ISUID:
        raise LabError("trusted setuid Isolate binary required")
    versions = [(ISOLATE, ["--version"], r"(?m)^The process isolator 2\.7$"),
                (PYTHON, ["--version"], r"^Python "+re.escape(cfg["pythonVersion"])+r"\s*$"),
                (CPP, ["-dumpfullversion"], r"^"+re.escape(cfg["cppVersion"])+r"\s*$")]
    for executable, args, expected in versions:
        r = invoke([executable, *args])
        if r.returncode or not re.search(expected, r.stdout.decode("ascii", errors="strict")):
            raise LabError("installed runtime differs from reviewed pin")
    if invoke([ISOLATE, "--check-config"]).returncode != 0:
        raise LabError("invalid Isolate configuration")


@contextlib.contextmanager
def admission():
    fd = os.open(STATE/"lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as lock:
        s = os.fstat(lock.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1 or s.st_uid != os.getuid():
            raise LabError("unsafe admission lock")
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise LabError("busy: one job at a time") from None
        if (STATE/"quarantine").exists() or (STATE/"active").exists():
            raise LabError("lab quarantined; operator must verify all boxes cleaned")
        marker = STATE/"active"
        marker.write_text("A lab job is active; inspect reserved boxes before removal.\n")
        try:
            yield
        finally:
            # A crash or abrupt kill leaves this marker, requiring inspection.
            if not (STATE/"quarantine").exists():
                marker.unlink(missing_ok=True)


def quarantine():
    (STATE/"quarantine").touch(mode=0o600, exist_ok=True)


@contextlib.contextmanager
def box(cfg, used):
    choices = set(BOX_IDS) - used
    if not choices:
        raise LabError("no box available")
    box_id = secrets.choice(sorted(choices))
    used.add(box_id)
    base = [ISOLATE, "--cg", f"--box-id={box_id}"]
    directory = Path(cfg["boxRoot"])/str(box_id)/"box"
    # Reserved range exclusively for this lab; never reset an existing box.
    if directory.parent.exists() or directory.parent.is_symlink():
        quarantine()
        raise LabError("stale box; review required")
    try:
        r = invoke([*base, "--init"])
        if r.returncode or r.stdout.decode("ascii").strip() != str(directory.parent):
            raise LabError("isolate initialization failed")
        fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            if directory.resolve(strict=True) != directory:
                raise LabError("unsafe sandbox directory")
            yield base, fd
        finally:
            os.close(fd)
    finally:
        # Isolate owns cleanup; never recursively delete untrusted host paths.
        try:
            if invoke([*base, "--cleanup"]).returncode:
                raise LabError("cleanup failed")
        except Exception:
            quarantine()
            raise LabError("cleanup failed; lab quarantined") from None


def stage(base, fd, work, argv, *, compiling=False):
    meta = work/"metadata"
    meta.unlink(missing_ok=True)
    # User stdout is inherited into a private host file, and user stderr is
    # redirected inside the box; manager messages cannot pollute stdout.
    with tempfile.TemporaryFile(dir=work) as out:
        command = [*base, "--silent", f"--meta={meta}", "--stdin=input.txt", "--stderr=stderr.txt",
                   "--env=PATH=/usr/bin:/bin", "--env=LANG=C", "--env=LC_ALL=C", "--syscalls=31",
                   "--core=0", "--open-files=32", "--stack=8192",
                   "--cg-mem=262144" if compiling else "--cg-mem=65536",
                   "--time=8" if compiling else "--time=1", "--wall-time=15" if compiling else "--wall-time=3",
                   "--processes=16" if compiling else "--processes=1",
                   "--fsize=1024" if compiling else "--fsize=64", "--run", "--", *argv]
        try:
            result = invoke(command, timeout=25 if compiling else 10, stdout=out)
        except subprocess.TimeoutExpired:
            quarantine()
            raise LabError("sandbox manager timeout; quarantine and inspect") from None
        host = os.open(work, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            status = parse_meta(regular_read(host, "metadata", 8192, owner=os.getuid()), result.returncode)
        finally:
            os.close(host)
        out.seek(0)
        stdout = out.read(MAX_OUTPUT+1)
    stderr = regular_read(fd, "stderr.txt", MAX_BINARY if compiling else MAX_OUTPUT, owner=os.getuid())
    oversized = len(stdout) >= MAX_OUTPUT or len(stderr) >= MAX_OUTPUT
    if oversized:
        if status.status not in ("EXECUTED", "OUTPUT_LIMIT", "RUNTIME_ERROR"):
            return status
        status = dataclasses.replace(status, status="OUTPUT_LIMIT")
    stdout = stdout[:MAX_OUTPUT].decode("utf-8", errors="replace")
    stderr = stderr[:MAX_OUTPUT].decode("utf-8", errors="replace")
    if compiling:
        mapped = "COMPILE_ERROR" if status.status == "RUNTIME_ERROR" else status.status
        return dataclasses.replace(status, status=mapped, compile_output=stdout+stderr)
    return dataclasses.replace(status, stdout=stdout, stderr=stderr)


def run_fixture(name, cfg):
    if name not in FIXTURES:
        raise LabError("only synthetic fixture IDs are accepted")
    language, source, stdin, _, _ = FIXTURES[name]
    used = set()
    with admission(), tempfile.TemporaryDirectory(dir=STATE) as tmp:
        work = Path(tmp)
        if language == "cpp":
            with box(cfg, used) as (base, fd):
                new_file(fd, "main.cpp", source.encode())
                new_file(fd, "input.txt", b"")
                compiled = stage(base, fd, work, [CPP, "-std=c++17", "-O2", "-pipe", "main.cpp", "-o", "program"], compiling=True)
                if compiled.status != "EXECUTED":
                    return compiled
                binary = regular_read(fd, "program", MAX_BINARY, owner=os.getuid())
                if not binary.startswith(b"\x7fELF"):
                    raise LabError("invalid compiled executable")
        with box(cfg, used) as (base, fd):
            new_file(fd, "input.txt", stdin.encode())
            if language == "python":
                new_file(fd, "main.py", source.encode())
                return stage(base, fd, work, [PYTHON, "-I", "-B", "/box/main.py"])
            new_file(fd, "program", binary, 0o700)
            return stage(base, fd, work, ["/box/program"])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("fixture", choices=FIXTURES)
    args = p.parse_args()
    if os.environ.get("DIVINE_ISOLATE_LAB_ENABLED") != "true":
        print(json.dumps({"status": "DISABLED", "graded": False}))
        return 2
    try:
        cfg = read_config()
        preflight(cfg)
        outcome = run_fixture(args.fixture, cfg)
        _, _, _, expected, expected_stdout = FIXTURES[args.fixture]
        passed = outcome.status == expected and (expected_stdout is None or outcome.stdout == expected_stdout)
        if args.fixture == "python-stderr":
            passed = passed and outcome.stderr == "warning\n"
        if args.fixture == "python-exit":
            passed = passed and outcome.exit_code == 7
        print(json.dumps({"mode":"synthetic-academic-lab", "graded":False,
                          "fixture":args.fixture, "fixture_passed":passed, **dataclasses.asdict(outcome)}))
        return 0 if passed else 1
    except LabError as exc:
        # LabError reasons are fixed, reviewed strings from this file, never raw OS errors.
        print(json.dumps({"status":"LAB_UNAVAILABLE", "graded":False, "fixture_passed":False, "reason":str(exc)}))
        return 2
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        # No host paths, raw diagnostics, secrets or internal details returned.
        print(json.dumps({"status":"LAB_UNAVAILABLE", "graded":False, "fixture_passed":False}))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
