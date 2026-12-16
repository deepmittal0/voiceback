import io
import json
import subprocess
import sys
import unittest
from pathlib import Path

from study import COLS, demo, evaluate, load_rows, shuffled_null, split, study_flags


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

    def test_null_flags_identify_pilot_and_no_clear_evidence(self):
        out = evaluate(self.rows, 42, "synthetic-null", shuffle=True)
        self.assertEqual(out["exploratory_label_shuffle"]["shuffles"], 499)
        self.assertTrue(0 < out["exploratory_label_shuffle"]["p_one_sided"] <= 1)
        codes = {flag["code"] for flag in out["study_flags"]}
        self.assertTrue({"SYNTHETIC_ONLY", "SMALL_HOLDOUT", "CHANCE_IN_INTERVAL"}.issubset(codes))
        self.assertNotIn("SHUFFLE_NOT_RUN", codes)
        self.assertIn("MIXED_STATISTICAL_CHECKS", codes)
        self.assertIn("brier", out["model_participant_macro"])

    def test_measurement_flags(self):
        train, test = split(self.rows, 42)
        train = [(pid, y, (x[0], x[1], x[2], 1.0)) for pid, y, x in train]
        flags = study_flags(train, test, {"brier": .25, "log_loss": .7}, [.45, .55], None,
                            "local-experiment", {"brier": .25, "log_loss": .69})
        pause = {f["code"] for f in flags if f.get("feature") == "pause_fraction"}
        self.assertEqual(pause, {"FLAT_FEATURE", "FEATURE_AT_CEILING", "FEATURE_SHIFT"})

    def test_shuffle_respects_participant_blocks_and_is_repeatable(self):
        g = [[(0, .1), (1, .9)]] * 8
        a = shuffled_null(g, 42, 1.0)
        self.assertEqual(a, shuffled_null(g, 42, 1.0))
        self.assertLess(a["p_one_sided"], .025)

    def test_cli_reports_only_aggregate_json(self):
        result = subprocess.run([sys.executable, str(Path(__file__).with_name("study.py")), "--demo", "null"],
                                check=True, capture_output=True, text=True)
        out = json.loads(result.stdout)
        self.assertEqual(out["dataset"], "synthetic-null")
        self.assertEqual(out["participants"], {"train": 48, "held_out": 16})
        self.assertNotIn("predictions", out)


if __name__ == "__main__":
    unittest.main()
