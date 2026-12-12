// Explicit-capture movement evidence, never a caption publisher or inference about people.
export const BODY_MOTIONS = Object.freeze({
  nod: "Head nod",
  shake: "Head shake",
  shrug: "Shoulder shrug",
  "lean-forward": "Lean forward",
  "lean-back": "Lean back",
  "raised-hand": "Raised hand",
  "hand-on-chest": "Hand on chest",
  "arms-crossed": "Arms crossed",
  pointing: "Pointing",
});
const own = (id) => Object.hasOwn(BODY_MOTIONS, id);
const abstain = (reason) => ({ state: "abstain", reason });
const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2);
const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const med = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const band = (rows, k) => med(rows.map((x) => x[k]));
const norm = (p, aspect) => {
  if (
    !p ||
    ![p.x, p.y, p.z, p.visibility].every(Number.isFinite) ||
    p.visibility < 0.65 ||
    (Number.isFinite(p.presence) && p.presence < 0.65) ||
    p.x <= 0.015 ||
    p.x >= 0.985 ||
    p.y <= 0.015 ||
    p.y >= 0.985
  )
    return null;
  return [p.x * aspect, p.y, p.z * aspect];
};

function evidence(sample, aspect) {
  const p = (i) => norm(sample.landmarks?.[i], aspect);
  const [nose, le, re, ls, rs] = [0, 7, 8, 11, 12].map(p);
  if (![nose, le, re, ls, rs].every(Boolean)) return null;
  const sc = mid(ls, rs),
    head = mid(le, re),
    w = d(ls, rs);
  if (
    w < 0.105 ||
    w > 0.72 ||
    Math.abs(ls[2] - rs[2]) > 0.52 * w ||
    Math.abs(ls[1] - rs[1]) > 0.38 * w ||
    d(le, re) < 0.17 * w
  )
    return null;
  const wrists = [p(15), p(16)],
    elbows = [p(13), p(14)],
    hips = [p(23), p(24)];
  const hand = (i) => wrists[i] && elbows[i],
    visible = wrists.map((_, i) => !!hand(i));
  const hip = hips.every(Boolean) ? mid(...hips) : null;
  const chest = [sc[0], sc[1] + 0.24 * w, sc[2]];
  const raise = wrists.some(
    (q, i) =>
      visible[i] && q[1] < head[1] - 0.08 * w && elbows[i][1] > q[1] + 0.23 * w,
  );
  const chestPose = wrists.some(
    (q, i) =>
      visible[i] &&
      d(q, chest) < 0.25 * w &&
      Math.abs(q[2] - chest[2]) < 0.53 * w,
  );
  const sign = Math.sign(ls[0] - rs[0]);
  const crossed =
    visible.every(Boolean) &&
    (wrists[0][0] - sc[0]) * sign < -0.06 * w &&
    (wrists[1][0] - sc[0]) * sign > 0.06 * w &&
    wrists.every((q) => q[1] > sc[1] && q[1] < sc[1] + 0.78 * w);
  // Pose fingers alone cannot distinguish a true point from an extended arm.
  // Require optional Hand Landmarker evidence with index extended, others folded.
  const point =
    Array.isArray(sample.handLandmarks) &&
    sample.handLandmarks.some((h) => {
      const at = (i) =>
        h?.[i] && Number.isFinite(h[i].x) && Number.isFinite(h[i].y)
          ? [h[i].x * aspect, h[i].y]
          : null;
      const wrist = at(0);
      if (!wrist) return false;
      const i = wrists.findIndex(
        (q, k) =>
          visible[k] &&
          d(q, wrist) < 0.14 * w &&
          d(q, sc) > 0.67 * w &&
          Math.abs(q[0] - sc[0]) > 0.51 * w &&
          d(elbows[k], q) > 0.27 * w,
      );
      if (i < 0) return false;
      return [
        [5, 6, 8],
        [9, 10, 12],
        [13, 14, 16],
        [17, 18, 20],
      ].every(([m, j, t], jx) => {
        const [base, joint, tip] = [at(m), at(j), at(t)];
        if (!base || !joint || !tip || d(base, joint) < 0.013 * w) return false;
        const ratio = d(base, tip) / (d(base, joint) + d(joint, tip));
        return jx === 0
          ? ratio > 0.92 && d(wrist, tip) > d(wrist, joint)
          : ratio < 0.79;
      });
    });
  return {
    x: (nose[0] - head[0]) / w,
    y: (nose[1] - head[1]) / w,
    neck: (sc[1] - head[1]) / w,
    scale: w,
    lean: hip ? (hip[2] - sc[2]) / w : null,
    torso: hip ? (hip[1] - sc[1]) / w : null,
    raise: visible.some(Boolean) ? raise : null,
    chest: visible.some(Boolean) ? chestPose : null,
    crossed: visible.every(Boolean) ? crossed : null,
    point: visible.some(Boolean) ? point : null,
  };
}

export function classifyBodyMovement(
  samples,
  { disabled = [], cameraAspect = 1 } = {},
) {
  if (
    !Array.isArray(samples) ||
    samples.length < 8 ||
    samples.length > 150 ||
    !Number.isFinite(cameraAspect) ||
    cameraAspect < 0.3 ||
    cameraAspect > 4
  )
    return abstain("insufficient-capture");
  const start = samples[0]?.t,
    end = samples.at(-1)?.t;
  if (
    ![start, end].every(Number.isFinite) ||
    end - start < 650 ||
    end - start > 4500 ||
    samples.some(
      (s, i) =>
        !Number.isFinite(s?.t) ||
        (i > 0 && (s.t <= samples[i - 1].t || s.t - samples[i - 1].t > 400)),
    )
  )
    return abstain("unstable-timing");
  const frames = samples.map((s) => evidence(s, cameraAspect));
  const rows = frames.filter(Boolean);
  if (
    rows.length / frames.length < 0.85 ||
    !frames[0] ||
    !frames[1] ||
    !frames[2]
  )
    return abstain("poor-visibility-or-angle");
  const history = frames.slice(0, 3);
  const body = rows.slice(3);
  const baselineScale = band(history, "scale");
  const headStable =
    Math.max(...history.map((f) => f.y)) -
      Math.min(...history.map((f) => f.y)) <
      0.08 &&
    Math.max(...history.map((f) => f.x)) -
      Math.min(...history.map((f) => f.x)) <
      0.1;
  if (!headStable || Math.abs(band(history, "x")) > 0.22)
    return abstain("neutral-start-required");
  const candidates = [];
  const push = (id, signal) => candidates.push({ id, signal });
  for (const [field, id, threshold] of [
    ["y", "nod", 0.16],
    ["x", "shake", 0.21],
    ["neck", "shrug", 0.16],
  ]) {
    const base = band(history, field),
      diffs = body.map((r) => r[field] - base);
    const lo = Math.min(...diffs),
      hi = Math.max(...diffs);
    const shifts = diffs.filter((v) =>
      id === "shrug" ? v < -threshold : Math.abs(v) > threshold,
    );
    const returned = Math.abs(diffs.at(-1)) < 0.095;
    const other = id === "nod" ? "x" : "y",
      cross = band(history, other);
    const clean = body.every((r) => Math.abs(r[other] - cross) < 0.14);
    if (
      shifts.length >= 2 &&
      returned &&
      clean &&
      (id !== "shake" || (lo < -0.14 && hi > 0.14))
    )
      push(id, Math.max(Math.abs(lo), Math.abs(hi)));
  }
  const stableScale = body.every(
    (r) => Math.abs(r.scale / baselineScale - 1) < 0.24,
  );
  if (!stableScale) return abstain("camera-or-scale-change");
  if ([...history, ...body].every((p) => p.lean !== null && p.torso >= 0.38)) {
    const base = band(history, "lean"),
      depth = body.map((r) => r.lean - base);
    const minimum = Math.min(...depth.slice(-3)),
      maximum = Math.max(...depth.slice(-3));
    if (Math.abs(base) < 0.24 && minimum > 0.25) push("lean-forward", minimum);
    if (Math.abs(base) < 0.24 && maximum < -0.25) push("lean-back", -maximum);
  }
  for (const [field, id] of [
    ["raise", "raised-hand"],
    ["chest", "hand-on-chest"],
    ["crossed", "arms-crossed"],
    ["point", "pointing"],
  ]) {
    if (!history.every((f) => f[field] === false)) continue;
    let longest = 0,
      startIndex = -1;
    for (let i = 3; i < frames.length; i++) {
      if (!frames[i]?.[field]) {
        startIndex = -1;
        continue;
      }
      if (startIndex < 0) startIndex = i;
      longest = Math.max(longest, samples[i].t - samples[startIndex].t);
    }
    if (longest >= 220) push(id, longest / 1000);
  }
  if (candidates.length > 1) return abstain("ambiguous-movement");
  if (!candidates.length) return abstain("no-clear-movement");
  const [{ id: motion, signal }] = candidates;
  if (disabled.includes(motion)) return abstain("motion-disabled");
  return { state: "suggestion", motion, signal };
}

export function createBodyMovementSession() {
  let enabled = false,
    buffer = null;
  const disabled = new Set(),
    mappings = new Map(),
    training = new Map();
  const tally = {
    completed: 0,
    suggested: 0,
    abstained: 0,
    trained: 0,
    computeMs: 0,
  };
  function setEnabled(value) {
    enabled = value === true;
    if (!enabled) buffer = null;
  }
  function start() {
    if (!enabled || buffer) return false;
    buffer = [];
    return true;
  }
  function cancel() {
    buffer = null;
  }
  function add(sample) {
    if (!buffer || buffer.length >= 150 || !Number.isFinite(sample?.t))
      return false;
    buffer.push(sample);
    return true;
  }
  function finish({ trainMotion, ...options } = {}) {
    if (!enabled || !buffer) return abstain("capture-not-started");
    const samples = buffer;
    buffer = null;
    const startTime = performance.now();
    let out = classifyBodyMovement(samples, {
      ...options,
      disabled: [...disabled],
    });
    tally.computeMs += performance.now() - startTime;
    tally.completed++;
    if (trainMotion !== undefined) {
      if (out.state === "suggestion" && out.motion === trainMotion) {
        const examples = training.get(trainMotion) ?? [];
        if (examples.length < 10) examples.push(out.signal);
        training.set(trainMotion, examples);
        tally.trained++;
        return {
          state: "trained",
          motion: trainMotion,
          examples: examples.length,
        };
      }
      tally.abstained++;
      return abstain("training-movement-not-clear");
    }
    if (out.state === "suggestion") {
      const personal = training.get(out.motion) ?? [];
      const baseline = personal.length >= 3 ? med(personal) : null;
      if (
        baseline !== null &&
        (out.signal / baseline < 0.5 || out.signal / baseline > 1.95)
      )
        out = abstain("different-from-personal-examples");
      else {
        const text = mappings.get(out.motion);
        if (!text) out = abstain("unmapped-movement");
        else {
          tally.suggested++;
          return { ...out, text };
        }
      }
    }
    tally.abstained++;
    return out;
  }
  return {
    setEnabled,
    start,
    add,
    finish,
    cancel,
    setMotionEnabled(id, value) {
      if (own(id)) {
        if (value === true) disabled.delete(id);
        else disabled.add(id);
      }
    },
    setMapping(id, text) {
      if (!own(id) || typeof text !== "string" || text.length > 180)
        return false;
      if (text.trim()) mappings.set(id, text.trim());
      else mappings.delete(id);
      return true;
    },
    metrics() {
      return { ...tally };
    },
    clear() {
      buffer = null;
      enabled = false;
      mappings.clear();
      training.clear();
      disabled.clear();
      for (const key of Object.keys(tally)) tally[key] = 0;
    },
  };
}
