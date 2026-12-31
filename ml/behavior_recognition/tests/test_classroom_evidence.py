import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from behavior_recognition.classroom_evidence import (
    beam_scores,
    difficulty_audit,
    probe_windows,
    rating_agreement,
)


class ClassroomEvidenceTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_compare_only_same_clip_and_person_once_per_pair(self):
        def ratings(index, category):
            row = {"clipIdx": 1, "startFrame": 0, "endFrame": 25, "people": [
                {"name": "A", "category": category}, {"name": "B", "category": "NA"},
            ]}
            path = self.root / f"video_01-rater{index}.json"
            path.write_text(json.dumps([row]), encoding="utf-8")

        for i, category in enumerate(["Engage", "Highly Engage", "Engage", "Disengage", ""]):
            ratings(i, category)
        report = rating_agreement(self.root)
        self.assertEqual(report["rated_by_two_or_more"], 1)
        self.assertEqual(report["pairs"], 6)
        self.assertEqual(report["exact_pairs"], 1)
        self.assertEqual(report["agreement_2"], 0.5)

    def test_pause_marks_end_of_evidence_and_external_interruptions_are_excluded(self):
        log = self.root / "1_1_engagement_log.csv"
        with log.open("w", newline="") as stream:
            rows = csv.writer(stream)
            rows.writerow(["video_uid", "system_time_sec", "is_paused", "engagement_report"])
            for second in range(205):
                rows.writerow(["training" if second < 5 else "video", second * 1000,
                               int(second in [3, 50, 51, 100, 150, 155, 200]),
                               {4: 3, 52: "1.0", 101: "X", 151: "N/A", 156: "3", 201: "5"}.get(second, "")])
        self.assertEqual(probe_windows(log), ([(0, 3000)], [(50_000, 1), (200_000, 5)]))
        beam = self.root / "1_1_BeamEyeTracker.csv"
        with beam.open("w", newline="") as stream:
            rows = csv.writer(stream)
            rows.writerow(["sys_time", "head_conf_int", "rot_m13", "rot_m23", "rot_m33",
                           "gaze_conf_int", "gaze_por_x", "gaze_por_y"])
            for second in range(205):
                moved = int(second >= 156)
                rows.writerow([second * 1000, 1, moved, 0, 1 - moved, 1, moved * 10, 0])
        result = difficulty_audit(self.root)
        self.assertEqual(result["head"]["windows"], 2)
        self.assertEqual(result["head"]["mean_auc"], 1)
        self.assertEqual(result["gaze"]["higher_difficulty"], 1)
        with beam.open("a") as stream:
            stream.write("190000,1,0,0,1,1,0,0\n")
        masked = beam_scores(beam, *probe_windows(log))
        self.assertEqual(masked["head"], [(False, 0.0)])
        with self.assertRaisesRegex(ValueError, "both difficulty levels"):
            difficulty_audit(self.root)
