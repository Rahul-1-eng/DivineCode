import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import https_lab as https
import lease_lab as lab

GATES = {k:"true" for k in (
    https.GATE,"DIVINE_ISOLATE_LAB_ENABLED","DIVINE_ISOLATE_LAB_BROKER_ENABLED",
    "DIVINE_ISOLATE_LAB_WORKER_ENABLED")}


class HTTPSLabTests(unittest.TestCase):
    def test_disabled_entry_point(self):
        with tempfile.TemporaryDirectory() as d:
            result=subprocess.run([sys.executable,"-B",str(Path(https.__file__)),"--state",d],
                                  env={"PATH":"/usr/bin:/bin"},capture_output=True,timeout=5)
            self.assertEqual(result.returncode,2)
            self.assertEqual(json.loads(result.stdout)["status"],"DISABLED")
            self.assertEqual(list(Path(d).iterdir()),[])

    def test_actual_tls_broker_and_worker_journal(self):
        fixtures=list(lab.FIXTURES)
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,GATES,clear=True):
            with patch.object(lab,"run_fixed_fixture",return_value="passed") as runner:
                result=https.selftest(d,fixtures)
            self.assertFalse(result["graded"])
            self.assertEqual(result["status"],"LAB_ONLY")
            self.assertTrue(all(result["checks"].values()),result)
            self.assertEqual([x["fixture"] for x in result["fixtures"]],fixtures)
            self.assertTrue(all(x["state"]=="done" and x["outcome"]=="passed" for x in result["fixtures"]))
            self.assertEqual(runner.call_count,len(fixtures))
            self.assertEqual([x.args[0] for x in runner.call_args_list],fixtures)
            self.assertEqual(sorted(x.name for x in Path(d).iterdir()),["broker","worker"])


if __name__=="__main__":
    unittest.main()
