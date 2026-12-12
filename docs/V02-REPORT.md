# Voiceback v0.2 • implementation and verification report

**Status:** Experimental communication prototype. The local browser pipeline is verified. The iPhone companion targets Meta Ray-Ban Display through Meta's Device Access Toolkit; do not treat browser transport tests or an unsigned Xcode compile as proof that it works on a paired device. No distributed iPhone build or medical validation is included.

## What changed

| Feature | Behavior | Verification |
| --- | --- | --- |
| Portable AAC | Import and export a single text-only Open Board Format 0.1 grid. Selecting a phrase opens review; it doesn't speak or publish on its own. | Unit format validation and browser import, rejection, round trip, and literal rendering. |
| Speaker-controlled review | Quick phrases without a camera, adjustable review deadline, keyboard-friendly confirmation, neutral-to-hold gesture gating, and explicit caption clear. | Unit + browser tests for expiry, reconnect, and no unconfirmed output. |
| Lip motion feedback | The phone labels recent landmark availability and motion separately from suggested phrase ranking. It drops expired observations. | Unit and model-wiring tests. |
| Emotion tracker | People select their own feeling. Only explicit saves populate a private monthly calendar. Local deletion is available. The lens does not receive diary data. | Browser opt-in, save/replace, hide, reopen and deletion; cross-launch iPhone storage still needs device validation. |
| Optional live pulse | Native iPhone code scans only for a selected Bluetooth Heart Rate Service sensor after opt-in. Phone-only data has a source label and clears on disconnect or staleness. | Packet parsing, expiry and source policy verified locally; the browser bridge and sensor stream are emulated. Physical sensor validation remains pending. |
| iPhone build automation | Generates the companion from the pinned Meta SDK sample and defines an unsigned Xcode build on a GitHub macOS runner. | Check the current [iPhone workflow](https://github.com/deepmittal0/voiceback/actions/workflows/iphone.yml) for the compile outcome. A compile cannot prove signing, pairing or lens output. |

## How the live model works

1. **Fast camera lane.** Pull the latest available frame; do not queue a recording. Local face and hand models produce landmarks. Dimensionless features summarize lip separation/width, face presence and hand shape. Short-lived tracking feedback answers “can the camera see lip movement?”, not “what is the speaker feeling?”
2. **Phrase lane.** Capture a 1.6-second sequence, resample to 16 temporal steps, and compare it with the speaker’s in-memory examples using RMS distance. Rank at most two enrolled phrases. Abstain when the closest result is too far, too close to its runner-up, or observations are inadequate. The score is not a calibrated probability. Only a deliberate screen or gesture confirmation sends text to the listener surface. A display failure is reported instead of automatically replaying a phrase.
3. **Context lane.** A selected feeling is **self-reported**, expires from the live panel after two minutes, and is never inferred from a face or pulse. A heart-rate reading is **measured by the selected accessory** or explicitly marked **simulated**. The phone drops old samples after ten seconds and clears them on disconnect, turning the option off, or privacy pause. Phone display polling is lower-rate than camera capture. Diary storage is an independent opt-in and never receives pulse readings or camera data.

Keep the glasses output sparse: caption first, clear when requested, no calendar or vitals. If a lens is unreachable, it may keep the last displayed caption until cleared; the phone reports uncertainty. Use manual AAC when recognition is unavailable or the speaker prefers it.

## Prior art and what we used

| Reference | Applied or deferred |
| --- | --- |
| [Cboard](https://github.com/cboard-org/cboard), [CoughDrop](https://app.mycoughdrop.com/about), and [Open Board Format](https://www.openboardformat.org/docs) | Inspired editable portable phrase boards and keyboard access. Voiceback implements the text subset independently; no Cboard GPLv3 source, proprietary symbols, or remote media copied. |
| [Apple Live Speech](https://support.apple.com/en-gb/105018) | Inspired quick phrases and an explicit local read-aloud option. Voiceback does not integrate Personal Voice or copy Apple assets. |
| [XRAI's caption controls](https://docs.xrai.glass/ar2/ar2-caption-settings) | Informed short, glanceable captions and acknowledging changes on the listener surface. XRAI’s audio transcription path and glasses compatibility are separate from Voiceback. |
| [Google Project Euphonia](https://github.com/google/project-euphonia-app) | Personalized, participant-controlled examples and separate evaluation. Euphonia focuses on atypical audio speech; no external recordings were imported. |
| [Auto-AVSR](https://github.com/mpc001/auto_avsr), [AV-HuBERT](https://github.com/facebookresearch/av_hubert), and [Oxford visual-speech datasets](https://robots.ox.ac.uk/~vgg/data/lip_reading/) | Compared as open-vocabulary research baselines. Their benchmark results do not transfer to a wearable or this phrase model. No external clips or research weights are bundled. |
| [Meta's DisplayAccess sample](https://github.com/meta/meta-wearables-dat-ios/tree/09602d1a9983a9e9635b4d582f20ca784908200f/samples/DisplayAccess) | Native project generator and display/camera integration reference. The generator retrieves the pinned upstream sample separately and carries its license into the generated project. |
| [Bluetooth Heart Rate Service](https://www.bluetooth.com/specifications/specs/heart-rate-service-1-0/) and [Apple Core Bluetooth](https://developer.apple.com/documentation/corebluetooth/cbcentralmanager) | Standard 0x180D sensor discovery and 0x2A37 measurements. No diagnosis, alerts, or pulse-to-emotion mapping. |

The calendar and large feeling buttons are original, inspired by the user’s day-grid and mood-selector references. The OBF subset is one grid, at most 8×8, 64 KiB, with plain labels and optional vocalizations. It does **not** support linked boards, compressed .obz bundles, custom actions, images, sound, arbitrary styling, or extra metadata. Real-world exports that include these features may be rejected.

## Verification and reproducibility

Run `npm ci && npm run setup && npm test` with Node.js 24. Start `npm start`. Run the five tests listed in the [README](../README.md) with a Chromium installation and Playwright, then `node tests/benchmark.js`. The automated cases use generated test images, procedurally generated landmarks or emulated native messages, never actual conversations or participant recordings.

- **13 unit tests passed**: classifier, input validation, review and gesture timing, OBF, malformed Bluetooth packets, expiration and reset.
- **Five browser scenarios passed**: baseline webcam and real landmark SDK processing of synthetic input; positive phrase workflow with procedural landmarks; simulated glasses camera and caption bridge; mobile AAC and review; portable text board, calendar and optional sensor controls.
- **Procedural benchmark:** 30 of 30 held-out toy trajectories were accepted with the expected label in the top two. Classifier p50/p95 were approximately **0.07/0.52 ms** in that run. A separate simulated browser capture-to-candidate test took about **1.6 s**, including the 1.6-second capture window. These are regression and timing results, **not** human accuracy, actual glasses latency, or a comparison with research word error rates.
- **Device:** No Xcode signing, iPhone installation, physical glasses camera, lens delivery, Bluetooth strap, battery impact, or human performance was observed in the local environment. See the workflow status and the [device acceptance checklist](../DEVICE-VALIDATION.md).

## Privacy and evaluation

The public tree contains source, documentation and original test fixtures, not people’s media, identities, check-in records, pulse samples or credentials. Model assets are downloaded separately and integrity checked. The local classifier does not transmit frames, save voice/video, or identify a speaker. Browser diary storage is accessible to that browser profile; do not use it on a shared profile. The native diary uses a device-local protected file, separate from the ephemeral WebView, and marks it excluded from backup. Do not record data without the participant’s permission.

[Facial-expression research](https://pubmed.ncbi.nlm.nih.gov/31313636/) finds that facial movements do not provide a reliable readout of someone’s emotion across people and contexts. Pulse is not a psychological label either. Camera-based pulse estimation remains a separate research question: [mobile rPPG benchmarking](https://pubmed.ncbi.nlm.nih.gov/38083085/) highlights differences in motion, illumination and appearance. Voiceback does not estimate pulse from video.

## Release gates

1. **Install and pair:** build and sign in Xcode, open the companion on the intended iPhone, pair the glasses in Meta AI, and verify both camera inputs, actual caption rendering and failure recovery.
2. **Walk through accessibility:** use VoiceOver, touch, keyboard or switches; verify speaker-facing review, cancellation and a persistent, deletable private calendar across relaunch.
3. **Measure real use:** enroll ten phrases with each consenting participant across separate sessions; use independently prompted held-out trials, including unfamiliar phrases and poor camera angles. Report accepted top-two hits, abstention, false confirmation, and fallback use with denominators. Measure capture-to-candidate and confirm-to-lens separately at p50/p95. Never publish identifying recordings.
4. **Iterate only on evidence:** tune capture quality and thresholds first. Explore opt-in encrypted phrase profiles or broader visual-speech inference only if people can reliably correct and reject bad suggestions.
