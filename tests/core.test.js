import test from "node:test";
import assert from "node:assert/strict";
import {
  Dictionary,
  Conversation,
  features,
  sign,
  FEATURE_COUNT,
  trimMotion,
  dtw,
} from "../web/core.js";
const seq = (base, n = 12) =>
  Array.from({ length: n }, (_, i) =>
    Array(FEATURE_COUNT).fill(base + (i / (n - 1)) * 0.1),
  );
const trained = () => {
  const d = new Dictionary();
  for (const x of [0, 1, 2])
    for (const off of [0, 0.01]) d.train("phrase " + x, seq(x + off));
  return d;
};
test("ranks held-out synthetic sequence at a different speed", () => {
  const r = trained().infer(seq(1.02, 21));
  assert.equal(r.abstain, false);
  assert.equal(r.ranked[0].label, "phrase 1");
});
test("unknown, ambiguous, and undertrained abstain", () => {
  const d = trained();
  assert.ok(d.infer(seq(8)).abstain);
  d.train("duplicate", seq(0));
  d.train("duplicate", seq(0));
  assert.ok(d.infer(seq(0)).abstain);
  assert.ok(new Dictionary().infer(seq(0)).abstain);
});
test("malformed input rejected", () => {
  const d = trained();
  for (const bad of [[], seq(NaN), [[1, 2]], seq(1, 181)])
    assert.throws(() => d.infer(bad));
  assert.throws(() => d.train(" ", seq(1)));
});
test("pending is private, neutral then continuous hold required", () => {
  const s = new Conversation();
  s.active = true;
  s.offer(["a", "b"]);
  for (const t of [0, 600]) s.gesture("one", t);
  assert.equal(s.caption, "");
  s.gesture("", 610);
  s.gesture("two", 620);
  s.gesture("two", 870);
  s.gesture("two", 1119);
  assert.equal(s.caption, "");
  s.gesture("two", 1120);
  assert.equal(s.caption, "b");
});
test("reject and pause invalidate drafts", () => {
  const s = new Conversation();
  s.active = true;
  s.offer(["a"]);
  s.gesture("", 0);
  s.gesture("reject", 2);
  s.gesture("reject", 252);
  s.gesture("reject", 502);
  assert.equal(s.confirm(0), false);
  s.offer(["b"]);
  s.pause();
  assert.equal(s.confirm(0), false);
});
test("empty landmarks and manual AAC", () => {
  assert.equal(features(null, null), null);
  assert.equal(sign(null), "");
  const s = new Conversation();
  s.offer(["I feel calm"]);
  assert.ok(s.confirm(0));
  assert.equal(s.caption, "I feel calm");
});

test("a long tracking gap cannot count as a held gesture", () => {
  const s = new Conversation();
  s.active = true;
  s.offer(["yes"]);
  s.gesture("", 0);
  s.gesture("one", 10);
  s.gesture("one", 2010);
  assert.equal(s.caption, "");
});

test("deadline rejects stale touch and gesture decisions", () => {
  const s = new Conversation();
  s.active = true;
  s.offer(["first"], 1000, 10);
  assert.equal(s.confirm(0, 1010), false);
  s.offer(["second"], 500, 2000);
  s.gesture("", 2000);
  for (const t of [2001, 2250, 2501]) s.gesture("one", t);
  assert.equal(s.caption, "");
  s.offer(["accessible"], Infinity, 0);
  assert.equal(s.confirm(0, 100000), true);
});

test("phrase labels ignore case and Unicode whitespace, with readable original text", () => {
  const d = new Dictionary();
  d.train("  Please   Wait  ", seq(0));
  d.train("pleaseWAIT", seq(0.01));
  assert.equal(d.count("PLEASE\u00a0WAIT"), 2);
  assert.equal(d.samples.size, 1);
  d.train("Yes", seq(1));
  d.train("yes", seq(1));
  assert.equal(d.infer(seq(0)).ranked[0].label, "Please Wait");
});

test("phrase manager lists, atomically re-records and deletes by canonical label", () => {
  const d = trained();
  assert.deepEqual(d.list()[1], {
    label: "phrase 1",
    count: 2,
    language: "en-US",
    category: "",
    favorite: false,
  });
  assert.throws(() => d.replace("PHRASE1", []));
  assert.equal(d.count("phrase1"), 2);
  d.replace("PHRASE1", seq(1.05));
  assert.equal(d.count("phrase1"), 1);
  d.train("phrase 1", seq(1.06));
  assert.equal(d.infer(seq(1.06)).ranked[0].label, "phrase 1");
  assert.equal(d.delete(" PHRASE1 "), true);
  assert.equal(d.count("phrase 1"), 0);
  assert.equal(d.list().length, 2);
});

test("features are aspect-correct and include face-relative hand position and oriented palm", () => {
  const face = Array.from({ length: 478 }, () => ({ x: 0.4, y: 0.4 }));
  face[33] = { x: 0.3, y: 0.4 };
  face[263] = { x: 0.5, y: 0.4 };
  face[14] = { x: 0.4, y: 0.5 };
  const hand = Array.from({ length: 21 }, () => ({ x: 0.6, y: 0.6, z: 0 }));
  hand[5] = { x: 0.7, y: 0.55, z: 0 };
  hand[17] = { x: 0.6, y: 0.45, z: 0.1 };
  const squash = (ps) =>
    ps.map((p) => ({ ...p, x: p.x / 2, z: (p.z ?? 0) / 2 }));
  const f = features(face, hand, 100, 100),
    g = features(squash(face), squash(hand), 200, 100);
  assert.deepEqual(f, g);
  assert.ok(f[8] > 0 && f[9] > 0 && f[13] === 1);
  const flipped = [...hand];
  [flipped[5], flipped[17]] = [flipped[17], flipped[5]];
  const opposite = features(face, flipped, 100, 100);
  assert.ok(
    f.slice(10, 13).every((x, i) => Math.abs(x + opposite[10 + i]) < 1e-10),
  );
  assert.equal(features(face, null, 100, 100)[13], 0);
});

test("motion trim removes idle bookends and DTW tolerates uneven timing", () => {
  const motion = seq(1, 12),
    padded = [
      ...Array(20).fill(motion[0]),
      ...motion,
      ...Array(20).fill(motion.at(-1)),
    ];
  const t = trimMotion(padded);
  assert.ok(t.length < padded.length / 2);
  assert.equal(trimMotion(Array(16).fill(motion[0])).length, 0);
  const uneven = motion.flatMap((f, i) => Array(i < 5 ? 3 : 1).fill(f));
  assert.ok(dtw(trimMotion(uneven), t) < 0.035);
  assert.ok(dtw(t, seq(2)) > 0.5);
});

test("rest is an explicit negative class and is never offered as a caption", () => {
  const d = trained();
  d.trainRest(seq(1, 11));
  d.trainRest(seq(1.01, 14));
  const negative = d.infer(seq(1.01, 20));
  assert.deepEqual(negative.ranked, []);
  assert.equal(negative.reason, "rest");
  const idle = d.infer(Array(12).fill(seq(0)[0]));
  assert.equal(idle.reason, "rest");
  assert.equal(idle.abstain, true);
  assert.equal(d.infer(seq(2)).ranked[0].label, "phrase 2");
  const restored = Dictionary.fromSnapshot(d.snapshot());
  assert.equal(restored.rests.length, 2);
  assert.equal(restored.infer(seq(1)).reason, "rest");
  restored.clearRest();
  assert.equal(restored.rests.length, 0);
});

test("language tags separate phrases and favorites from the same text", () => {
  const d = trained();
  d.train("A", seq(0), "hi-IN");
  d.train("a", seq(0.01), "hi-IN");
  d.train("B", seq(1), "hi-IN");
  d.train("b", seq(1.01), "hi-IN");
  d.setMetadata("A", "hi-IN", { category: "Basics", favorite: true });
  assert.equal(d.infer(seq(0), "hi-IN").ranked[0].label, "A");
  assert.equal(d.infer(seq(0), "ar-SA").abstain, true);
  assert.equal(d.count("A", "en-US"), 0);
  assert.equal(d.count("A", "hi-IN"), 2);
  assert.ok(
    Dictionary.fromSnapshot(d.snapshot())
      .list()
      .some((x) => x.label === "A" && x.favorite && x.category === "Basics"),
  );
});
