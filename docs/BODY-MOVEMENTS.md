# Body movement prototype

Body mode is off by default. In a capture, hold a neutral position for the first three sampled frames, then deliberately perform one movement. Keep the phone still, and keep your head and both shoulders in frame. Only clips explicitly started by the speaker are scored. A recognized movement never sends a caption. The speaker chooses a personal text mapping and explicitly reviews each suggestion. There is no emotion, health, intention, or personality model. Use a manual caption or switch when camera evidence is inadequate.

## Model setup and runtime

Run the normal Voiceback setup first. To add body support, run `node setup-body.js` as a separate setup step. This intentionally contacts Google's model host **only at setup**. It fetches the pinned [MediaPipe Pose Landmarker Lite v1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) task and checks SHA-256 before writing `assets/pose_landmarker_lite.task`. The body classifier does not send landmarks or fetch anything. Leave body mode off when a local model isn't installed.

| Movement | Conservative evidence / framing |
| --- | --- |
| Nod / shake | Vertical departure and return, or left-right departure and return; both ears and shoulders visible |
| Shrug | Shoulders lift relative to ears and return |
| Lean forward / back | Sustained shoulder–hip depth change; both hips need to be visible, including in a seated capture |
| Hand raised / hand on chest | One visible elbow and wrist suffice; must start outside the target pose and hold it briefly |
| Arms crossed | Both elbows and wrists visible; only synthetic wrist crossing was checked |
| Pointing | Clear extended arm plus associated Hand Landmarker evidence of an extended index with folded fingers; Pose Landmarker alone abstains |

The camera aspect ratio is used for geometric features. Clipped landmarks, poor tracking, angled shoulders, frame gaps, scale shifts, conflicting motions, sustained static poses, and motion without an explicit personal mapping can cause abstention. Pose coordinates are not direct measurements of hand contact, actual depth, or a user's intentions. Training clips selected by the user calibrate a per-movement signal band once at least three clear examples are available. Calibration may reject additional outliers; it does not teach arbitrary new motions or override conservative evidence checks. Personal examples, mappings and the session aggregate counters in the module are memory-only. Restarting or clearing the session does not leave them in persistent storage.

## Synthetic checks

`node --test tests/body-movements.test.js`

| Fixture group | Outcomes |
| --- | --- |
| Nine ideal isolated movements | 9/9 matching movement suggestions |
| Neutral, held pose, extended arm without finger evidence, and simultaneous movements | 0/4 incorrect suggestions |
| Low visibility, simulated side-angle depth skew, and two invalid capture speeds | 0/4 suggestions |
| One-sided seated capture (hips absent) at two aspect ratios and sample intervals | 2/2 raised-hand suggestions |
| Personal capture and calibration | Three accepted examples, one mapped suggestion, two abstentions; disabling/canceling clears the in-progress capture |

These are hand-crafted landmark fixtures, not a capture-device test, camera throughput measurement, or false-trigger rate estimate for people. Session counters distinguish completed captures, mapped suggestions, abstentions and training; compute time excludes camera framing, Pose or Hand Landmarker execution, speaker review and rendering. Validate with consenting speakers and separate volunteer-controlled stationary/accidental motions. Measure intended and unknown clips by action, visibility, and phone model, including mixed motion, poor light, side angles, near/far framing, seated posture, and one-handed use. Report p50/p95 capture-to-suggestion, wrong suggestions and abstentions, and test that unconfirmed text is never published. Older iPhone, actual MediaPipe tracking on people, camera battery use, and glasses playback are unverified.
