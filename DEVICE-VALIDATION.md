# iPhone and Meta Ray-Ban Display validation

Record iPhone model and iOS version, Xcode build, DAT version, glasses and Meta AI versions, display firmware, battery levels, input source and lighting. Record counts and durations only. Obtain the speaker's consent separately from OS camera permission.

- [ ] Generate the Xcode project, resolve DAT 1.1.1, build and sign. Register via Meta AI. Check denied permission and app return. Record compiler diagnostics or SDK errors.
- [ ] Use the official sample preview from its Samples tab to verify the Apple/DAT environment. On a paired device, open Voiceback and confirm a manual caption. Observe the exact text on the physical lens. Reject a different phrase and verify the lens receives no replacement.
- [ ] Check both input choices. With glasses selected, cover the iPhone lens, then the glasses lens. Verify the preview follows the selected camera. Check changing source, backgrounding and privacy pause. Verify the physical camera indicator stops and stale frames or drafts cannot be used after restart.
- [ ] Verify permission denial, disconnect during capture, closed hinges, glasses reconnect, outdated firmware warning, multiple faces, no landmarks and absent local audio voice. Confirm manual communication remains available. Verify that phone-only captions still work with no lens connection.
- [ ] Enroll ten distinguishable phrases from the consenting speaker. Use at least three training takes per phrase; freeze training, randomize the prompts, and collect at least ten separate held-out attempts per phrase. Include quiet and moving backgrounds and normal lighting variation. Include unknown phrases in a separate abstention cohort.
- [ ] Log top-two hits / all intended trials, accepted / all trials, wrong accepted suggestions and intentional or accidental confirmations. Count canceled attempts in the external denominator. Record one-finger, two-finger, thumbs-down and touch separately. Test held-over, interrupted and occluded gestures.
- [ ] Measure capture-to-candidate and confirm-to-visible-lens separately with a stopwatch or authorized instrumentation. Also measure whole-turn latency and report p50/p95, sample size and any skipped trials. Observe potential main-thread stalls and JPEG decode overhead during a longer conversation.
- [ ] Withdraw consent and start a new session. Verify prior training is gone. Test the new session with airplane mode and Bluetooth enabled where supported. Verify speaker controls with VoiceOver and a physical switch. Record any failures before distribution.

## Review and reconnect acceptance

| Scenario | Expected observation | Physical status |
| --- | --- | --- |
| Quick phrase selected with camera off | Speaker receives focus on Confirm; lens stays unchanged until confirmation | Pending |
| Edit review time while a candidate is visible | Timer restarts with chosen duration; expired touch and gestures cannot publish | Pending |
| Confirm with lens disconnected, then reconnect | Phone retains confirmed text. Reconnect sends no caption. A fresh confirmation is required | Pending |
| Clear or pause while lens is connected | Phone clears immediately; physical lens replaces prior words with a neutral Voiceback screen | Pending |
| Disconnect during clear or send | Phone reports uncertain delivery; reconnect and press Clear again; verify no previous phrase reappears | Pending |
| Display receives a second turn during an in-flight send | No out-of-order phrase, and any rejected send is indicated to the speaker | Pending |
| Slow reader, large text, VoiceOver or switch control | Try 90 s and untimed review, confirm or reject each branch without assistance | Pending |


## Live signals and diary acceptance

- [ ] Start with Bluetooth and diary switches off. Verify that the iPhone requests no pulse scan until the user asks for it and that no check-in is saved automatically.
- [ ] Select a consenting wearer's compatible Bluetooth Heart Rate Service device. Compare the phone display with the sensor's own output, then remove sensor contact, go out of range and background the app. The old number must clear. A connected sensor is not evidence that the intended person is wearing it.
- [ ] Save a self-report with the diary explicitly open, fully quit and relaunch the companion, and reopen the calendar. Verify that the entry persists on that iPhone and that Delete removes it across a second relaunch. As applicable, verify device-lock behavior and backup exclusion.
- [ ] Verify that lens captions contain no pulse or diary data. Test keyboard and VoiceOver for the feeling chips, the calendar’s text list, a board import, and confirm/reject.

## v0.3 expanded acceptance

- [ ] Check one older supported iPhone and one newer phone with identical recordings generated during a consented session; do not store clips in the public repository. Record frame rate, p50/p95 capture-to-review and confirm-to-lens time, device temperature and battery impact.
- [ ] Evaluate nose/shoulder and hand movements from seated and standing positions, wheelchair seating, limited range and one arm, with both framerate and lighting varied. Record prompted movement, correct, rejected, wrong and unknown false acceptance. Disable individual motion mappings and check they never enter review.
- [ ] Check local speech capabilities and downloaded translation pairs one at a time in airplane mode where possible. Confirm text direction, font shaping, voice ASR errors and listener understanding with native speakers. Missing support must fail locally and say why.
- [ ] Exercise phrase vault: create with an original test passphrase, reopen, try the wrong passphrase, check data stays intact, then delete and relaunch. Check opt-out and loss of visibility clear volatile keys.
