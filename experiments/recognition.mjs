#!/usr/bin/env node
// Standalone, procedural comparison: no camera, files from speakers, network, or dependencies.
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

export const LABEL_UNKNOWN = -1;
const pi = Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a * (1 - t) + b * t;
const len = 8;
const mods = {
  lips: [0, 1, 2, 3],
  hands: [4, 5, 6, 7],
  both: [0, 1, 2, 3, 4, 5, 6, 7],
};
const defaults = {
  terms: 10,
  takes: 5,
  mode: "both",
  model: "dtw",
  condition: "clean",
};

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function key(seed, ...coords) {
  return coords.reduce(
    (h, x) => Math.imul(h ^ (x + 0x9e3779b9), 16777619) >>> 0,
    seed >>> 0,
  );
}

function wave(label, d, phase) {
  const g = label % 5;
  const h = Math.floor(label / 5) % 4;
  const k = d % 4;
  const local = d < 4 ? g : h;
  const other = d < 4 ? h : g;
  // Together modalities resolve most collisions; shared trajectories introduce ambiguity.
  return (
    0.42 +
    0.11 * Math.sin(pi * phase * (1 + (local % 3)) + k * 0.58 + local * 0.71) +
    0.048 * Math.cos(2 * pi * phase + k * 0.38 + local * 0.74 + other * 0.14) +
    0.047 * Math.sin(pi * phase * (1 + (other % 2)) + k * 0.8 + other * 0.77)
  );
}

export const conditionNames = {
  clean: "Clean baseline",
  early: "Early start (leading rest)",
  late: "Late start (missing onset)",
  lowLight: "Poor light proxy (noisy / missing landmarks)",
  side: "Side-angle proxy (mouth compression)",
  distance: "Distance proxy (noisy smaller geometry)",
  glasses: "Eyewear proxy (face-track dropout)",
  wearable: "Glasses camera proxy (cadence + head motion)",
  combo: "Combined camera-quality proxies",
  friday: "Monday → Friday proxy (session drift)",
};

export function clip(
  label,
  seed,
  condition = "clean",
  negativeKind = 0,
  unknownTerms = 20,
) {
  const rng = random(seed);
  const n = 18 + Math.floor(rng() * 13);
  const takeShift = Array.from({ length: len }, () => (rng() - 0.5) * 0.03);
  const offset = (rng() - 0.5) * 0.085;
  const speed = 0.88 + rng() * 0.23;
  const unknownNear = Math.floor(rng() * unknownTerms);
  const shift = [0.025, -0.064, 0.059, -0.045, -0.052, 0.051, -0.039, 0.049];
  const out = [];
  for (let i = 0; i < n; i++) {
    const raw = i / (n - 1);
    let t = clamp(offset + raw * speed, 0, 1);
    if (condition === "early") t = clamp((raw - 0.27) * 1.37, 0, 1);
    if (condition === "late") t = clamp(0.3 + raw * 0.74, 0, 1);
    const low = condition === "lowLight" || condition === "combo";
    const side = condition === "side" || condition === "combo";
    const far = condition === "distance" || condition === "combo";
    const occluded = condition === "glasses" || condition === "combo";
    // Loss is only a mathematical proxy for a detector failure on a real camera.
    const faceLost =
      (low && rng() < 0.17) || (occluded && raw > 0.28 && raw < 0.54);
    const handLost = (far && rng() < 0.14) || (low && rng() < 0.1);
    if ((faceLost || handLost) && rng() < 0.06) continue;
    if (condition === "wearable" && (i % 3 === 0 || rng() < 0.09)) continue;
    out.push(
      Array.from({ length: len }, (_, d) => {
        let x;
        if (label >= 0) x = wave(label, d, t);
        else if (negativeKind === 0)
          x = 0.42 + 0.012 * Math.sin(3 * pi * t + d); // quiet baseline/fidget
        else if (negativeKind === 1)
          x = 0.42 + 0.14 * Math.sin((3 + (d % 4)) * pi * t + d * 1.06); // OOV motion
        else
          x =
            wave(unknownNear, d, t) +
            (d < 4 ? 0.074 : -0.055) * Math.sin(2 * pi * t + d * 0.42); // confuser
        x +=
          takeShift[d] +
          (rng() - 0.5) * (0.021 + (low ? 0.125 : 0) + (far ? 0.062 : 0));
        if (side && d < 4) x = 0.42 + (x - 0.42) * (0.38 + d * 0.13);
        if (far) x = 0.42 + (x - 0.42) * 0.7;
        if ((faceLost && d < 4) || (handLost && d >= 4)) x = 0.42;
        if (condition === "wearable")
          x += 0.03 * Math.sin(3.5 * pi * raw + d * 0.61);
        if (condition === "friday")
          x = (x - 0.42) * (1.1 - (d % 3) * 0.11) + 0.42 + shift[d];
        return x;
      }),
    );
  }
  return out;
}

function project(frames, mode) {
  return frames.map((row) => mods[mode].map((i) => row[i]));
}

export function resample(seq, n = 16) {
  if (!seq.length || n < 2)
    throw Error("Sequence and two output steps required.");
  return Array.from({ length: n }, (_, i) => {
    const t = (i * (seq.length - 1)) / (n - 1),
      lo = Math.floor(t),
      hi = Math.ceil(t);
    return seq[lo].map((x, j) => mix(x, seq[hi][j], t - lo));
  });
}

function sq(a, b) {
  let s = 0;
  for (let d = 0; d < a.length; d++) s += (a[d] - b[d]) ** 2;
  return s / a.length;
}

function rms(a, b) {
  return Math.sqrt(
    a.reduce((sum, row, i) => sum + sq(row, b[i]), 0) / a.length,
  );
}

export function dtw(a, b, band = 0.26) {
  if (!a.length || !b.length || a[0].length !== b[0].length) return Infinity;
  const m = b.length;
  let prev = new Float64Array(m + 1).fill(Infinity),
    prevSteps = new Float64Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= a.length; i++) {
    const row = new Float64Array(m + 1).fill(Infinity),
      steps = new Float64Array(m + 1);
    const center =
      a.length === 1 ? 1 : 1 + ((i - 1) * (m - 1)) / (a.length - 1);
    const radius = Math.max(2, Math.ceil(m * band));
    for (
      let j = Math.max(1, Math.floor(center - radius));
      j <= Math.min(m, Math.ceil(center + radius));
      j++
    ) {
      const best = Math.min(prev[j - 1], prev[j], row[j - 1]);
      if (!Number.isFinite(best)) continue;
      row[j] = best + sq(a[i - 1], b[j - 1]);
      steps[j] =
        1 +
        (best === prev[j - 1]
          ? prevSteps[j - 1]
          : best === prev[j]
            ? prevSteps[j]
            : steps[j - 1]);
    }
    prev = row;
    prevSteps = steps;
  }
  return Math.sqrt(prev[m] / Math.max(1, prevSteps[m]));
}

function embedding(frames) {
  return resample(frames, 6)
    .flat()
    .map((x) => (x - 0.42) * 6);
}

export function neural(training, terms, seed) {
  // One 24-unit tanh hidden layer and a softmax classifier, trained from scratch.
  const rng = random(seed),
    hidden = 24;
  const data = training.map(({ label, frames }) => ({
    label,
    vec: embedding(frames),
  }));
  const sampleSize = data[0].vec.length;
  const init = (n) => Array.from({ length: n }, () => (rng() - 0.5) * 0.38);
  const w = Array.from({ length: hidden }, () => init(sampleSize)),
    b = Array(hidden).fill(0);
  const u = Array.from({ length: terms }, () => init(hidden)),
    c = Array(terms).fill(0);
  const forward = (x) => {
    const activity = w.map((row, r) =>
      Math.tanh(row.reduce((s, v, i) => s + v * x[i], b[r])),
    );
    const logits = u.map((row, r) =>
      row.reduce((s, v, i) => s + v * activity[i], c[r]),
    );
    const top = Math.max(...logits);
    const exp = logits.map((v) => Math.exp(v - top)),
      z = exp.reduce((s, v) => s + v, 0);
    return [activity, exp.map((v) => v / z)];
  };
  for (let epoch = 0; epoch < 27; epoch++) {
    const order = data.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const lr = 0.068 * (1 - epoch / 45);
    for (const number of order) {
      const { label, vec } = data[number],
        [activity, prob] = forward(vec);
      const error = prob.map((p, i) => p - (label === i ? 1 : 0));
      const hiddenError = activity.map(
        (a, j) =>
          (1 - a * a) * u.reduce((s, row, i) => s + error[i] * row[j], 0),
      );
      for (let i = 0; i < terms; i++) {
        c[i] -= lr * error[i];
        for (let j = 0; j < hidden; j++) u[i][j] -= lr * error[i] * activity[j];
      }
      for (let j = 0; j < hidden; j++) {
        b[j] -= lr * hiddenError[j];
        for (let i = 0; i < sampleSize; i++)
          w[j][i] -= lr * hiddenError[j] * vec[i];
      }
    }
  }
  // An unknown may still look like a known class. The calibration evaluates that directly.
  return (seq) =>
    forward(embedding(seq))[1]
      .map((p, label) => ({ label, d: 1 - p }))
      .sort((a, b) => a.d - b.d);
}

function template(training, model, terms) {
  const samples = Array.from({ length: terms }, () => []);
  for (const { label, frames } of training)
    samples[label].push(model === "fixed" ? resample(frames) : frames);
  return (frames) => {
    const seq = model === "fixed" ? resample(frames) : frames;
    const distance = model === "fixed" ? rms : dtw;
    return samples
      .map((rows, label) => ({
        label,
        d: Math.min(...rows.map((ref) => distance(seq, ref))),
      }))
      .sort((a, b) => a.d - b.d);
  };
}

function decision(ranked, distance, margin) {
  if (ranked[0].d > distance || ranked[1].d - ranked[0].d < margin) return -1;
  return ranked[0].label;
}

function calibration(preds, neuralMode) {
  const limits = neuralMode
    ? [0.26, 0.35, 0.44, 0.52, 0.61, 0.72, 0.82, 0.91, 0.99]
    : [0.034, 0.048, 0.06, 0.075, 0.095, 0.12, 0.145, 0.18];
  const margins = neuralMode
    ? [0, 0.03, 0.07, 0.12, 0.19, 0.25]
    : [0, 0.005, 0.009, 0.015, 0.023, 0.035];
  let chosen;
  for (const limit of limits) {
    for (const margin of margins) {
      let hit = 0,
        wrong = 0,
        accept = 0,
        known = 0,
        unknown = 0;
      for (const { truth, scores } of preds) {
        const label = decision(scores, limit, margin);
        if (truth === -1) {
          unknown++;
          if (label !== -1) accept++;
        } else {
          known++;
          if (label === truth) hit++;
          else if (label !== -1) wrong++;
        }
      }
      const utility = (hit - 1.5 * wrong) / known - (1.2 * accept) / unknown;
      const row = { limit, margin, utility };
      if (
        !chosen ||
        row.utility > chosen.utility + 1e-10 ||
        (Math.abs(row.utility - chosen.utility) < 1e-10 && limit < chosen.limit)
      )
        chosen = row;
    }
  }
  return { limit: chosen.limit, margin: chosen.margin };
}

function testSet(options, seed, split, condition, repeats) {
  const { terms, mode } = options;
  const known = Array.from({ length: terms }, (_, label) =>
    Array.from({ length: repeats }, (_, take) => ({
      truth: label,
      frames: project(
        clip(label, key(seed, split, label, take), condition),
        mode,
      ),
    })),
  ).flat();
  const unknown = Array.from({ length: 30 }, (_, take) => ({
    truth: -1,
    kind: take % 3,
    frames: project(
      clip(-1, key(seed, split, terms + 20, take), condition, take % 3, terms),
      mode,
    ),
  }));
  return [...known, ...unknown];
}

function quantile(times, p) {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
}

export function runCase(overrides = {}, seed = 1729) {
  const opts = { ...defaults, ...overrides };
  const training = Array.from({ length: opts.terms }, (_, label) =>
    Array.from({ length: opts.takes }, (_, take) => ({
      label,
      frames: project(clip(label, key(seed, 1, label, take)), opts.mode),
    })),
  ).flat();
  const trainingStart = performance.now();
  const infer =
    opts.model === "neural"
      ? neural(training, opts.terms, key(seed, 6, opts.terms))
      : template(training, opts.model, opts.terms);
  const fitMs = performance.now() - trainingStart;
  // Historical comparator uses the previously shipped v0.2 decision constants.
  const tuning =
    opts.model === "fixed"
      ? { limit: 0.18, margin: 0.015 }
      : calibration(
          testSet(opts, seed, 2, "clean", 2).map(({ truth, frames }) => ({
            truth,
            scores: infer(frames),
          })),
          opts.model === "neural",
        );
  const counts = {
    correct: 0,
    rejected: 0,
    wrong: 0,
    unknownAccepted: 0,
    unknownRejected: 0,
  };
  const negatives = [0, 0, 0];
  const timings = [];
  for (const sample of testSet(opts, seed, 3, opts.condition, 4)) {
    const t = performance.now(),
      answer = decision(infer(sample.frames), tuning.limit, tuning.margin);
    timings.push(performance.now() - t);
    if (sample.truth === -1) {
      if (answer === -1) counts.unknownRejected++;
      else {
        counts.unknownAccepted++;
        negatives[sample.kind]++;
      }
    } else if (answer === sample.truth) counts.correct++;
    else if (answer === -1) counts.rejected++;
    else counts.wrong++;
  }
  return {
    ...opts,
    ...counts,
    negatives,
    fitMs,
    p50: quantile(timings, 0.5),
    p95: quantile(timings, 0.95),
    ...tuning,
  };
}

// Synthetic labels only: each language maps to the same five generated motion classes.
const localePhrases = {
  en: ["Hello", "Thank you", "Please wait", "Yes", "No"],
  hi: ["नमस्ते", "धन्यवाद", "कृपया रुकें", "हाँ", "नहीं"],
  ar: ["مرحبًا", "شكرًا", "انتظر من فضلك", "نعم", "لا"],
};
export function languageCohorts(seed) {
  return Object.entries(localePhrases).flatMap(([locale, phrases]) =>
    ["clean", "side"].map((condition) => ({
      ...runCase({ terms: phrases.length, mode: "lips", condition }, seed),
      locale,
      phrases,
    })),
  );
}

function makeResults(seed) {
  const cache = new Map();
  function row(options) {
    const k = JSON.stringify({ ...defaults, ...options });
    if (!cache.has(k)) cache.set(k, runCase(options, seed));
    return cache.get(k);
  }
  return {
    seed,
    languages: languageCohorts(seed),
    modality: ["lips", "hands", "both"].map((mode) => row({ mode })),
    algorithm: ["fixed", "dtw", "neural"].map((model) => row({ model })),
    takes: [2, 3, 5, 10].map((takes) => row({ takes })),
    vocabulary: [5, 10, 20].map((terms) => row({ terms })),
    conditions: Object.keys(conditionNames).map((condition) =>
      row({ condition }),
    ),
    stressModels: ["late", "lowLight", "wearable", "friday"].flatMap(
      (condition) =>
        ["fixed", "dtw", "neural"].map((model) => row({ model, condition })),
    ),
    stressVocab: [5, 10, 20].map((terms) => row({ terms, condition: "side" })),
  };
}

function table(rows, label) {
  return (
    "| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |\n" +
    "| --- | ---: | ---: | ---: | ---: | ---: |\n" +
    rows
      .map(
        (r) =>
          `| ${label(r)} | ${r.correct} | ${r.rejected} | ${r.wrong} | ${r.unknownAccepted} / ${r.unknownRejected + r.unknownAccepted} | ${r.p50.toFixed(2)} / ${r.p95.toFixed(2)} |`,
      )
      .join("\n")
  );
}

export function markdown(r) {
  const model = {
    fixed: "Fixed 16-step RMS (v0.2 reference)",
    dtw: "Bounded DTW proxy",
    neural: "Seeded 24-unit MLP",
  };
  const languageNames = { en: "English", hi: "Hindi", ar: "Arabic" };
  const labels = { lips: "Lips only", hands: "Hand only", both: "Lips + hand" };
  return `# Voiceback recognition experiments

**Synthetic benchmark only.** No real user, iPhone, camera, or glasses were measured. Shapes are generated from equations and have never represented anyone's face or hands. This is an offline comparator, not a claim about production accuracy or a real MLP feature.

## Reproduce

\`\`\`sh
node experiments/recognition.mjs --markdown
node experiments/recognition.mjs --json
node --test experiments/recognition.test.mjs
\`\`\`

Seed: ${r.seed}. The default sweep is 10 phrases, 5 training examples, both modalities, and bounded DTW. Each setting uses independent seed splits for training, calibration and held-out evaluation, with four held-out clips per phrase and 30 unknown clips. Calibration uses clean data only and rewards correct matches while penalizing wrong and unknown matches. The fixed baseline uses v0.2's 0.18 distance and 0.015 separation; its implementation here is a standalone reproduction of the former interpolated-RMS comparator. DTW and the MLP get separate calibrated thresholds; their advantage combines matcher and threshold policy. The MLP uses 24 tanh units and 27 epochs on six coarse time samples. DTW operates on raw variable-length trajectories within a relative band and is not a byte-for-byte copy of any production classifier. The generator puts complementary, partly redundant signals in both channels, so modality results are partly a property of that choice.

Correct + rejected + wrong = known test clips. Wrong means a different known phrase survived the abstention gate, **not** that it was shown to a listener. Unknown acceptance means any suggestion escaped the abstention gate; real app confirmation is a separate safeguard. p50/p95 are **model compute only** per clip, including the accept/reject decision. They exclude frame capture, browser scheduling, participant action, transport and lens rendering. Wall-clock results vary by machine.

## Modality

${table(r.modality, (x) => labels[x.mode])}

## Language-labeled lip-only cohorts

Each cohort uses the **same** five procedural lip-motion classes and identical random seeds, with English, Hindi or Arabic text attached as display metadata. The matcher sees generated numeric trajectories and class IDs, not words or scripts. Counts should therefore match across languages; runtime variation is timing noise. This is not a phoneme, real lip-reading, translation, speech recognition, rendering, or per-language accuracy test.

${table(r.languages, (x) => languageNames[x.locale] + " · " + conditionNames[x.condition])}

| Locale | Example display labels |
| --- | --- |
${r.languages
  .filter((x) => x.condition === "clean")
  .map((x) => `| ${languageNames[x.locale]} | ${x.phrases.join(", ")} |`)
  .join("\n")}

## Matcher

${table(r.algorithm, (x) => model[x.model])}

| Matcher | Fit time (ms) | Distance limit | Separation minimum |
| --- | ---: | ---: | ---: |
${r.algorithm.map((x) => `| ${model[x.model]} | ${x.fitMs.toFixed(2)} | ${x.limit} | ${x.margin} |`).join("\n")}

## Training examples per phrase

${table(r.takes, (x) => String(x.takes))}

## Vocabulary size

${table(r.vocabulary, (x) => x.terms + " phrases")}

## Timing, capture quality and repeat sessions

${table(r.conditions, (x) => conditionNames[x.condition])}

## Matcher comparison under stress

${table(r.stressModels, (x) => conditionNames[x.condition] + " · " + model[x.model])}

## Vocabulary under side angle

${table(r.stressVocab, (x) => x.terms + " phrases")}

Early and late conditions add leading inactivity or lose the onset. Poor light, side angle, and distance are simulated feature dropout, mouth compression, shrinking motion and noise. Eyewear is intermittent face-track loss; the glasses-camera proxy drops frames and adds correlated motion. Neither reproduces optics, firmware, exposure, or physical behavior of any actual device. Friday adds per-feature drift and gain changes to a model trained only on clean Monday-style data, not elapsed human time. These proxies are hypotheses to test, not evidence about behavior in these situations.

## Unknown-motion stress test

Each row has ten idle/fidget, ten unfamiliar motion, and ten near-phrase confusers.

| Matcher | Idle wrongly accepted / 10 | Unfamiliar wrongly accepted / 10 | Confuser wrongly accepted / 10 |
| --- | ---: | ---: | ---: |
${r.algorithm.map((x) => `| ${model[x.model]} | ${x.negatives.join(" | ")} |`).join("\n")}

## Takeaways for this seed

- Clean DTW: ${r.vocabulary.map((x) => x.correct + "/" + (x.correct + x.rejected + x.wrong) + " at " + x.terms).join(", ")}. The toy benchmark did ${r.vocabulary.every((x) => x.rejected + x.wrong === 0) ? "not find a clean accuracy cliff" : "show some recognition loss"} within 5–20 classes; it cannot place a real vocabulary limit.
- Side-angle DTW: ${r.stressVocab.map((x) => x.correct + "/" + (x.correct + x.rejected + x.wrong) + " at " + x.terms).join(", ")}. These are paired comparisons on deterministic generated clips, not externally valid accuracy estimates.
- Clean unknown accepts: ${r.algorithm.map((x) => model[x.model] + " " + x.unknownAccepted + "/30").join("; ")}. Study candidate ranking and rejection together; lowering rejection on shifted clips could raise false acceptance.

## What to measure next

First try each algorithm with consenting speakers. Recruit native or fluent EN/HI/AR speakers, use vocabulary chosen with each speaker, include dialect and visually confusable contrasts, and report outcomes separately by language; avoid storing video by default. Randomize phrase prompts, keep training and held-out repeats disjoint, and test a fixed Monday-trained model on Friday before collecting more training takes. Log counts by person, modality, vocabulary, and setup only with agreement; record both known and unknown outcomes. Include the real iPhone and glasses with upright/side views, low light, closer/farther distance, eyewear if applicable, and planned onset offsets. Add capture start to decision, decision to confirmation, and confirmation to visible lens timestamps, and report p50/p95 per device and count failed or abandoned trials separately. Do not use this benchmark to pick a real-user accuracy threshold without actual data.
`;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  const seedOption = args.find((x) => x.startsWith("--seed="));
  const seed = seedOption === undefined ? 1729 : Number(seedOption.slice(7));
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw Error("Seed must be a uint32.");
  const result = makeResults(seed);
  if (args.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else process.stdout.write(markdown(result));
}
