# Setup, development, and iPhone pairing

## Browser prototype

Install Node.js 24 and npm. From the project root:

```sh
npm ci
npm run setup
npm start
```

Open [Voiceback on this computer](http://127.0.0.1:4173). The setup step downloads pinned model assets, verifies their SHA-256 digests, and stages the pinned JavaScript/WASM package. The model and phrase classifier then run locally. The bundled Node server listens on IPv4 loopback only; it is for local development, not public deployment.

Start with the camera-free buttons to see the draft, confirm, reject, and clear flow. If using the camera, obtain speaker consent, keep one consenting speaker in view, and follow the app's training prompts. Do not use an unknown or unsupported input mode as evidence of a successful recognition.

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
5. Tap **Connect caption display** before confirming a manual phrase and check the lens. Then train and test with camera input. Test camera and display together on the paired device. Follow [device validation](../DEVICE-VALIDATION.md) before relying on this path.

The generated project uses Meta's sample registration and session lifecycle and pins DAT **1.1.1**. Meta's sample supports an in-app display preview and an iOS Simulator + Chrome display preview. The Linux browser tests exercise a separate simulated transport. No Apple signing, Simulator preview, physical camera stream or on-lens delivery was verified here. Ordinary displayless Ray-Ban Meta has no caption surface on the lens. This companion's combined glasses camera/display path selects a display-capable device.

## Automated development checks

To run the same checks as the [Verify workflow](../.github/workflows/verify.yml), run these commands from the project root:

```sh
npm ci
npm run lint
npm run format:check
npm test
npm run setup
npm run setup:body
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
npm start
```

Keep the server running. In a second terminal at the project root, run:

```sh
set -e
for scenario in browser positive transport mobile board_signals offline body_web; do
  python3 "tests/$scenario.py"
done
npm run benchmark
```

On Linux, if Chromium reports missing system libraries, use `python3 -m playwright install --with-deps chromium` on a machine where you can install those dependencies. Set `CHROMIUM` to the path of another installed Chromium executable if desired. The Pose Lite download from `npm run setup:body` is needed for the full browser suite, even if you skip body tracking when trying the app.

Tests use procedural landmarks or generated images only. A successful unsigned build is not signing, installation, glasses pairing, Bluetooth validation, or a hardware usability test. Follow the [device validation checklist](../DEVICE-VALIDATION.md) before making physical-device claims.
