import test from "node:test";
import assert from "node:assert/strict";
import {
  clip,
  dtw,
  neural,
  random,
  resample,
  runCase,
} from "./recognition.mjs";

test("random and clips are deterministic, condition/split actually changes data", () => {
  const a = random(17),
    b = random(17);
  assert.deepEqual(
    Array.from({ length: 20 }, a),
    Array.from({ length: 20 }, b),
  );
  const first = clip(1, 1729);
  assert.deepEqual(first, clip(1, 1729));
  assert.notDeepEqual(first, clip(1, 1730));
  for (const condition of [
    "early",
    "late",
    "lowLight",
    "side",
    "distance",
    "glasses",
    "friday",
  ])
    assert.notDeepEqual(first, clip(1, 1729, condition));
  assert.equal(first[0].length, 8);
});

test("resampling preserves endpoints; constrained DTW tolerates a held pose", () => {
  const seq = [[0], [0.5], [1]];
  assert.deepEqual(resample(seq, 5), [[0], [0.25], [0.5], [0.75], [1]]);
  assert.equal(dtw(seq, [[0], [0], [0.5], [1], [1]]), 0);
  assert.ok(dtw(seq, [[1], [0.5], [0]]) > 0.2);
  assert.equal(dtw([], seq), Infinity);
});

test("seeded MLP rank order is reproducible", () => {
  const classes = [0, 1, 2];
  const train = classes.flatMap((label) =>
    [1, 2, 3].map((i) => ({ label, frames: clip(label, 10 * label + i) })),
  );
  const a = neural(train, 3, 1729),
    b = neural(train, 3, 1729);
  assert.deepEqual(a(clip(0, 105)), b(clip(0, 105)));
});

test("aggregate denominators distinguish known outcomes and unknown accepts", () => {
  for (const model of ["fixed", "dtw", "neural"]) {
    const r = runCase({ terms: 5, takes: 2, model }, 24);
    assert.equal(r.correct + r.rejected + r.wrong, 20);
    assert.equal(r.unknownAccepted + r.unknownRejected, 30);
    assert.equal(
      r.negatives.reduce((s, x) => s + x, 0),
      r.unknownAccepted,
    );
    assert.ok(r.p50 >= 0 && r.p95 >= r.p50);
  }
});

test("language labels are distinct Unicode metadata on equivalent synthetic lip cohorts", async () => {
  const { languageCohorts } = await import("./recognition.mjs");
  const cohorts = languageCohorts(1729);
  const counts = (row) => [
    row.correct,
    row.rejected,
    row.wrong,
    row.unknownAccepted,
    row.unknownRejected,
  ];
  assert.equal(cohorts.length, 6);
  assert.deepEqual(
    cohorts.filter((row) => row.condition === "clean").map((row) => row.locale),
    ["en", "hi", "ar"],
  );
  assert.match(
    cohorts.find((row) => row.locale === "hi").phrases[0],
    /\p{Script=Devanagari}/u,
  );
  assert.match(
    cohorts.find((row) => row.locale === "ar").phrases[0],
    /\p{Script=Arabic}/u,
  );
  for (const condition of ["clean", "side"]) {
    const rows = cohorts.filter((row) => row.condition === condition);
    assert.equal(rows[0].correct + rows[0].rejected + rows[0].wrong, 20);
    assert.deepEqual(rows.map(counts), Array(3).fill(counts(rows[0])));
  }
});
