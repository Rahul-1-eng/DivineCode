import contextlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import lease_lab as lab


class LeaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix="lease-")
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.b=self.root/"b"; self.b.mkdir(mode=0o700)
        self.w=self.root/"w"; self.w.mkdir(mode=0o700)
        self.key=os.urandom(32)
        self.keyfile=self.root/"key"
        self.keyfile.write_bytes(self.key); self.keyfile.chmod(0o600)
        self.broker=lab.Broker(self.b,self.key)
        self.addCleanup(self.broker.db.close)

    def packet(self,op="claim",body=None,now=None,key=None,**changes):
        req={"protocol":lab.PROTOCOL,"worker":lab.WORKER,"nonce":os.urandom(16).hex(),
             "ts":int(time.time()) if now is None else now,"op":op,"body":body or {}}
        req.update(changes)
        return lab.sign(key or self.key,"request",req)

    def request(self,op="claim",body=None,now=None):
        return lab.verify(self.key,"response",self.broker.request(self.packet(op,body,now),now))["result"]

    def test_scope_replay_expiry_and_completion(self):
        now=int(time.time())
        first=self.broker.enqueue("python-42")
        second=self.broker.enqueue("cpp-42")
        for bad in [self.packet(key=b"x"*32),self.packet("enqueue"),self.packet(body={"source":"x"}),
                    self.packet(worker="other"),self.packet(now=now-31)]:
            with self.assertRaises(lab.LabError):
                self.broker.request(bad,now)
        packet=self.packet(now=now)
        lease=lab.verify(self.key,"response",self.broker.request(packet,now))["result"]
        self.assertEqual(lease["id"],first)
        with self.assertRaises(lab.LabError):
            self.broker.request(packet,now)
        self.assertEqual(self.request(now=now),{"kind":"busy"})
        body={"id":first,"lease":lease["lease"],"outcome":"passed"}
        wrong={**body,"lease":"0"*32}
        self.assertEqual(self.request("complete",wrong,now),{"kind":"rejected"})
        self.assertEqual(self.request("complete",body,now),{"kind":"ack"})
        self.assertEqual(self.request("complete",body,now),{"kind":"ack"})
        self.assertEqual(self.request("complete",{**body,"outcome":"failed"},now),{"kind":"rejected"})
        new=self.request(now=now)
        self.assertEqual(new["id"],second)
        after=now+lab.LEASE_SECONDS
        self.assertEqual(self.request(now=after),{"kind":"idle"})
        self.assertEqual(self.request("complete",{"id":second,"lease":new["lease"],"outcome":"passed"},after),{"kind":"expired"})
        self.assertEqual(self.broker.inspect()[1]["outcome"],"unknown")

    def test_queue_cap_and_fixture_allowlist(self):
        with self.assertRaises(lab.LabError):
            self.broker.enqueue("arbitrary")
        for _ in range(lab.MAX_QUEUE):
            self.broker.enqueue("python-42")
        with self.assertRaises(lab.LabError):
            self.broker.enqueue("python-42")

    def test_worker_retries_completion_only_and_recovers_running_receipt(self):
        self.broker.enqueue("python-42")
        def rpc(endpoint,key,op,body):
            return self.request(op,body)
        with patch.object(lab,"rpc",side_effect=rpc),patch.object(lab,"run_fixed_fixture",return_value="passed") as run:
            # Lost completion response after broker commits; retry on next run.
            def loss(endpoint,key,op,body):
                value=rpc(endpoint,key,op,body)
                if op=="complete":
                    raise OSError("lost ack")
                return value
            with patch.object(lab,"rpc",side_effect=loss),self.assertRaises(OSError):
                lab.worker_once(self.w,None,self.key)
            self.assertEqual(run.call_count,1)
            self.assertEqual(lab.worker_once(self.w,None,self.key),"passed")
            self.assertEqual(run.call_count,1)
            self.assertEqual(lab.worker_once(self.w,None,self.key),"idle")
        self.broker.enqueue("cpp-42")
        with patch.object(lab,"rpc",side_effect=rpc),patch.object(lab,"run_fixed_fixture",side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                lab.worker_once(self.w,None,self.key)
        with patch.object(lab,"rpc",side_effect=rpc),patch.object(lab,"run_fixed_fixture") as run:
            self.assertEqual(lab.worker_once(self.w,None,self.key),"unknown")
            run.assert_not_called()
        self.assertEqual(self.broker.inspect()[1]["outcome"],"unknown")

    def test_bad_lease_no_execution(self):
        lease={"kind":"lease","id":"a"*32,"lease":"b"*32,"fixture":"python-42",
               "digest":"0"*64,"expires":int(time.time())+120}
        for bad in (lease,{**lease,"digest":lab.FIXTURE_DIGESTS["python-42"],"source":"x"}):
            with patch.object(lab,"rpc",return_value=bad),patch.object(lab,"run_fixed_fixture") as run:
                with self.assertRaises(lab.LabError):
                    lab.worker_once(self.w,None,self.key)
                run.assert_not_called()

    def test_process_entries_end_to_end_pipe_fake_runner(self):
        # Isolated temp copy; replace ONLY sibling runner with test double.
        # Real lease CLI broker + worker processes, actual subprocess pipe and SQLite.
        app=self.root/"app"; app.mkdir()
        shutil.copyfile(Path(lab.__file__),app/"lease_lab.py")
        fake=app/"runner.py"
        fake.write_text("FIXTURES="+repr(lab.FIXTURES)+"\n"
                        "if __name__ == '__main__':\n"
                        " import json,sys,os,pathlib\n"
                        " assert os.environ.get('DIVINE_ISOLATE_LAB_ENABLED')=='true'\n"
                        " assert 'LAB_TEST_SECRET' not in os.environ\n"
                        " p=pathlib.Path(__file__).with_name('runs'); p.write_text((p.read_text() if p.exists() else '')+sys.argv[1]+'\\n')\n"
                        " print(json.dumps({'mode':'synthetic-academic-lab','graded':False,'fixture':sys.argv[1],'fixture_passed':True,'status':FIXTURES[sys.argv[1]][3],'stdout':'42\\n'}))\n")
        base=[sys.executable,"-B",str(app/"lease_lab.py")]
        bargs=["--state",str(self.b),"--key",str(self.keyfile)]
        wargs=["--state",str(self.w),"--key",str(self.keyfile),"--broker-state",str(self.b)]
        env={"PATH":"/usr/bin:/bin","DIVINE_ISOLATE_LAB_BROKER_ENABLED":"true",
             "DIVINE_ISOLATE_LAB_WORKER_ENABLED":"true","DIVINE_ISOLATE_LAB_ENABLED":"true",
             "LAB_TEST_SECRET":"not-forwarded"}
        def cli(action,args,environment=env):
            p=subprocess.run([*base,action,*args],env=environment,capture_output=True,timeout=8)
            return p.returncode,json.loads(p.stdout)
        self.assertEqual(cli("enqueue",bargs+["--fixture","python-42"],{"PATH":"/usr/bin:/bin"})[1]["status"],"DISABLED")
        self.assertEqual(cli("worker-once",wargs,{"PATH":"/usr/bin:/bin","DIVINE_ISOLATE_LAB_WORKER_ENABLED":"true"})[1]["status"],"DISABLED")
        self.assertEqual(cli("enqueue",bargs+["--fixture","python-42"])[0],0)
        self.assertEqual(cli("worker-once",wargs)[1]["result"],"passed")
        self.assertEqual(cli("worker-once",wargs)[1]["result"],"idle")
        self.assertEqual((app/"runs").read_text(),"python-42\n")
        jobs=cli("inspect",bargs)[1]["result"]
        self.assertEqual(jobs[0]["state"],"done")
        self.assertEqual(jobs[0]["outcome"],"passed")
        self.assertNotIn("stdout",jobs[0])
        # Forged HMAC sent via real bounded broker pipe is rejected.
        bad=subprocess.run([*base,"broker-request",*bargs],env=env,
                           input=lab.canonical(self.packet(key=b"x"*32))+b"\n",
                           capture_output=True,timeout=5)
        self.assertEqual(bad.returncode,2)
        self.assertEqual(json.loads(bad.stdout)["status"],"LAB_UNAVAILABLE")


if __name__=="__main__":
    unittest.main()
