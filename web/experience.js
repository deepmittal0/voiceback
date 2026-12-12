// Integration helpers for the offline interface. No recognizer falls back to a server.

import { locales, languageOf } from "./languages.js";
export { locales, languageOf };
export const helpPhrases = Object.freeze({
  "en-US": "I need help",
  "hi-IN": "मुझे मदद चाहिए",
  "ar-SA": "أحتاج إلى مساعدة",
});

export function mountTabs(tablist) {
  if (!tablist) return;
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const panel = (tab) =>
    tab.ownerDocument.getElementById(tab.getAttribute("aria-controls"));
  function activate(selected, focus = false) {
    for (const tab of tabs) {
      const isSelected = tab === selected;
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      panel(tab).hidden = !isSelected;
    }
    if (focus) selected.focus();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", (event) => {
      const target = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      activate(tabs[target], true);
    });
  }
  const initial =
    tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
  if (initial) activate(initial);
}

export function mountHelp(button, prepare) {
  if (button) button.addEventListener("click", prepare);
}

export function mountSwitch({ toggle, next, choices, reject }) {
  if (!toggle || !next || !choices || !reject) return;
  const buttons = () =>
    [...choices.querySelectorAll("button:not([disabled])"), reject].filter(
      (button) => !button.disabled,
    );
  const rotate = () => {
    const targets = buttons();
    if (
      !targets.length ||
      !choices.children.length ||
      !toggle.checked ||
      choices.closest("[hidden]")
    )
      return false;
    const index = targets.indexOf(choices.ownerDocument.activeElement);
    targets[(index + 1) % targets.length].focus();
    return true;
  };
  const sync = () => {
    next.hidden = !toggle.checked;
  };
  toggle.addEventListener("change", sync);
  next.addEventListener("click", rotate);
  choices.ownerDocument.addEventListener("keydown", (event) => {
    const inside =
      event.target === next ||
      choices.contains(event.target) ||
      event.target === reject;
    if (
      !inside ||
      event.key !== "ArrowDown" ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    if (rotate()) event.preventDefault();
    // No capture or custom handler for Enter/Space: native buttons require explicit activation.
  });
  sync();
}

export function localVoice(voices, language) {
  const locale = languageOf(language).toLowerCase();
  const family = locale.split("-")[0];
  const local = voices.filter((voice) => voice.localService === true);
  const exact = local.find(
    (voice) => voice.lang.toLowerCase().replaceAll("_", "-") === locale,
  );
  // Written Chinese, dialects, and script-sensitive Punjabi are not interchangeable.
  if (exact || ["zh", "yue", "wuu", "pnb", "pcm", "arz"].includes(family))
    return exact;
  return local.find(
    (voice) => voice.lang.toLowerCase().split(/[-_]/u)[0] === family,
  );
}

export function speakLocal(text, language, browser = globalThis) {
  const synth = browser.speechSynthesis;
  const Utterance = browser.SpeechSynthesisUtterance;
  if (!synth || !Utterance || !text) return false;
  try {
    const voice = localVoice(synth.getVoices(), language);
    if (!voice) return false;
    const utterance = new Utterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    synth.cancel();
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export async function makeLocalRecognition(browser, locale) {
  const Constructor = browser.SpeechRecognition;
  if (
    typeof Constructor !== "function" ||
    typeof Constructor.available !== "function"
  )
    return {
      unavailable:
        "This browser does not support verified on-device transcription.",
    };
  const recognition = new Constructor();
  if (!("processLocally" in recognition))
    return { unavailable: "This browser cannot require local transcription." };
  const lang = languageOf(locale);
  recognition.processLocally = true;
  if (recognition.processLocally !== true)
    return {
      unavailable: "This browser did not accept local-only transcription.",
    };
  const state = await Constructor.available({
    langs: [lang],
    processLocally: true,
  });
  if (state !== "available")
    return {
      unavailable:
        "An on-device language pack is not ready. Nothing was recorded.",
    };
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  return { recognition };
}

export function mountListening(
  { language, start, stop, output, status },
  browser = globalThis,
) {
  if (![language, start, stop, output, status].every(Boolean))
    return { stop() {} };
  let active,
    epoch = 0,
    nativeTimer,
    listeningLimit,
    nativeStarted = false;
  const native = browser.webkit?.messageHandlers?.listenerSpeech;
  output.dir = "auto";
  stop.disabled = true;
  const stopListening = (message = "Listener microphone off.", wipe = true) => {
    epoch++;
    clearTimeout(nativeTimer);
    clearTimeout(listeningLimit);
    if (nativeStarted) {
      nativeStarted = false;
      try {
        Promise.resolve(native.postMessage({ action: "stop" })).catch(() => {});
      } catch {
        /* Host unavailable. */
      }
    }
    const old = active;
    active = null;
    if (old) {
      old.onresult = old.onerror = old.onend = null;
      try {
        old.abort();
      } catch {
        /* Already stopped. */
      }
    }
    if (wipe) output.textContent = "";
    start.disabled = false;
    stop.disabled = true;
    status.textContent = message;
  };
  stop.addEventListener("click", () => stopListening());
  language.addEventListener("change", () => stopListening());
  start.addEventListener("click", async () => {
    if (start.disabled) return;
    const ticket = ++epoch;
    start.disabled = true;
    stop.disabled = false;
    status.textContent = "Checking local transcription capability…";
    try {
      if (native) {
        nativeStarted = true;
        if (
          (await native.postMessage({
            action: "start",
            locale: languageOf(language.value),
          })) !== true
        )
          throw Error("No local iPhone recognizer.");
        if (ticket !== epoch) return;
        const update = async () => {
          try {
            const state = await native.postMessage({ action: "state" });
            if (ticket !== epoch) return;
            output.textContent =
              typeof state?.text === "string" ? state.text.slice(-2000) : "";
            if (state?.active !== true) {
              return stopListening(
                typeof state?.status === "string"
                  ? state.status
                  : "Listener microphone off.",
                false,
              );
            }
            status.textContent =
              "Listening on this iPhone only. No cloud fallback.";
            nativeTimer = setTimeout(update, 250);
          } catch {
            if (ticket === epoch)
              stopListening("Local iPhone transcription stopped.");
          }
        };
        void update();
        return;
      }
      const { recognition, unavailable } = await makeLocalRecognition(
        browser,
        language.value,
      );
      if (ticket !== epoch) return;
      if (!recognition) return stopListening(unavailable);
      active = recognition;
      recognition.onresult = (event) => {
        if (ticket !== epoch) return;
        const final = Array.from(event.results)
          .filter((result) => result.isFinal)
          .map((result) => result[0]?.transcript ?? "")
          .join(" ");
        output.textContent = final.slice(-2000);
      };
      recognition.onerror = () => {
        if (ticket === epoch)
          stopListening(
            "Local transcription stopped or microphone access was denied.",
          );
      };
      recognition.onend = () => {
        if (ticket === epoch) stopListening("Listener microphone off.", false);
      };
      // Re-check after the asynchronous OS capability check, immediately before using audio.
      if (recognition.processLocally !== true)
        return stopListening("Local-only mode was not available.");
      recognition.start();
      listeningLimit = setTimeout(() => {
        if (ticket === epoch)
          stopListening(
            "Local listening limit reached. Start again if needed.",
            false,
          );
      }, 45000);
      status.textContent = "Listening on this device only. No cloud fallback.";
    } catch {
      if (ticket === epoch)
        stopListening(
          "Local transcription is unavailable. Nothing is sent to a server.",
        );
    }
  });
  return { stop: stopListening };
}

export async function registerOffline(status, browser = globalThis) {
  if (!status || browser.window?.webkit?.messageHandlers?.confirmedCaption)
    return;
  if (!browser.isSecureContext || !browser.navigator?.serviceWorker) {
    status.textContent =
      "Installable offline mode needs localhost or HTTPS and service worker support.";
    return;
  }
  try {
    status.textContent = "Preparing offline files…";
    const registration = await browser.navigator.serviceWorker.register(
      "/web/voiceback-sw.js",
      { scope: "/" },
    );
    const target =
      registration.installing || registration.waiting || registration.active;
    if (!target) throw Error("Worker unavailable");
    const show = () => {
      if (target.state === "activated")
        status.textContent =
          "Offline files ready. Use your browser’s Install or Add to Home Screen option.";
      else if (target.state === "redundant")
        status.textContent =
          "Offline setup incomplete. Run the local model setup and reload.";
    };
    target.addEventListener("statechange", show);
    show();
    return registration;
  } catch {
    status.textContent =
      "Offline setup unavailable. Start Voiceback over localhost or HTTPS.";
  }
}
