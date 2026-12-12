import test from "node:test";
import assert from "node:assert/strict";
import {
  CameraPulseQuality,
  foreheadPatch,
  mountLabs,
  summarizePixels,
} from "../web/lab-signals.js";

const normal = (i, overrides = {}) => ({
  time: i * 90,
  luma: 0.42,
  clipped: 0,
  x: 72,
  y: 90,
  scale: 80,
  ...overrides,
});

test("stable synthetic frame samples only unlock the quality label, never a pulse", () => {
  const m = new CameraPulseQuality();
  for (let i = 0; i < 120; i++) m.add(normal(i));
  const quality = m.quality();
  assert.equal(quality.state, "ready");
  assert.match(quality.message, /withheld/);
  assert.ok(!("bpm" in quality) && m.samples.length <= 112);
  m.add(normal(133));
  assert.equal(m.quality().state, "collecting"); // discontinuity invalidates the prior window
  m.clear();
  assert.equal(m.quality().state, "unavailable");
});

test("dim, clipped, unstable lighting and camera motion fail the gate", () => {
  for (const shape of [
    () => ({ luma: 0.05 }),
    () => ({ clipped: 0.25 }),
    (i) => ({ luma: i % 2 ? 0.22 : 0.49 }),
    (i) => ({ x: 72 + i * 3 }),
  ]) {
    const m = new CameraPulseQuality();
    for (let i = 0; i < 100; i++) m.add(normal(i, shape(i)));
    assert.equal(m.quality().state, "weak");
    assert.match(m.quality().message, /No pulse estimate/);
  }
});

test("geometry and RGB summaries validate their inputs", () => {
  const f = [];
  f[10] = { x: 0.53, y: 0.22 };
  f[9] = { x: 0.53, y: 0.38 };
  f[33] = { x: 0.35, y: 0.42 };
  f[263] = { x: 0.67, y: 0.42 };
  assert.ok(foreheadPatch(f, 640, 480));
  assert.equal(foreheadPatch(f, 80, 80), null);
  f[10] = { x: 0.01, y: 0.01 };
  f[9] = { x: 0.01, y: 0.1 };
  assert.equal(foreheadPatch(f, 640, 480), null);
  const summary = summarizePixels(
    new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]),
  );
  assert.ok(Math.abs(summary.luma - 0.5) < 1e-12);
  assert.equal(summary.clipped, 1);
  assert.equal(summarizePixels([]), null);
});

test("screen adapter is off until opted in, and reset clears camera and age visibility", () => {
  const cameraToggle = { checked: true },
    cameraStatus = {},
    ageToggle = { checked: true },
    ageStatus = {};
  const ui = mountLabs({ cameraToggle, cameraStatus, ageToggle, ageStatus });
  assert.equal(cameraToggle.checked, false);
  assert.equal(ageToggle.checked, false);
  ui.observe(null, null, 0);
  assert.equal(cameraStatus.textContent, "");
  cameraToggle.checked = true;
  cameraToggle.onchange();
  ui.observe(null, null, 500);
  assert.match(cameraStatus.textContent, /No usable face patch/);
  ageToggle.checked = true;
  ageToggle.onchange();
  assert.match(ageStatus.textContent, /No image was analyzed/);
  ui.reset();
  assert.equal(cameraStatus.textContent, "");
  assert.equal(ageStatus.textContent, "");
});
