#!/usr/bin/env python3
"""Offline, aggregate-only Voiceback research on prompted conditions."""
import argparse
import csv
import hashlib
import json
import math
import random
import re
import statistics
import sys
from collections import defaultdict
from itertools import islice

FEATURES = ("blinks_per_min", "gaze_shifts_per_min", "head_motion_deg_s", "pause_fraction")
LIMITS = (180, 600, 1000, 1)
COLS = ("participant_id", "trial_id", "consent", "condition", *FEATURES)
CONDITIONS = {"known_truth": 0, "instructed_false": 1}
MAX_ROWS = 10000


def load_rows(source):
    reader = csv.DictReader(source)
    if reader.fieldnames is None or len(reader.fieldnames) != len(COLS) or set(reader.fieldnames) != set(COLS):
        raise ValueError("CSV must contain exactly the documented columns.")
    result, seen = [], set()
    for i, row in enumerate(islice(reader, MAX_ROWS + 1), 2):
        if len(result) == MAX_ROWS:
            raise ValueError("CSV exceeds 10,000 trials.")
        if None in row or any(v is None for v in row.values()):
            raise ValueError(f"Invalid column count on row {i}.")
        pid, tid = row["participant_id"], row["trial_id"]
        if not re.fullmatch(r"p[0-9]{3,8}", pid) or not re.fullmatch(r"t[0-9]{1,8}", tid):
            raise ValueError(f"Use pseudonymous participant and trial codes on row {i}.")
        if row["consent"] != "yes":
            raise ValueError(f"Current consent is required on row {i}.")
        if row["condition"] not in CONDITIONS or (pid, tid) in seen:
            raise ValueError(f"Missing assigned condition or duplicate trial on row {i}.")
        try:
            x = tuple(float(row[k]) for k in FEATURES)
        except ValueError as e:
            raise ValueError(f"Missing or non-numeric measurement on row {i}.") from e
        if not all(math.isfinite(v) and 0 <= v <= limit for v, limit in zip(x, LIMITS)):
            raise ValueError(f"Out-of-range measurement on row {i}.")
        seen.add((pid, tid))
        result.append((pid, CONDITIONS[row["condition"]], x))
    if not result:
        raise ValueError("CSV does not contain any trials.")
    return result


def split(rows, seed):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row[0]].append(row)
    if len(grouped) < 16:
        raise ValueError("At least 16 consenting participants are required for this pilot runner.")
    if any(len(g) < 4 or sum(y for _, y, _ in g) * 2 != len(g) for g in grouped.values()):
        raise ValueError("Each participant requires at least four trials, balanced across both assigned conditions.")
    ordered = sorted(grouped, key=lambda p: (hashlib.sha256(f"{seed}:{p}".encode()).digest(), p))
    n_test = max(4, len(ordered) // 4)
    train = [r for p in ordered[n_test:] for r in grouped[p]]
    test = [r for p in ordered[:n_test] for r in grouped[p]]
    return train, test


def sigmoid(z):
    return 1 / (1 + math.exp(-max(-50.0, min(50.0, z))))


def fit(train):
    columns = tuple(zip(*(r[2] for r in train)))
    means = [statistics.fmean(col) for col in columns]
    scales = [statistics.pstdev(col) or 1.0 for col in columns]

    def scaled(xs):
        return (1.0, *((v - m) / s for v, m, s in zip(xs, means, scales)))

    xs = [scaled(x) for _, _, x in train]
    weights = [0.0] * (len(FEATURES) + 1)
    for _ in range(120):
        grad = [0.0] * len(weights)
        for row, (_, truth, _) in zip(xs, train):
            error = sigmoid(sum(a * b for a, b in zip(row, weights))) - truth
            for i, value in enumerate(row):
                grad[i] += value * error
        for i in range(len(weights)):
            reg = 0.04 * weights[i] if i else 0
            weights[i] -= 0.1 * (grad[i] / len(train) + reg)

    def predict(xs):
        return sigmoid(sum(a * b for a, b in zip(scaled(xs), weights)))
    return predict


def metrics(scored):
    pos = [p for y, p in scored if y == 1]
    neg = [p for y, p in scored if y == 0]
    return {
        "balanced_accuracy": (statistics.fmean(p >= 0.5 for p in pos) + statistics.fmean(p < 0.5 for p in neg)) / 2,
        "brier": statistics.fmean((y - p) ** 2 for y, p in scored),
        "log_loss": statistics.fmean(-math.log(max(1e-12, p if y else 1 - p)) for y, p in scored),
    }


def shuffled_null(groups, seed, observed, repeats=499):
    """Fixed holdout predictions; shuffle assigned labels only within participants."""
    rng = random.Random(seed + 101)
    total = sum(map(len, groups))
    at_least_observed = 0
    prepared = [([y for y, _ in g], [p >= 0.5 for _, p in g]) for g in groups]
    for _ in range(repeats):
        correct = 0
        for labels, predicted in prepared:
            rng.shuffle(labels)
            correct += sum(actual == pred for actual, pred in zip(labels, predicted))
        # Every participant is label-balanced, so overall accuracy equals balanced accuracy.
        if correct / total >= observed - 1e-12:
            at_least_observed += 1
    return {"shuffles": repeats, "p_one_sided": (1 + at_least_observed) / (repeats + 1),
            "assumption": "The assigned labels are exchangeable within each held-out participant."}


def study_flags(train, test, aggregate, interval, null, dataset, baseline):
    flags = []
    def flag(code, detail, feature=None):
        entry = {"code": code, "detail": detail}
        if feature:
            entry["feature"] = feature
        flags.append(entry)

    group_sizes = defaultdict(int)
    for pid, _, _ in test:
        group_sizes[pid] += 1
    if dataset.startswith("synthetic-"):
        flag("SYNTHETIC_ONLY", "This run tests code behavior, not people.")
    if len(group_sizes) < 30:
        flag("SMALL_HOLDOUT", "Fewer than 30 held-out people; pilot-only heuristic, not a sample-size justification.")
    if max(group_sizes.values()) / len(test) > 0.20:
        flag("UNEQUAL_TRIAL_COUNTS", "One person contributes over 20% of held-out trials. Check the participant-macro metrics.")
    if interval[0] <= 0.5 <= interval[1]:
        flag("CHANCE_IN_INTERVAL", "The exploratory participant-bootstrap interval includes chance.")
    if aggregate["brier"] >= baseline["brier"] or aggregate["log_loss"] >= baseline["log_loss"]:
        flag("NO_PROBABILITY_GAIN", "At least one probability score did not improve on the 50% baseline.")
    if null is None:
        flag("SHUFFLE_NOT_RUN", "No label-shuffle result. Enable only if compatible with the randomized design.")
    elif null["p_one_sided"] >= 0.05:
        flag("SHUFFLED_LABEL_CHECK_NOT_CLEAR", "The result did not clearly beat the within-participant shuffled-label reference.")

    elif interval[0] <= 0.5 <= interval[1]:
        flag("MIXED_STATISTICAL_CHECKS", "The shuffle check is below 0.05, but the participant interval includes chance; do not call this robust.")

    for i, name in enumerate(FEATURES):
        tr = [x[i] for _, _, x in train]
        te = [x[i] for _, _, x in test]
        for label, values in (("training", tr), ("held-out", te)):
            if min(values) == max(values):
                flag("FLAT_FEATURE", f"All {label} values are identical; check the extractor.", name)
            ceiling = sum(v == LIMITS[i] for v in values)
            if ceiling / len(values) >= 0.10:
                flag("FEATURE_AT_CEILING", f"At least 10% of {label} values equal the input limit.", name)
        scale = statistics.pstdev(tr)
        if (scale > 0 and abs(statistics.fmean(te) - statistics.fmean(tr)) / scale >= 1.0) or (
                scale == 0 and any(v != tr[0] for v in te)):
            flag("FEATURE_SHIFT", "Held-out measurements differ markedly from training; check device, setup or sampling.", name)
    return flags


def evaluate(rows, seed, dataset, shuffle=False):
    train, test = split(rows, seed)
    predict = fit(train)
    scored = [(y, predict(x)) for _, y, x in test]
    groups = defaultdict(list)
    for (pid, _, _), score in zip(test, scored):
        groups[pid].append(score)
    aggregate = metrics(scored)
    # Resample people, not clips. These are exploratory percentile intervals.
    rng = random.Random(seed + 53)
    group_list = list(groups.values())
    # Each participant has both labels: cache the two class counts and correct predictions.
    counts = [(sum(y for y, _ in g), sum(1 - y for y, _ in g),
               sum(y == 1 and p >= 0.5 for y, p in g),
               sum(y == 0 and p < 0.5 for y, p in g)) for g in group_list]
    bootstrap = []
    for _ in range(400):
        draws = rng.choices(counts, k=len(counts))
        pos, neg, hit_pos, hit_neg = map(sum, zip(*draws))
        bootstrap.append((hit_pos / pos + hit_neg / neg) / 2)
    bootstrap.sort()
    interval = [bootstrap[10], bootstrap[389]]
    per_group = [metrics(g) for g in group_list]
    baseline = metrics([(y, 0.5) for y, _ in scored])
    null = shuffled_null(group_list, seed, aggregate["balanced_accuracy"]) if shuffle else None
    return {
        "dataset": dataset,
        "purpose": "Prompted-condition feasibility study; not a truthfulness assessment",
        "split_seed": seed,
        "participants": {"train": len({r[0] for r in train}), "held_out": len(groups)},
        "trials": {"train": len(train), "held_out": len(test)},
        "features": FEATURES,
        "model": aggregate,
        "model_participant_macro": {k: statistics.fmean(g[k] for g in per_group) for k in aggregate},
        "constant_probability_baseline": baseline,
        "balanced_accuracy_exploratory_participant_bootstrap_95": interval,
        "exploratory_label_shuffle": null,
        "study_flags": study_flags(train, test, aggregate, interval, null, dataset, baseline),
        "small_pilot": len(groups) < 30,
    }


def demo(seed, planted=False):
    rng = random.Random(seed)
    rows = []
    for i in range(64):
        pid = f"p{i:03}"
        base = rng.uniform(-1, 1)
        conditions = [0, 1] * 8
        rng.shuffle(conditions)
        for y in conditions:
            signal = y if planted else 0
            x = (max(0, 18 + 6 * base + rng.gauss(0, 4) + 12 * signal),
                 max(0, 12 + 4 * base + rng.gauss(0, 4) + 9 * signal),
                 max(0, 6 + 2 * base + rng.gauss(0, 2) + 2 * signal),
                 max(0, min(1, .25 + .04 * base + rng.gauss(0, .07) + .20 * signal)))
            rows.append((pid, y, x))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--demo", choices=("null", "planted"))
    mode.add_argument("--csv", help="Local CSV of consented, labeled aggregate measurements")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--shuffle", action="store_true",
                        help="Run an exploratory check only when assignments are exchangeable within each person")
    args = parser.parse_args()
    try:
        if args.demo:
            report = evaluate(demo(args.seed, args.demo == "planted"), args.seed, "synthetic-" + args.demo, shuffle=args.shuffle)
        else:
            with open(args.csv, "r", newline="", encoding="utf-8-sig") as source:
                report = evaluate(load_rows(source), args.seed, "local-experiment", shuffle=args.shuffle)
        print(json.dumps(report, indent=2, allow_nan=False))
    except (OSError, ValueError, csv.Error) as error:
        print(f"Study failed: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
