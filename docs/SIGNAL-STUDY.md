# Offline research: observable signals and prompted speech

**Truthfulness: not assessed.** This isolated research runner tests whether a small set of measurements distinguishes two assigned conditions in a controlled task. It does not classify people, inspect arbitrary video, produce individual scores, integrate into captions, or establish a way to tell if someone is lying. The app never calls it.

A study of a specific claimed link between looking direction and deception did not support that link ([Wiseman et al., 2012](https://doi.org/10.1371/journal.pone.0040259)). That is a reason to test hypotheses rather than assign credibility from gestures.

## Run locally

Python 3.9+; standard library only. No downloads, API keys, network, GPU or model assets.

```sh
python3 -B research/signal-study/study.py --demo null
python3 -B research/signal-study/study.py --demo planted
python3 -B -m unittest discover -s research/signal-study -v
```

Both demos are synthetic. The null demo assigns labels independently of the signals; the planted demo deliberately injects a contrast to verify that the pipeline can detect it. Neither is a model of humans or evidence about deception. The default null demo scores 55.9% balanced accuracy; its exploratory across-participant interval spans about 47.7% to 62.9%, including the 50% baseline.

## Controlled pilot, not a deployed product

1. Get appropriate ethics review before recruitment where applicable. Obtain explicit, revocable consent before measuring. Explain that eye and facial behavior differs across people and that the task has no individual feedback or real-world credibility use. Do not collect clips of unsuspecting people. Use scenarios with known facts and randomize matched speaking prompts by condition within each participant.
2. Assign opaque participant and trial codes, keep the linking key separate, and remove a participant’s rows whenever consent is withdrawn. Pending independent approval, keep the dataset local and do not commit participant data or identifiers. Do not collect audio, frames or transcripts for this runner. If separately approved capture is used to extract features, aggregate locally and discard raw material under the study's retention plan.
3. Before inspecting outcomes, document capture quality, minimum valid trial duration, operational definitions, trial exclusions, split seed, and endpoint. Balance blocks, device, lighting, prompt difficulty and task order where feasible. Avoid excluding a trial based on its condition or apparent movement. Measure and report exclusions in a separate aggregate log.
4. Use one untouched group of participants for the preregistered evaluation. Do not try multiple split seeds and report only the best. Aim substantially above the minimum: the command's 16-person intake is for plumbing tests, not a statistically powered design. Report group sizes, balanced accuracy, Brier score, log loss, a 0.5 baseline and exploratory participant-level uncertainty. Add a separate preregistered task/context baseline and replicate across independent participants, devices and prompt sets before drawing scientific conclusions.
5. Even a repeatable contrast here can reflect the instruction, prompt or setting rather than truthfulness. No deployment, individual subjects, employment, medical, legal or educational assessments.

## CSV input

```csv
participant_id,trial_id,consent,condition,blinks_per_min,gaze_shifts_per_min,head_motion_deg_s,pause_fraction
p001,t1,yes,known_truth,15,12,3,0.25
```

The example is only the schema. Use at least 16 participants, with at least four balanced trials per participant. Run `python3 -B research/signal-study/study.py --csv /path/to/local.csv --seed 42`. The script rejects missing consent, duplicate trials, unbalanced participants, malformed rows and unexpected columns. It emits aggregate JSON to stdout only, without participant IDs, predictions or raw records. CSV consent flags record the operator’s assertion; they cannot verify a real participant’s consent.

| Field | Proposed operational definition (lock it before collecting data) |
| --- | --- |
| blinks_per_min | Complete eyelid closures per valid tracked minute, using a prespecified detector and debounce. |
| gaze_shifts_per_min | Discrete gaze-direction changes per valid tracked minute, after per-device calibration and a prespecified angle/time threshold. Do not use looking direction as a truth label. |
| head_motion_deg_s | Mean head angular speed over valid samples, in degrees per second, with a prespecified pose estimator and smoothing. |
| pause_fraction | Fraction of the scripted speech-response window without speech under a prespecified local voice-activity rule. Between-turn waiting should not enter the response window. |

Extraction and camera capture are intentionally out of scope. Voiceback's existing MediaPipe landmarker is available for a separately reviewed, consent-gated capture prototype; it would require calibration and validation, especially for gaze. No internet marketplace skills or new runtime dependencies are required for this phase.

## Evaluation implementation

Fixed, deterministic partition by participant code and seed, regularized logistic baseline with train-only standardization, and an untouched participant holdout for the reported metrics. The bootstrap resamples held-out people rather than individual clips. It reflects sampling variation in that held-out set with the fitted model fixed and is not a complete uncertainty estimate for a real deployment.

## Research flags

The report flags small holdouts, uneven trial contributions, intervals spanning chance, lack of probability improvement, constant or ceiling-clipped inputs, and large train-to-holdout feature shifts. These are diagnostic heuristics, not medical, behavioral, or credibility judgments. Review camera and room conditions if a feature shifts. The participant-macro metrics weight each person equally and complement trial-level metrics.

For a study with labels randomized freely within each participant, add `--shuffle` for an exploratory check of the fixed held-out predictions against 499 within-participant label shuffles. If assignments were stratified by prompt, session, or other tighter randomization blocks, do not use this option without matching those blocks. A small p-value can reflect design artifacts and does not validate a detector. Use separate data to replicate any result.
