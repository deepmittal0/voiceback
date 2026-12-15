# Voiceback Android demo

The Android phone companion bundles the same offline web app and face/hand models.
It starts in camera-free mode. Starting the camera requires the web consent control
and Android's camera permission; the APK asks for neither internet nor microphone
permission. No account or server is required. Listener speech recognition,
Android-to-glasses pairing, file import/export, and release-grade signing are not
included in this build. A device-provided text-to-speech voice is used only when
the web runtime exposes a verified local voice; otherwise captions still work.

## Try the published demo

Download the [v0.3.0 APK](https://github.com/deepmittal0/voiceback/releases/download/v0.3.0/voiceback-android-demo.apk) and its [SHA-256 checksum](https://github.com/deepmittal0/voiceback/releases/download/v0.3.0/voiceback-android-demo.apk.sha256) from the same GitHub release. Compare the hash before installing. This debug-signed APK is for Android phones only; use the physical verification checklist below for device testing.

## Build locally

Install JDK 17, Gradle 8.9, Android SDK API 35 and build-tools 35.0.0, Node.js,
and Python 3.10+. Run these from the repository root:

```sh
npm ci
npm run setup
# Optional: npm run setup:body (bundle the experimental pose model, if available)
gradle -p android :app:assembleDebug --no-daemon
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Origin-restricted WebViewAssetLoader serves app/model files from APK assets.
The build output is **debug-signed**, for testing, not Google Play distribution.
A debug key is generated per build machine; changing signing keys can require
uninstalling an earlier build first. Uninstalling removes on-device data.

## GitHub builds

A tagged build or manual run of **Android APK** makes the signed demo available
as a workflow artifact. A published `v…` release automatically receives the APK
and its SHA-256 checksum after a successful build. To attach manually, run
the workflow on that release's `v…` tag with **Attach debug APK** enabled. The
attach job is the only job with write permission. The artifact can also be
downloaded and attached manually if workflow dispatch is unavailable.

## Physical verification checklist

On an Android phone with a current system WebView, switch on airplane mode:
enter and confirm a camera-free help caption, deny camera access and verify
manual still works, grant only camera access and start practice, then background
the app and verify camera stopping. Test phrase recordings, vault unlock/lock,
and enlarged text. On return from background the wrapper reloads and clears
unsaved session data. Run these before calling any hardware feature verified.
