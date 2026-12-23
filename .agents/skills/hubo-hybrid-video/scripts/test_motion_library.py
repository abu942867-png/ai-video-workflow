"""Regression checks for edits that cross a project, a source timebase or a reuse boundary."""

from __future__ import annotations

import tempfile
import unittest
from fractions import Fraction
from pathlib import Path

import motion_catalog as catalog
from frame_clock import read_clock, samples, target_frame
from motion_history import validate_decision
from motion_library import manifest, suggest
from reference_index import draft_cuts, rows, verified_boundaries


class MotionWorkflow(unittest.TestCase):
    def test_installation_preflights_the_whole_batch_and_keeps_edits(self):
        with tempfile.TemporaryDirectory() as scratch:
            project = Path(scratch)
            (project / "package.json").write_text("{}")
            subset = catalog.choose(["Relay", "Press"])
            edited = project / "src/motion-kit/RunLengthPress.tsx"
            edited.parent.mkdir(parents=True)
            edited.write_text("// this episode")
            with self.assertRaises(ValueError):
                catalog.install(project, subset, entry=True)
            self.assertFalse((project / "src/gallery/Relay.tsx").exists())
            self.assertEqual(edited.read_text(), "// this episode")
            plan = catalog.install(project, subset, entry=True, prefix="Study", dry_run=True)
            self.assertFalse((project / "src/Study").exists())
            installed = catalog.install(project, subset, entry=True, prefix="Study")
            self.assertEqual(installed["created"], plan["created"])
            self.assertFalse(catalog.install(project, subset, entry=True, prefix="Study")["created"])
            self.assertFalse((project / "src/Study/data/words.ts").exists())
            with self.assertRaises(ValueError):
                catalog.install(project, catalog.choose(["Cues"]))
            self.assertFalse((project / "src/data/words.ts").exists())

    def test_recommendations_obey_meaning_and_do_not_infer_approval(self):
        db = manifest()
        db["recent"] = {}
        for text, recent, callback, expected in [
            ("一排连续同色像素怎样缩成三组、传过去再还原", [], False, "Relay"),
            ("一排连续同色像素怎样缩成三组、传过去再还原", ["Relay"], False, "Press"),
            ("3个并列观点", ["Pillars"], False, "Pillars"),
            ("开头解释采样，转轮为什么会倒着转", [], False, "Wheel"),
            ("再提第3个问题", ["Pillars"], True, "Revisit"),
        ]:
            with self.subTest(text=text, recent=recent):
                plan = suggest(db, text, callback, recent)
                self.assertEqual(plan["results"][0]["id"], expected)
        self.assertFalse(suggest(db, "瓦片上的露珠")["results"])
        row = dict(source="主控", issue="继续", change="", result="")
        choice = dict(motif="读写纸带", role="primary", verdict="selected", scope="本片")
        with self.assertRaises(ValueError):
            validate_decision(choice, row)
        with self.assertRaises(ValueError):
            validate_decision({**choice, "quote": "我选右边"}, {**row, "source": "用户"})
        validate_decision({**choice, "quote": "我选右边"}, {**row, "source": "用户", "issue": "我选右边"})

    def test_edited_draft_survives_and_incomplete_shots_are_rejected(self):
        with tempfile.TemporaryDirectory() as scratch:
            folder = Path(scratch)
            sha = "2" * 64
            index = dict(
                source_sha256=sha,
                shots=[
                    dict(source_frames=[0, 10], kind="automatic", note=""),
                    dict(source_frames=[10, 19], kind="automatic", note=""),
                ],
            )
            draft = draft_cuts(folder, index)
            draft.write_text(draft.read_text().replace("automatic", "checked", 1))
            another = draft_cuts(folder, index)
            self.assertNotEqual(draft, another)
            self.assertEqual(rows(draft)[0]["boundary_kind"], "checked")
            self.assertFalse((folder / "reviewed_cuts.csv").exists())
            for mutation in (
                dict(start_frame0="11"),
                dict(start_frame0="9"),
                dict(end_frame0_exclusive="18"),
                dict(source_sha256="4" * 64),
            ):
                with self.assertRaises(ValueError):
                    review = rows(another)
                    review[-1].update(mutation)
                    verified_boundaries(review, 19, sha)

    def test_real_vfr_stream_has_distinct_source_and_project_clocks(self):
        import av

        ticks = [
            2000,
            2040,
            2140,
            2170,
            2240,
            2300,
            2350,
            2400,
            2450,
            2470,
            2510,
            2530,
            2570,
            2700,
            2730,
            2840,
            2860,
            2900,
            2960,
        ]
        with tempfile.TemporaryDirectory() as scratch:
            video = Path(scratch) / "test.mkv"
            with av.open(str(video), "w") as out:
                stream = out.add_stream("ffv1", rate=25)
                stream.width = 32
                stream.height = 18
                stream.pix_fmt = "yuv420p"
                stream.codec_context.time_base = Fraction(1, 1000)
                for t in ticks:
                    frame = av.VideoFrame(32, 18, "yuv420p")
                    for plane in frame.planes:
                        plane.update(bytes(plane.buffer_size))
                    frame.pts = t
                    frame.time_base = Fraction(1, 1000)
                    for packet in stream.encode(frame):
                        out.mux(packet)
                for packet in stream.encode():
                    out.mux(packet)
            clock = read_clock(video)
            self.assertEqual(clock.pts0, 2000)
            self.assertEqual(clock.times[-1], 1)
            self.assertEqual([clock.pts(i) for i in range(clock.count)], ticks)
            self.assertEqual([s.frame0 for s, _ in samples(video, 2)], [0, 10])
            self.assertEqual([s.frame0 for s, _ in samples(video, 90)], list(range(len(ticks))))
            self.assertEqual([s.frame0 for s, _ in samples(video, None, 0.04, 0.4)], list(range(1, 7)))
            self.assertEqual(target_frame(clock.times[10], 30), 15)
            self.assertEqual(target_frame(clock.times[10], 60), 31)
            self.assertEqual(read_clock(video, through=0.51).count, 10)


if __name__ == "__main__":
    unittest.main()
