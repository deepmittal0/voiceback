# Voiceback recognition experiments

**Synthetic benchmark only.** No real user, iPhone, camera, or glasses were measured. Shapes are generated from equations and have never represented anyone's face or hands. This is an offline comparator, not a claim about production accuracy or a real MLP feature.

## Reproduce

```sh
node experiments/recognition.mjs --markdown
node experiments/recognition.mjs --json
node --test experiments/recognition.test.mjs
```

Seed: 1729. The default sweep is 10 phrases, 5 training examples, both modalities, and bounded DTW. Each setting uses independent seed splits for training, calibration and held-out evaluation, with four held-out clips per phrase and 30 unknown clips. Calibration uses clean data only and rewards correct matches while penalizing wrong and unknown matches. The fixed baseline uses v0.2's 0.18 distance and 0.015 separation; its implementation here is a standalone reproduction of the former interpolated-RMS comparator. DTW and the MLP get separate calibrated thresholds; their advantage combines matcher and threshold policy. The MLP uses 24 tanh units and 27 epochs on six coarse time samples. DTW operates on raw variable-length trajectories within a relative band and is not a byte-for-byte copy of any production classifier. The generator puts complementary, partly redundant signals in both channels, so modality results are partly a property of that choice.

Correct + rejected + wrong = known test clips. Wrong means a different known phrase survived the abstention gate, **not** that it was shown to a listener. Unknown acceptance means any suggestion escaped the abstention gate; real app confirmation is a separate safeguard. p50/p95 are **model compute only** per clip, including the accept/reject decision. They exclude frame capture, browser scheduling, participant action, transport and lens rendering. Wall-clock results vary by machine.

## Modality

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lips only | 40 | 0 | 0 | 3 / 30 | 2.30 / 3.66 |
| Hand only | 35 | 5 | 0 | 10 / 30 | 2.66 / 3.75 |
| Lips + hand | 40 | 0 | 0 | 0 / 30 | 2.64 / 3.93 |

## Language-labeled lip-only cohorts

Each cohort uses the **same** five procedural lip-motion classes and identical random seeds, with English, Hindi or Arabic text attached as display metadata. The matcher sees generated numeric trajectories and class IDs, not words or scripts. Counts should therefore match across languages; runtime variation is timing noise. This is not a phoneme, real lip-reading, translation, speech recognition, rendering, or per-language accuracy test.

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| English · Clean baseline | 20 | 0 | 0 | 0 / 30 | 0.95 / 1.96 |
| English · Side-angle proxy (mouth compression) | 4 | 16 | 0 | 4 / 30 | 0.77 / 2.16 |
| Hindi · Clean baseline | 20 | 0 | 0 | 0 / 30 | 1.06 / 1.57 |
| Hindi · Side-angle proxy (mouth compression) | 4 | 16 | 0 | 4 / 30 | 1.14 / 1.71 |
| Arabic · Clean baseline | 20 | 0 | 0 | 0 / 30 | 1.14 / 1.78 |
| Arabic · Side-angle proxy (mouth compression) | 4 | 16 | 0 | 4 / 30 | 0.99 / 1.86 |

| Locale | Example display labels |
| --- | --- |
| English | Hello, Thank you, Please wait, Yes, No |
| Hindi | नमस्ते, धन्यवाद, कृपया रुकें, हाँ, नहीं |
| Arabic | مرحبًا, شكرًا, انتظر من فضلك, نعم, لا |

## Matcher

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed 16-step RMS (v0.2 reference) | 40 | 0 | 0 | 10 / 30 | 0.04 / 0.19 |
| Bounded DTW proxy | 40 | 0 | 0 | 0 / 30 | 2.64 / 3.93 |
| Seeded 24-unit MLP | 40 | 0 | 0 | 9 / 30 | 0.01 / 0.04 |

| Matcher | Fit time (ms) | Distance limit | Separation minimum |
| --- | ---: | ---: | ---: |
| Fixed 16-step RMS (v0.2 reference) | 0.75 | 0.18 | 0.015 |
| Bounded DTW proxy | 0.01 | 0.034 | 0 |
| Seeded 24-unit MLP | 46.97 | 0.26 | 0 |

## Training examples per phrase

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 | 40 | 0 | 0 | 0 / 30 | 0.46 / 1.02 |
| 3 | 40 | 0 | 0 | 0 / 30 | 1.39 / 2.61 |
| 5 | 40 | 0 | 0 | 0 / 30 | 2.64 / 3.93 |
| 10 | 40 | 0 | 0 | 0 / 30 | 5.28 / 13.01 |

## Vocabulary size

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 phrases | 20 | 0 | 0 | 1 / 30 | 1.48 / 2.24 |
| 10 phrases | 40 | 0 | 0 | 0 / 30 | 2.64 / 3.93 |
| 20 phrases | 80 | 0 | 0 | 0 / 30 | 5.47 / 13.24 |

## Timing, capture quality and repeat sessions

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clean baseline | 40 | 0 | 0 | 0 / 30 | 2.64 / 3.93 |
| Early start (leading rest) | 40 | 0 | 0 | 0 / 30 | 2.63 / 5.78 |
| Late start (missing onset) | 12 | 28 | 0 | 0 / 30 | 2.61 / 4.46 |
| Poor light proxy (noisy / missing landmarks) | 0 | 40 | 0 | 0 / 30 | 2.74 / 3.98 |
| Side-angle proxy (mouth compression) | 35 | 5 | 0 | 1 / 30 | 2.72 / 4.12 |
| Distance proxy (noisy smaller geometry) | 19 | 21 | 0 | 0 / 30 | 2.64 / 3.90 |
| Eyewear proxy (face-track dropout) | 34 | 6 | 0 | 0 / 30 | 2.77 / 4.15 |
| Glasses camera proxy (cadence + head motion) | 37 | 3 | 0 | 0 / 30 | 1.83 / 2.63 |
| Combined camera-quality proxies | 0 | 40 | 0 | 0 / 30 | 2.82 / 3.98 |
| Monday → Friday proxy (session drift) | 0 | 40 | 0 | 0 / 30 | 2.82 / 4.22 |

## Matcher comparison under stress

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Late start (missing onset) · Fixed 16-step RMS (v0.2 reference) | 17 | 15 | 8 | 2 / 30 | 0.04 / 0.10 |
| Late start (missing onset) · Bounded DTW proxy | 12 | 28 | 0 | 0 / 30 | 2.61 / 4.46 |
| Late start (missing onset) · Seeded 24-unit MLP | 18 | 6 | 16 | 5 / 30 | 0.01 / 0.02 |
| Poor light proxy (noisy / missing landmarks) · Fixed 16-step RMS (v0.2 reference) | 37 | 3 | 0 | 6 / 30 | 0.02 / 0.02 |
| Poor light proxy (noisy / missing landmarks) · Bounded DTW proxy | 0 | 40 | 0 | 0 / 30 | 2.74 / 3.98 |
| Poor light proxy (noisy / missing landmarks) · Seeded 24-unit MLP | 38 | 2 | 0 | 7 / 30 | 0.01 / 0.03 |
| Glasses camera proxy (cadence + head motion) · Fixed 16-step RMS (v0.2 reference) | 38 | 2 | 0 | 9 / 30 | 0.02 / 0.02 |
| Glasses camera proxy (cadence + head motion) · Bounded DTW proxy | 37 | 3 | 0 | 0 / 30 | 1.83 / 2.63 |
| Glasses camera proxy (cadence + head motion) · Seeded 24-unit MLP | 40 | 0 | 0 | 8 / 30 | 0.01 / 0.03 |
| Monday → Friday proxy (session drift) · Fixed 16-step RMS (v0.2 reference) | 39 | 1 | 0 | 7 / 30 | 0.01 / 0.01 |
| Monday → Friday proxy (session drift) · Bounded DTW proxy | 0 | 40 | 0 | 0 / 30 | 2.82 / 4.22 |
| Monday → Friday proxy (session drift) · Seeded 24-unit MLP | 40 | 0 | 0 | 10 / 30 | 0.02 / 0.02 |

## Vocabulary under side angle

| Variant | Correct | Rejected | Wrong | Unknown accepted / tested | Compute p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 phrases | 19 | 1 | 0 | 4 / 30 | 0.84 / 1.21 |
| 10 phrases | 35 | 5 | 0 | 1 / 30 | 2.72 / 4.12 |
| 20 phrases | 60 | 19 | 1 | 1 / 30 | 4.83 / 8.52 |

Early and late conditions add leading inactivity or lose the onset. Poor light, side angle, and distance are simulated feature dropout, mouth compression, shrinking motion and noise. Eyewear is intermittent face-track loss; the glasses-camera proxy drops frames and adds correlated motion. Neither reproduces optics, firmware, exposure, or physical behavior of any actual device. Friday adds per-feature drift and gain changes to a model trained only on clean Monday-style data, not elapsed human time. These proxies are hypotheses to test, not evidence about behavior in these situations.

## Unknown-motion stress test

Each row has ten idle/fidget, ten unfamiliar motion, and ten near-phrase confusers.

| Matcher | Idle wrongly accepted / 10 | Unfamiliar wrongly accepted / 10 | Confuser wrongly accepted / 10 |
| --- | ---: | ---: | ---: |
| Fixed 16-step RMS (v0.2 reference) | 0 | 0 | 10 |
| Bounded DTW proxy | 0 | 0 | 0 |
| Seeded 24-unit MLP | 0 | 0 | 9 |

## Takeaways for this seed

- Clean DTW: 20/20 at 5, 40/40 at 10, 80/80 at 20. The toy benchmark did not find a clean accuracy cliff within 5–20 classes; it cannot place a real vocabulary limit.
- Side-angle DTW: 19/20 at 5, 35/40 at 10, 60/80 at 20. These are paired comparisons on deterministic generated clips, not externally valid accuracy estimates.
- Clean unknown accepts: Fixed 16-step RMS (v0.2 reference) 10/30; Bounded DTW proxy 0/30; Seeded 24-unit MLP 9/30. Study candidate ranking and rejection together; lowering rejection on shifted clips could raise false acceptance.

## What to measure next

First try each algorithm with consenting speakers. Recruit native or fluent EN/HI/AR speakers, use vocabulary chosen with each speaker, include dialect and visually confusable contrasts, and report outcomes separately by language; avoid storing video by default. Randomize phrase prompts, keep training and held-out repeats disjoint, and test a fixed Monday-trained model on Friday before collecting more training takes. Log counts by person, modality, vocabulary, and setup only with agreement; record both known and unknown outcomes. Include the real iPhone and glasses with upright/side views, low light, closer/farther distance, eyewear if applicable, and planned onset offsets. Add capture start to decision, decision to confirmation, and confirmation to visible lens timestamps, and report p50/p95 per device and count failed or abandoned trials separately. Do not use this benchmark to pick a real-user accuracy threshold without actual data.
