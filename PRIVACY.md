# Voiceback privacy notes

Voiceback is an experimental communication aid, not an emergency or medical service. Use it only when the person in view agrees. Phone camera permission and speaker consent are separate; the app should not capture bystanders.

| Data | How it is handled |
| --- | --- |
| Camera frames | Local vision processing only; no video upload or deliberate frame recording by the application. Stop or withdraw consent to close capture. |
| Personal phrase examples | The live model uses derived landmark sequences and labels. Keep saving off unless the speaker explicitly chooses it. If encrypted storage is enabled, use its controls to lock or delete the saved phrases. A passphrase protects stored data, not an unlocked screen or a compromised device. |
| Candidate and confirmed text | Candidates stay on the speaker surface. A speaker can confirm or reject each draft. Confirmed text may be sent locally to connected glasses. A disconnected lens may keep its last visible text until it can be cleared again. |
| Imported boards | Text-bearing board files are read locally. A file is exported only when requested. Keep sensitive exports private. |
| Check-ins | Emotional labels are self-reported, not guessed. The private calendar stores only check-ins and optional 1–5 ratings someone explicitly saves and provides delete controls. Keep the diary closed on shared devices. |
| Pulse | Optional, phone-only and not logged by Voiceback. Readings come from the speaker-selected BLE Heart Rate Service sensor or a clearly labeled simulator. A reading does not establish emotion or identity. Experimental camera pulse shows only quality until validated; no age model is enabled. |
| Listener speech | Where available, require the platform's on-device recognizer and separate microphone permission. If offline recognition is unavailable, fail closed and allow a typed alternative. Voice options may vary by platform and installed languages. Translation reads text only with separate opt-in and requires local language packs. There is no cloud fallback. Body movement is sensed only during explicit capture, and mappings remain in memory. |

The developer setup downloads dependencies and pinned model assets separately; no live camera or speech run needs a cloud inference service. Native pairing, platform models, and OS permission controls belong to the device vendors. A deployed web server could receive ordinary page or asset requests; use loopback or a trusted origin. The bare Voiceback server is loopback-only and is not intended as an Internet-facing service.

Do not include real clips, phrase backups, diary contents, sensor data, or credentials in shared bug reports. Use made-up labels and procedural examples.
