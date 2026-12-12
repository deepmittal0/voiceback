import test from "node:test";
import assert from "node:assert/strict";
import { Signals, bpmFromHrs } from "../web/signals.js";
test("Bluetooth HRS flags, lengths and contact indications", () => {
  assert.equal(bpmFromHrs([0, 69]), 69);
  assert.equal(bpmFromHrs([1, 0, 1]), 256);
  assert.equal(bpmFromHrs([30, 80, 0, 0, 1, 0]), 80);
  for (const bytes of [
    [4, 72],
    [32, 70],
    [0, 0],
    [8, 72],
    [16, 72, 23],
    [0, 72, 3],
    [-1, 75],
    [],
    [1, 99],
    null,
  ])
    assert.equal(bpmFromHrs(bytes), null);
});
test("pulse is opt-in, ordered, expiring and source-labelled", () => {
  const s = new Signals();
  s.ingest([0, 70], 1, "Simulated sample", 1);
  assert.equal(s.sample, null);
  s.enable(true);
  s.ingest([0, 75], 100, "Bluetooth HRS sensor", 101);
  for (const time of [99, 100, 1000]) s.ingest([0, 1], time, "other", 101);
  assert.equal(s.current(102).sample.bpm, 75);
  assert.equal(s.sample.source, "Bluetooth HRS sensor");
  s.ingest([], 103, "Bluetooth HRS sensor", 104);
  assert.equal(s.sample, null);
  s.ingest([0, 70], 110, "Simulated sample", 110);
  assert.equal(s.current(10110).sample, null);
  s.enable(false);
  s.ingest([0, 80], 20000, "Simulated sample", 20000);
  assert.equal(s.sample, null);
});
test("lip motion and check-in are independent and clear on privacy reset", () => {
  const s = new Signals();
  s.check("Happy", 0);
  s.observe([0.1, 0.4, 0, 1], 2);
  s.observe([0.2, 0.4, 0, 1], 5);
  assert.equal(s.current(5).lip.label, "Lip movement observed");
  assert.equal(s.feeling.value, "Happy");
  s.observe(null, 8);
  assert.equal(s.lip, null);
  assert.equal(s.current(120000).feeling, null);
  s.check("invented inference", 120001);
  assert.equal(s.feeling, null);
  s.check("Worried", 120002);
  s.reset();
  assert.deepEqual(s.current(120003), {
    sample: null,
    lip: null,
    feeling: null,
  });
});
