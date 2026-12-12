// Procedural trajectories verify timing/ranking plumbing across capture speeds.
import { Dictionary, FEATURE_COUNT } from "../web/core.js";
const dict = new Dictionary();
function trajectory(label, take) {
  const n = 16 + take;
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: FEATURE_COUNT }, (_, k) => {
      const phase = i / (n - 1);
      return (
        0.3 +
        0.18 *
          Math.sin(
            (1 + (label % 3)) * Math.PI * phase + (k * (label + 1)) / 10,
          ) +
        0.001 * take
      );
    }),
  );
}
for (let label = 0; label < 10; label++)
  for (const take of [1, 2, 3])
    dict.train(String(label), trajectory(label, take));
let hits = 0,
  accepted = 0;
const times = [];
for (let label = 0; label < 10; label++)
  for (const take of [5, 7, 9]) {
    const seq = trajectory(label, take),
      start = performance.now(),
      result = dict.infer(seq);
    times.push(performance.now() - start);
    if (!result.abstain) {
      accepted++;
      if (result.ranked.some((x) => x.label === String(label))) hits++;
    }
  }
times.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      provenance: "procedural trajectories only",
      trials: times.length,
      top2IncludingAbstentions: hits,
      accepted,
      classifierP50ms: times[14],
      classifierP95ms: times[28],
    },
    null,
    2,
  ),
);
