# Contributing to Voiceback

Voiceback is a consent-first communication prototype. A prediction is a private draft. Only a speaker's deliberate confirmation may create a listener-facing caption. Reject, cancel, clear, and manual communication must remain available.

## Development

1. Use Node.js 24, Python 3, and Chromium. Follow [local and iPhone setup](docs/SETUP.md).
2. Work on a branch with focused commits. Add a regression test for each behavior change and keep the iPhone asset allowlist in `ios/prepare.py` current when adding web files.
3. Run `npm test`; for UI changes, also run the browser checks listed in [setup](docs/SETUP.md). Use the repository's lint and format checks when available.
4. Document what was exercised, with versions and environment. Keep synthetic test outcomes, simulated native transport, unsigned Xcode builds, and actual paired-device results distinct.
5. In a pull request, note any storage, permission, inference, and offline changes and describe how you tested confirmation and cleanup.

## Privacy and safety

Use original procedural fixtures, never recordings or logs from another person. Do not attach real face images, audio, raw landmarks, profile exports, private diary entries, pulse samples, or credentials in issues, pull requests, or commits. Do not add automatic emotion inference, cloud transcription, remote analytics, or speaker identification. A microphone feature must fail closed if on-device transcription is unavailable.

Report an issue involving accidentally shared private data through a private maintainer contact rather than posting the material publicly. Do not include the sensitive material in the report.

Run `npm run lint` and `npm run format:check` before submitting. Use `npm run format` to apply the project formatting.
