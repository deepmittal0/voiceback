import io
import json
import subprocess
import sys
import unittest
from pathlib import Path

from study import COLS, demo, evaluate, load_rows, split


class StudyTests(unittest.TestCase):
    def setUp(self):
        self.rows = demo(42)
        self.header = ",".join(COLS) + "\n"
        self.sample = "p001,t1,yes,known_truth,15,12,3,0.25\n"

    def test_split_is_person_disjoint_and_order_invariant(self):
        train, test = split(self.rows, 42)
        self.assertTrue({p for p, *_ in train}.isdisjoint({p for p, *_ in test}))
        self.assertEqual({p for p, *_ in test}, {p for p, *_ in split(list(reversed(self.rows)), 42)[1]})

    def test_null_and_planted_are_distinguishable_in_synthetic_test(self):
        null = evaluate(self.rows, 42, "synthetic-null")
        planted = evaluate(demo(42, True), 42, "synthetic-planted")
        self.assertLess(abs(null["model"]["balanced_accuracy"] - .5), .10)
        self.assertGreater(planted["model"]["balanced_accuracy"], .85)
        self.assertEqual(null["constant_probability_baseline"]["brier"], .25)
        self.assertNotIn("p001", json.dumps(null))

    def test_csv_ok(self):
        self.assertEqual(load_rows(io.StringIO(self.header + self.sample))[0], ("p001", 0, (15., 12., 3., .25)))

    def test_csv_rejects_nonconsent_and_duplicate(self):
        for row in [self.sample.replace("yes", "no"), self.sample * 2]:
            with self.assertRaises(ValueError):
                load_rows(io.StringIO(self.header + row))

    def test_csv_rejects_nan_invalid_schema_and_names(self):
        for text in [self.header + self.sample.replace("15", "nan"),
                     self.header + self.sample.replace("p001", "Person Name"),
                     "wrong,header\n" + self.sample]:
            with self.assertRaises(ValueError):
                load_rows(io.StringIO(text))

    def test_unbalanced_holdout_is_rejected(self):
        with self.assertRaises(ValueError):
            split(self.rows[1:], 42)

    def test_cli_reports_only_aggregate_json(self):
        result = subprocess.run([sys.executable, str(Path(__file__).with_name("study.py")), "--demo", "null"],
                                check=True, capture_output=True, text=True)
        out = json.loads(result.stdout)
        self.assertEqual(out["dataset"], "synthetic-null")
        self.assertEqual(out["participants"], {"train": 48, "held_out": 16})
        self.assertNotIn("predictions", out)


if __name__ == "__main__":
    unittest.main()
