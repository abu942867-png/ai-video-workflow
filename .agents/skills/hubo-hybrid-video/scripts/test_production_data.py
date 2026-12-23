"""Run with py -B test_production_data.py in this directory."""
from pathlib import Path
import json
import tempfile
import unittest

import numpy as np
import gate1_preflight as gate
import production_data as data
import qa_audit as qa


class TimelineChecks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.project = Path(tmp.name)
        self.folder = self.project / "src/data"
        self.folder.mkdir(parents=True)

    def test_cuts_and_boundary_margin(self):
        errors, warnings = [], []
        cuts = data.load_cut_frames({"cuts": [{"frame": 510, "sec": 17}]})
        self.assertEqual(cuts, data.load_cut_frames({"cuts_sec": [17]}))
        gate.check_splices([(480, 540)], cuts, errors, warnings)
        self.assertIn("HOST_HIDDEN_CUT", errors[0])
        gate.check_splices([(510, 550), (515, 570)], cuts, errors, warnings)
        self.assertEqual((len(errors), len(warnings)), (1, 1))
        with self.assertRaises(ValueError):
            data.load_cut_frames({"cut_count": 1, "cuts": []})

    def test_word_correction_and_pause(self):
        words = self.folder / "words.ts"
        source = 'const WORD_TOKENS = [{i:0,t:"肚",s:0,e:0.5,sf:0,ef:15},{i:1,t:"子",s:1.2,e:1.7,sf:36,ef:51}];'
        words.write_text(source, encoding="utf8")
        corrections = self.folder / "word_corrections.json"
        corrections.write_text(json.dumps({"0": {"from": "肚", "to": "柱"}}), encoding="utf8")
        warnings = []
        stat = gate.check_subtitle_pauses(self.project, '[0,51,"柱子"]', warnings)
        self.assertEqual(stat["pause_review_cues"], [1])
        self.assertIn("柱", warnings[0])
        self.assertEqual(words.read_text(encoding="utf8"), source)
        corrections.write_text('{"0":{"from":"x","to":"y"}}', encoding="utf8")
        with self.assertRaises(ValueError):
            data.load_words(self.project)

    def test_subtitle_sources(self):
        inline = self.folder / "timeline.ts"
        inline.write_text('const timeline={subtitles:[{startSec:0,endSec:1.5,text:"甲",surface:"light"}]};', encoding="utf8")
        cues = qa.parse_timeline_subtitles(self.project)
        standalone = self.folder / "subtitles.ts"
        standalone.write_text('const SUBTITLES=[{startFrame:0,endFrame:45,text:"甲",surface:"light"}];', encoding="utf8")
        self.assertEqual(len(cues), 1)
        self.assertEqual(qa.parse_timeline_subtitles(self.project), cues)

    def test_declared_zoomed_host(self):
        (self.folder.parent / "MainVideo.tsx").write_text(
            '<LiveHost videoStartFromFrame={206} durationFrames={245} scale={1.36}/>', encoding="utf8")
        self.assertEqual(data.host_plan(self.project), ([(206, 451)], 1))
        prev = np.zeros((135, 240, 3), dtype=np.uint8)
        current = prev.copy()
        current[:, 174:220] = 200
        center, side = qa.center_and_side_delta(prev, current)
        self.assertEqual(center, 0)
        self.assertGreater(side, 20)
        current[:, 100:125] = 200
        self.assertGreater(qa.center_and_side_delta(prev, current)[0], 20)

    def test_caption_band_and_single_glyph(self):
        frame = np.zeros((270, 480, 3), dtype=np.uint8)
        frame[:230, :240] = 240  # bright left panel ends above dark subtitle band
        frame[241:251, 238:242] = 230
        cue = {"text": "不", "surface": "dark"}
        issues = []
        qa.inspect_caption(frame, 1, cue, issues, set())
        self.assertEqual(issues, [])
        frame[241:251, 238:242] = 0
        qa.inspect_caption(frame, 1, cue, issues, set())
        self.assertEqual(issues[0]["type"], "LOW_VISIBILITY_DARK_SUBTITLE")


if __name__ == "__main__":
    unittest.main()
