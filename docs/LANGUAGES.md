**Voiceback: 30-language capability check (before coding)**

Every row is **untested by native speakers**. This is a map of available engines, not a claim that Voiceback already supports them. **Listed** means the provider lists the language; **—** means no documented match on that route. Local availability still has to be checked on the actual device.

| Language | Offline STT candidate: Whisper | Local translation: Chrome / Apple Translate | iPhone read-aloud candidate |
|---|---|---|---|
| English | Listed | Both | Listed |
| Mandarin Chinese | Chinese `zh`; Mandarin alias | Both | Listed |
| Hindi | Listed | Both | Listed |
| Spanish | Listed | Both | Listed |
| Modern Standard Arabic | General Arabic `ar`; MSA not separately validated | Both: general Arabic | Check for an installed Arabic voice |
| French | Listed | Both | Listed |
| Bengali | Listed | Chrome only | Listed (India) |
| Portuguese | Listed | Both | Listed (Brazil, Portugal) |
| Indonesian | Listed | Both | Listed |
| Urdu | Listed | — | Not listed |
| Russian | Listed | Both | Listed |
| German | Listed | Both | Listed |
| Japanese | Listed | Both | Listed |
| Nigerian Pidgin | — | — | Not listed |
| Egyptian Arabic | No dedicated model; general Arabic isn't a verified substitute | No dedicated dialect | No dedicated Egyptian voice verified |
| Marathi | Listed | Chrome only | Listed |
| Vietnamese | Listed | Both | Listed |
| Telugu | Listed | Chrome only | Listed |
| Swahili | Listed | — | Not listed |
| Hausa | Listed | — | Not listed |
| Turkish | Listed | Both | Listed |
| Western Punjabi | General Punjabi `pa`; Western Punjabi not separately verified | — | General Punjabi only; Shahmukhi not verified |
| Tagalog | Listed | — | Not listed |
| Tamil | Listed | Chrome only | Listed |
| Cantonese | `yue`; needs compatible newer weights | —; Traditional Chinese is not Cantonese | Listed (Hong Kong) |
| Wu Chinese | — | — | Shanghainese only; not broad Wu |
| Persian | Listed | — | Listed as Farsi |
| Korean | Listed | Both | Listed |
| Amharic | Listed | — | Not listed |
| Thai | Listed | Both | Listed |

Sources: [Whisper language map](https://github.com/openai/whisper/blob/main/whisper/tokenizer.py), [Chrome's local translator list](https://developer.chrome.com/docs/ai/translator-api#supported-languages), [Apple's feature list](https://www.apple.com/ios/feature-availability/) and [Apple's on-device Translation framework](https://developer.apple.com/documentation/translation/translationsession).

**Build decision:** List all 30 with capability badges, and enable only what the device confirms. Apple and Chrome can prepare selected translation pairs on request. [Whisper and its weights are MIT-licensed](https://github.com/openai/whisper#license), but its multilingual weights come as a shared model, not 30 small language packs. I won’t bundle that model or auto-download it. Use language tags, right-to-left layout where needed, and installed script fonts. If a language, pack, or voice is missing, keep the original text visible and say what's missing. **No audio or transcript goes off-device without your approval.**

## App behavior

The app inspects installed capabilities per device and pair. The Voiceback native companion uses Apple Speech only when it supports on-device recognition and Apple Translation on iOS 26+ only when both languages for that pair are already installed. Prepare the specific Apple pair in Settings → Apps → Translate → Downloaded Languages, then check again. Chrome uses explicitly prepared browser-local language pairs on supported builds. No automatic model downloads, cloud fallback, or uploading of audio/text. Missing packs and voices are shown in the app; the original transcript remains available while translation is off or fails.

Voiceback uses installed voices and script-aware font fallbacks; a missing voice never silently falls back to a remote voice or a different Chinese dialect. Lip phrases are individually enrolled and tagged; the selected language filters a small personal phrase dictionary, not a general lip-reading model. A synthetic metadata test is not native-speaker validation. Before marking a language validated, have native speakers test the actual script and dialect, meaning preservation, pronunciation, and unsupported/incorrect recognition cases on the intended device. Keep this registry default as untested until measured.
