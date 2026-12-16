# Voiceback

**Train a few personal phrases offline and confirm each one before it reaches a listener.**

![Voiceback showing its real camera-free help workflow: draft, confirmation, then caption](docs/demo.gif)

## Features

- **Speak:** favorites by category, text AAC board import/export, a camera-free help phrase, local read-aloud, keyboard/switch review and two-way transcription when a verified local engine exists.
- **Train:** case/space-insensitive phrase labels, language tags, guided capture quality, re-record and delete, optional two-hand tracking and body movement mappings, bounded DTW and an explicit non-captionable rest class.
- **Private:** optional encrypted phrase library, self-reported mood calendar and ratings, Bluetooth pulse when individually enabled, and clearly labeled camera/age experiments. Neither sensor infers emotion, honesty, intent or health.
- **Offline:** installable browser app with locally cached models; the companion targets iPhone and Meta Ray-Ban Display.
- **Languages:** 30 selectable locale labels with pair/device capability checks and no promise of universal engine support. See [language coverage](docs/LANGUAGES.md).

## Choose a way to try it

| Platform | Start here |
| --- | --- |
| Android phone | [Download the v0.3.0 demo APK](https://github.com/deepmittal0/voiceback/releases/download/v0.3.0/voiceback-android-demo.apk) or [verify its SHA-256 checksum](https://github.com/deepmittal0/voiceback/releases/download/v0.3.0/voiceback-android-demo.apk.sha256). This is a debug-signed preview, not a glasses build. |
| Browser | Follow the [local quick start](#quick-start) below. |
| iPhone | Follow the [native setup and signing guide](docs/SETUP.md). |

## Quick start

From a machine with Node.js 24 and npm:

```sh
npm ci
npm run setup
npm start
```

Open **http://127.0.0.1:4173**. Try **I need help** with the camera off, then confirm or reject. Initial setup downloads hash-checked models; no conversation media is uploaded. Run `npm run setup:body` separately if you need the Pose Lite model. For the browser app, choose **Prepare offline app**, then install using your browser’s menu when offered. The [Android demo](android/README.md) is a separate phone-only APK, not an Android glasses build. Follow [iPhone setup](docs/SETUP.md) to build and sign the native companion.

## How it works

```mermaid
flowchart LR
  A[Consenting speaker and local camera] --> B[Local landmarks]
  B --> C[Trim movement, compare personal DTW templates]
  B --> D[Opt-in Pose: describe movement]
  C --> E{Rest, uncertain, or suggestion?}
  D --> E
  F[Camera-free phrase or board] --> G[Speaker review]
  E -->|Suggestion| G
  E -->|Rest or unsure| H[No output]
  G -->|Explicit confirmation only| I[Phone, local voice, or paired lens]
  J[Optional on-device listener speech] --> K[Local transcript and optional local translation]
```

The local phrase vault uses AES-GCM encrypted records in browser IndexedDB. A supported iPhone companion stores only the sealed envelope in its app container. No passphrase, frames, or raw audio are saved. See [privacy and storage](PRIVACY.md).

## Results

- [Reproducible synthetic comparisons](docs/EXPERIMENTS.md): modalities, matchers, training counts, vocabulary, capture conditions, day drift, false accepts, and per-language label cohorts. No real-user accuracy is claimed.
- [Offline signal-study research runner](docs/SIGNAL-STUDY.md): aggregate-only tests of assigned experimental conditions; no app integration or truthfulness scoring.
- [Body movement test results and limits](docs/BODY-MOVEMENTS.md) and [experimental sensor design](docs/EXPERIMENTAL-SIGNALS.md).
- [Linux tests](https://github.com/deepmittal0/voiceback/actions/workflows/verify.yml) and [unsigned iPhone compilation](https://github.com/deepmittal0/voiceback/actions/workflows/iphone.yml). Check the latest revision rather than assuming a previous build applies.

## Limitations

This is a personal, small-vocabulary prototype, not open-ended visual speech or sign-language translation. Many speech/translation pairs depend on system packs. All language rows are untested by native speakers. An unsigned build cannot verify a physical camera, lens, radio, audio, frame rate or battery. Camera pulse shows quality only; age estimate is unavailable without a validated local model. No medical, emergency, emotion or identity inference is provided. A disconnected lens could retain prior text until cleared.

## Roadmap

1. Run the [real-device acceptance checklist](DEVICE-VALIDATION.md) on paired Meta Ray-Ban Display and at least one older iPhone.
2. Co-design the phrase/gesture set and confirm controls with consenting speakers, including seated users and switch users.
3. Measure held-out accuracy, abstention, false acceptance and latency across days, languages and capture conditions before setting performance claims.
4. Validate on-device language pairs and voices with native speakers. Expand only after dialect, privacy and accessibility checks.

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Full v0.2 report](docs/V02-REPORT.md) · [MIT license](LICENSE)
