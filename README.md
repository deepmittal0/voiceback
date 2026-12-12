# Voiceback

A speaker-controlled communication prototype for face-to-face conversations. Train a small dictionary of personal phrases, review up to two candidates, then confirm one before it becomes a listener caption. The desktop simulator runs locally. The iPhone companion targets **Meta Ray-Ban Display** with Meta's camera and display APIs. The iPhone build and hardware path still require device validation.

## Run on a computer

Install Node.js 24 and npm. From the extracted project directory run:

```sh
npm ci
npm run setup
npm start
```

Open **http://127.0.0.1:4173**. Setup downloads Google's versioned face and hand task files, checks their SHA-256 digests, and copies the pinned JavaScript and WASM runtime into local assets. The app subsequently runs offline. Start with manual communication if a webcam is unavailable.

1. The speaker checks consent and starts the camera. Frame one consenting speaker, with their face and hand visible.
2. Enter a short familiar phrase and select **Record training example**. Perform it during the 1.6-second window. Repeat several times per phrase. A minimum of two examples makes a phrase eligible. Start with three distinct phrases. The dictionary lives in memory until the page closes or consent is withdrawn.
3. Choose **Recognize phrase** and perform it again. Review candidates on the speaker-facing phone or screen. After relaxing your hand, hold one or two upright fingers to select a candidate, or thumbs down to reject. The hold requires at least 500 ms of observations. The corresponding screen buttons work with keyboard, touch, or assistive input.
4. The confirmed caption appears on the listener surface. The optional read-aloud control uses an available local English voice. To communicate a feeling, type your own words in manual communication and explicitly confirm them.
5. **Privacy pause** stops capture and discards unfinished recordings and candidates. Unchecking consent also clears the model and displayed phone caption. Pause also clears the phone caption and requests a neutral Voiceback screen on the connected lens. Check delivery status. A disconnected lens may retain previously displayed text.

**Quick phrases** prepares a draft without a camera or typing. Import or export a text-only Open Board Format (.obf) board; see the supported subset in the report. The review defaults to 30 seconds; choose 90 seconds or “Until I decide” if needed. Press **Clear caption** to remove confirmed text on the phone and request a neutral screen on the lens. A connection failure never automatically retries a phrase. See [the verification report](REPORT.md).

### Optional live signals and a private check-in calendar

- **Lip motion:** the phone displays recent landmark availability and mouth movement, not identity, emotion, or words it has not confirmed.
- **Check-ins:** choose your own words from the feeling buttons. Entries expire from the live panel. **Open private calendar** and **Save today's check-in** are separate controls; neither the camera nor the pulse sensor saves a diary entry. The browser stores saved entries only in that browser. The iPhone companion uses an app-local, file-protected store configured to exclude diaries from backup. Delete saved check-ins from the diary controls.
- **Pulse:** enable it explicitly, scan on the iPhone, and pick your own compatible Bluetooth Heart Rate Service sensor. Pulse is phone-only and clears on revocation, disconnect, or staleness. The desktop sample is simulated, not measured. Do not use Voiceback for health decisions or emergencies.

## Install on iPhone for Meta Ray-Ban Display

This project builds a developer companion installed on the **iPhone**. Its native display session sends confirmed text to the glasses. Meta also supports standalone Display web apps, which use a separate installation and runtime. See [Meta's FAQ](https://developers.meta.com/wearables/faq/) and the [official iOS DisplayAccess sample and prerequisites](https://github.com/meta/meta-wearables-dat-ios/tree/09602d1a9983a9e9635b4d582f20ca784908200f/samples/DisplayAccess).

1. Use a Mac with Xcode 26.4+, Swift 6.3+, Python 3 and Node 24. Meta's sample specifies iOS 17.2+. Pair Meta Ray-Ban Display with the iPhone in the Meta AI app. Check for firmware and glasses app updates.
2. Run `npm ci` and `npm run setup` as above. In a terminal at the project root generate the Xcode project:

   ```sh
   git clone https://github.com/meta/meta-wearables-dat-ios ../voiceback-meta-sdk
   git -C ../voiceback-meta-sdk checkout --detach 09602d1a9983a9e9635b4d582f20ca784908200f
   python3 ios/prepare.py ../voiceback-meta-sdk ../VoicebackPhone
   open ../VoicebackPhone/DisplayAccess.xcodeproj
   ```

3. Choose your Apple development team, a unique bundle ID, and your connected iPhone in Xcode. Resolve Swift packages and run the **DisplayAccess** scheme. The generated app's display name is Voiceback. Enable developer mode in Meta AI and register the app through the sample's Settings/registration flow. External release channels require developer registration and app-specific credentials per Meta. Keep credentials outside the repo.
4. Open the **Voiceback** tab. Choose **Display glasses** as input. Give speaker consent and start. Approve the Meta camera permission if requested, then return and start again. The glasses must face the speaker. **iPhone** is an alternative camera source. Face the phone screen toward the speaker for candidate review.
5. Tap **Connect caption display** before confirming a manual phrase and check the lens. Then train and test with camera input. Test camera and display together on the paired device. Follow [device validation](DEVICE-VALIDATION.md) before relying on this path.

The generated project uses Meta's sample registration and session lifecycle and pins DAT **1.1.1**. Meta's sample supports an in-app display preview and an iOS Simulator + Chrome display preview. The Linux browser tests exercise a separate simulated transport. No Apple signing, Simulator preview, physical camera stream or on-lens delivery was verified here. Ordinary displayless Ray-Ban Meta has no caption surface on the lens. This companion's combined glasses camera/display path selects a display-capable device.

## Architecture and privacy

| Part | Responsibility |
| --- | --- |
| `web/core.js` | Eight dimensionless features from lip separation/width, face presence and hand shape. Resample each clip to 16 time steps. Fit an in-memory nearest-template dictionary per speaker and rank phrases by minimum RMS distance. |
| `web/app.js` | Consent, fresh frame capture, rejection of multiple visible faces, enrollment, held-out scoring and explicit publication. A distance above 0.18 or first/second margin below 0.015 causes abstention. Similarity is an uncalibrated distance score. Camera input uses Google's Face Landmarker and Hand Landmarker with expression outputs disabled by default. |
| `ios/GlassesCamera.swift` | Requests permission through DAT, attaches a raw low-resolution 15-fps camera stream to the display device session, retains the latest in-memory JPEG and serves it to the phone UI on demand. Resigning active stops capture. |
| `ios/PhoneView.swift` | Loads bundled app assets over a loopback-only HTTP listener into a nonpersistent WKWebView. The native caption handler accepts messages from the app's main document and passes confirmed text to Meta's DisplayViewModel for on-lens rendering. |
| `server.js` | Read-only local development server for app assets. Recognition, gesture decisions and audio stay on the client. |

Keep only the consenting speaker and their hand in view. The prototype cannot establish whose hand is visible or authenticate a speaker. Signs can be unreliable with rotation, occlusion, poor lighting, or limited mobility. Capture and manual review are intended for a speaker who can inspect the phone or screen and confirm their words. Camera frames, templates, pulse readings, and confirmed conversation history are never written by the application. Only explicitly saved self-reports are stored in the diary. AAC board import is in memory; board export happens only on request. No remote inference, analytics, emotion estimation, or medical or emergency function is included.

## Tests and measurement

```sh
npm test
node tests/benchmark.js
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
# Start npm start in a separate terminal before running the next commands.
python3 tests/browser.py
python3 tests/positive.py
python3 tests/transport.py
python3 tests/mobile.py
python3 tests/board_signals.py
```

Set `CHROMIUM` to use an existing Chromium executable. CI runs model setup and these checks on Linux. Python is needed only for these tests and the iOS generator.

- Thirteen unit tests cover the classifier, review gate, text AAC format and live-signal rules. Five browser scenarios drive the actual UI. The first runs both real MediaPipe models on Chromium's generated camera pattern and verifies that the empty scene cannot produce a caption. The positive test supplies procedural landmarks at the model-output boundary. The mobile test covers keyboard use, review timing and reconnect behavior. The bridge test supplies a generated JPEG and a simulated native message handler. The fifth scenario covers text-board portability, private diary opt-in/deletion, and simulated and emulated pulse expiry/disconnect. No test contains personal face or speaker media.
- One synthetic browser run took **1,613 ms** from capture start to candidate decision, including the 1.6-second window. Classifier time was **0.3 ms**. The 10-class procedural benchmark ranked the expected phrase in the accepted top two on **30/30** held-out trajectories. Its classifier p50/p95 were **0.10/0.85 ms** on the test computer. These fixtures measure wiring, timing, and regression behavior. Human recognition accuracy, physical iPhone latency, and capture-to-lens timing remain unmeasured.
- For speaker evaluation, finish enrollment before collecting separate performances. Enter the expected phrase, then select **Record held-out trial**. Held-out clips never train the dictionary. The numerator requires a non-abstained top-two hit. The denominator includes unsuccessful captures and abstentions that reached scoring. A new training example resets the score. Report canceled attempts separately. The concept's 90% and three-second goals are evaluation targets.

## Roadmap

1. Run the physical checklist and measure per-stage p50/p95, temperature, battery impact and recovery after disconnect.
2. With a consenting speaker, compare landmark windows and thresholds across sessions, lighting and camera placement. Measure coverage, false confirmations and manual fallback use.
3. Co-design configurable gesture holds and switch-control shortcuts. Evaluate encrypted, opt-in profile persistence only after testing enrollment and deletion with speakers.

[Google Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) · [Google Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) · [Pinned MediaPipe package](https://registry.npmjs.org/@mediapipe/tasks-vision/0.10.22-rc.20250304) · [Meta iOS SDK changelog](https://github.com/meta/meta-wearables-dat-ios/blob/09602d1a9983a9e9635b4d582f20ca784908200f/CHANGELOG.md)
