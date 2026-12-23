"""Run using py -B test_review_ranges.py. Temporary synthetic media only."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import deep_review_audit as audit
import review_ranges as rr


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class RangeTests(unittest.TestCase):
    def test_union(self):
        self.assertEqual(rr.subtract([(0, 9)], [(1, 2), (4, 5), (5, 8)]), [(0, 0), (3, 3), (9, 9)])
        self.assertEqual(rr.count([(0, 50), (20, 70)]), 71)
        self.assertEqual(rr.parse_recheck("88-93,100-101", 180, 5), [(83, 106)])
        with self.assertRaises(ValueError):
            rr.parse_recheck("1-180", 180, 3)
        with self.assertRaises(ValueError):
            rr.normalize_acts([dict(startFrame=1, endFrame=20)], 21)

    def test_stale_qa(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            target = output / "qa_audit_report.json"
            for code in [0, 1, 2]:
                target.write_text('{"critical_count":0,"criticals":[]}', encoding="utf8")
                with patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], code)):
                    with self.assertRaises(RuntimeError):
                        audit.run_base_audit(output / "input.mp4", None, "tech", output)

    def test_real_media(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            video = root / "审片测试.mp4"
            subprocess.run([
                "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=480x270:r=30:d=6,lutyuv=y=val*0.55+50",
                "-f", "lavfi", "-i", "sine=d=6:r=48000:f=400", "-c:v", "libx264",
                "-preset", "ultrafast", "-c:a", "aac", str(video)
            ], check=True)
            acts = root / "acts.json"
            acts.write_text(json.dumps({"acts": [
                dict(startFrame=0, endFrame=89), dict(startFrame=90, endFrame=179),
            ]}), encoding="utf-8")

            def run(label, *args):
                out = root / label
                result = subprocess.run([
                    sys.executable, "-B", str(Path(audit.__file__).resolve()), str(video),
                    "--out", str(out), "--acts-json", str(acts), *args
                ], capture_output=True, encoding="utf-8", errors="replace")
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                return read(out / "coverage_plan.json"), read(out / "deep_review_report.json")

            plan, report = run("local", "--recheck-frames", "88-93,100-101", "--context-frames", "5")
            self.assertEqual(plan["pending_view_ranges"], [[83, 106]])
            self.assertEqual(plan["pending_view_frames"], 24)
            self.assertEqual(len(report["seams"]), 1)
            self.assertEqual(report["base_qa_run"], False)
            self.assertEqual(len(report["dynamic_review_clips"]), 2)
            self.assertIn("PARTIAL", report["machine_status"])

            plan, report = run("prototype", "--mode", "prototype")
            self.assertEqual(plan["pending_view_frames"], 180)
            receipt = root / "prototype" / "review_evidence.json"
            self.assertEqual(rr.approved_ranges(receipt, video, rr.probe(video), []), [])
            proof = read(receipt)
            item = proof["ranges"][0]
            self.assertTrue(item["machineClear"])
            item.update(decision="APPROVED", userApproved=True, reviewer="test")
            receipt.write_text(json.dumps(proof), encoding="utf-8")
            self.assertEqual(rr.approved_ranges(receipt, video, rr.probe(video), []), [(0, 179)])

            plan, report = run("bare_skip", "--skip-acts", "2")
            self.assertEqual(plan["pending_view_ranges"], [[0, 179]])
            self.assertEqual(report["base_qa_run"], True)
            self.assertEqual(plan["review_status"], "PENDING_INDEPENDENT_REVIEW")

            item.update(startFrame=25, endFrame=70, av_sha256=rr.fingerprint(video, rr.probe(video), 25, 70))
            proof["ranges"].append(dict(item, av_sha256="outdated", startFrame=90, endFrame=135))
            receipt.write_text(json.dumps(proof), encoding="utf-8")
            plan, report = run("matched", "--approved-ranges", str(receipt))
            self.assertEqual(plan["pending_view_ranges"], [[0, 24], [71, 179]])
            self.assertEqual(plan["reused_approved_frames"], 46)
            self.assertEqual(plan["planned_union_frames"], 180)
            self.assertEqual(len(plan["notes"]), 1)


if __name__ == "__main__":
    unittest.main()
