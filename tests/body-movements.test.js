import assert from "node:assert/strict";
import test from "node:test";
import {
  BODY_MOTIONS,
  classifyBodyMovement as classify,
  createBodyMovementSession,
} from "../web/body-movements.js";

const p = (x, y, z = 0) => ({ x, y, z, visibility: 0.95 });
function clip(
  motion,
  { step = 100, aspect = 1, bad = false, side = false, oneHand = false } = {},
) {
  return Array.from({ length: 12 }, (_, i) => {
    const l = [];
    const is = (id) => motion === id && i >= 4 && i <= 8;
    const hold = (id) => motion === id && i >= 4;
    l[0] = p(
      0.5 + (is("shake") ? (i < 6 ? -0.058 : 0.058) : 0),
      0.29 + (is("nod") ? 0.045 : 0),
    );
    l[7] = p(0.455, 0.27);
    l[8] = p(0.545, 0.27);
    const shoulder = 0.45 - (is("shrug") ? 0.041 : 0),
      z = hold("lean-forward") ? -0.07 : hold("lean-back") ? 0.07 : 0;
    l[11] = p(0.38, shoulder, side ? -0.11 : z);
    l[12] = p(0.62, shoulder, side ? 0.11 : z);
    l[23] = p(0.43, 0.71);
    l[24] = p(0.57, 0.71);
    l[13] = p(0.31, 0.63);
    l[14] = p(0.69, 0.63);
    l[15] = p(0.32, 0.72);
    l[16] = p(0.68, 0.72);
    let hands;
    if (hold("raised-hand") || motion === "held") l[15] = p(0.3, 0.18);
    if (hold("raised-right")) l[16] = p(0.7, 0.18);
    if (hold("hand-on-chest")) l[15] = p(0.49, 0.51, -0.03);
    if (hold("arms-crossed")) {
      l[15] = p(0.56, 0.55);
      l[16] = p(0.44, 0.55);
    }
    if (hold("pointing") || hold("extended")) {
      l[13] = p(0.31, 0.5);
      l[15] = p(0.23, 0.5);
      if (hold("pointing")) {
        const h = [];
        h[0] = l[15];
        for (const [m, j, t] of [
          [5, 6, 8],
          [9, 10, 12],
          [13, 14, 16],
          [17, 18, 20],
        ]) {
          h[m] = p(0.217, 0.5);
          h[j] = p(0.202, 0.5);
          h[t] = p(m === 5 ? 0.18 : 0.216, 0.5);
        }
        hands = [h];
      }
    }
    if (motion === "overlap" && i >= 4) {
      l[15] = p(0.3, 0.18);
      l[16] = p(0.51, 0.51);
    }
    if (oneHand) {
      delete l[14];
      delete l[16];
    }
    if (bad && i % 2 === 0) l[12].visibility = 0.18;
    for (const q of l.filter(Boolean)) {
      q.x = 0.5 + (q.x - 0.5) / aspect;
      q.z /= aspect;
    }
    for (const h of hands ?? [])
      for (const q of h.filter((q) => q && q !== l[15]))
        q.x = 0.5 + (q.x - 0.5) / aspect;
    return { t: i * step, landmarks: l, handLandmarks: hands };
  });
}

test("recognizes isolated synthetic evidence for each supported action", () => {
  for (const motion of Object.keys(BODY_MOTIONS)) {
    const out = classify(clip(motion));
    assert.equal(out.motion, motion, JSON.stringify({ motion, out }));
  }
});
test("declines neutral, static held poses, ambiguous or low visibility and angled proxies", () => {
  for (const id of ["neutral", "held", "extended", "overlap"])
    assert.equal(classify(clip(id)).state, "abstain", id);
  for (const options of [
    { bad: true },
    { side: true },
    { step: 30 },
    { step: 480 },
  ])
    assert.equal(
      classify(clip("raised-hand", options)).state,
      "abstain",
      JSON.stringify(options),
    );
});
test("supports seated upper-body captures, one arm, two aspect ratios and speeds", () => {
  for (const [aspect, step] of [
    [1.6, 100],
    [0.67, 130],
  ]) {
    const capture = clip("raised-hand", { aspect, step, oneHand: true });
    for (const frame of capture) {
      delete frame.landmarks[23];
      delete frame.landmarks[24];
    }
    assert.equal(
      classify(capture, { cameraAspect: aspect }).motion,
      "raised-hand",
    );
  }
  assert.equal(classify(clip("raised-right")).motion, "raised-hand");
  assert.equal(
    classify(clip("raised-hand"), { disabled: ["raised-hand"] }).reason,
    "motion-disabled",
  );
});
test("training and mappings are opt-in and only explicit captures return suggestions", () => {
  const session = createBodyMovementSession();
  const feed = (motion, options) => {
    assert.equal(session.start(), true);
    for (const frame of clip(motion)) session.add(frame);
    return session.finish(options);
  };
  assert.equal(session.start(), false);
  session.setEnabled(true);
  assert.equal(session.finish().reason, "capture-not-started");
  assert.equal(feed("nod").reason, "unmapped-movement");
  assert.equal(session.setMapping("__proto__", "don't accept"), false);
  assert.equal(session.setMapping("nod", " मेरी पसंद "), true);
  for (let i = 1; i <= 3; i++)
    assert.deepEqual(feed("nod", { trainMotion: "nod" }), {
      state: "trained",
      motion: "nod",
      examples: i,
    });
  assert.equal(feed("nod").text, "मेरी पसंद");
  session.setMotionEnabled("nod", false);
  assert.equal(feed("nod").reason, "motion-disabled");
  assert.equal(session.metrics().suggested, 1);
  assert.equal(session.metrics().trained, 3);
  assert.equal(session.metrics().abstained, 2);
  session.start();
  session.setEnabled(false);
  assert.equal(session.finish().reason, "capture-not-started");
  session.clear();
  assert.equal(session.metrics().completed, 0);
});
