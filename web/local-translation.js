// Browser-managed on-device text translation; no audio, fetch or remote fallback.
import { translationCode as code } from "./languages.js";
const result = (state, extra = {}) => ({ state, ...extra });

export function createLocalTranslation({ platform = globalThis } = {}) {
  let enabled = false;
  let generation = 0;
  const active = new Map();
  const nativePairs = new Set();
  const native = platform.webkit?.messageHandlers?.localTranslation;
  const nativeStatus = (state) =>
    ({
      missingPacks: "pack-missing",
      unavailable: "unsupported",
      busy: "error",
      failed: "error",
    })[state] ?? state;
  const pending = new Map();

  const pair = (source, target) => {
    const sourceLanguage = code(source);
    const targetLanguage = code(target);
    return sourceLanguage && targetLanguage
      ? { sourceLanguage, targetLanguage }
      : null;
  };
  const keyFor = (options) =>
    options.sourceLanguage + ":" + options.targetLanguage;
  const identity = (options) =>
    options.sourceLanguage === options.targetLanguage;
  const api = () =>
    typeof platform.Translator?.availability === "function" &&
    typeof platform.Translator?.create === "function"
      ? platform.Translator
      : null;

  function setEnabled(value) {
    if ((value === true) === enabled) return;
    enabled = value === true;
    generation++;
    if (enabled) return;
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    for (const translator of active.values()) translator.destroy?.();
    active.clear();
    nativePairs.clear();
  }

  async function status(source, target) {
    if (!enabled) return result("disabled");
    const options = pair(source, target);
    if (!options) return result("unsupported");
    const key = keyFor(options);
    if (identity(options) || active.has(key) || nativePairs.has(key))
      return result("ready");
    if (native) {
      const epoch = generation;
      try {
        const value = await native.postMessage({
          action: "status",
          source: options.sourceLanguage,
          target: options.targetLanguage,
        });
        return result(
          epoch === generation ? nativeStatus(value.state) : "disabled",
        );
      } catch {
        return result(epoch === generation ? "error" : "disabled");
      }
    }
    if (pending.has(key)) return result("pack-downloading");
    const browser = api();
    if (!browser) return result("unsupported");
    const epoch = generation;
    try {
      const state = await browser.availability(options);
      if (epoch !== generation) return result("disabled");
      if (state === "available") return result("ready");
      if (state === "downloadable") return result("pack-missing");
      if (state === "downloading") return result("pack-downloading");
      return result("unsupported");
    } catch {
      return result(epoch === generation ? "error" : "disabled");
    }
  }

  async function activate(browser, options, onProgress) {
    const key = keyFor(options);
    if (pending.has(key)) return result("pack-downloading");
    const controller = new AbortController();
    const epoch = generation;
    pending.set(key, controller);
    try {
      const translator = await browser.create({
        ...options,
        signal: controller.signal,
        ...(typeof onProgress === "function"
          ? {
              monitor(target) {
                target.addEventListener("downloadprogress", ({ loaded }) => {
                  if (epoch === generation && Number.isFinite(loaded)) {
                    onProgress(Math.min(1, Math.max(0, loaded)));
                  }
                });
              },
            }
          : {}),
      });
      if (epoch !== generation) {
        translator.destroy?.();
        return result("disabled");
      }
      active.set(key, translator);
      return result("ready");
    } catch (error) {
      if (epoch !== generation) return result("disabled");
      if (error?.name === "NotSupportedError") return result("unsupported");
      if (error?.name === "NotAllowedError") return result("pack-missing");
      return result("error");
    } finally {
      if (pending.get(key) === controller) pending.delete(key);
    }
  }

  // Call directly from a clearly labeled user action, never on startup or transcript events.
  // Chrome may mask prior installation for a first-use pair; only this method can request a download.
  async function prepare(source, target, onProgress) {
    if (!enabled) return result("disabled");
    const options = pair(source, target);
    if (!options) return result("unsupported");
    if (identity(options) || active.has(keyFor(options)))
      return result("ready");
    if (native) {
      const epoch = generation,
        value = await status(source, target);
      if (epoch === generation && value.state === "ready")
        nativePairs.add(keyFor(options));
      return value;
    }
    const browser = api();
    if (!browser) return result("unsupported");
    if (platform.navigator?.userActivation?.isActive !== true)
      return result("pack-missing");
    return activate(browser, options, onProgress);
  }

  async function translate(text, source, target) {
    if (!enabled) return result("disabled");
    if (typeof text !== "string" || !text.trim()) return result("empty");
    const options = pair(source, target);
    if (!options) return result("unsupported");
    if (identity(options)) return result("ready", { text });
    const key = keyFor(options);
    const epoch = generation;
    if (native && nativePairs.has(key)) {
      try {
        const response = await native.postMessage({
          action: "translate",
          source: options.sourceLanguage,
          target: options.targetLanguage,
          text,
        });
        if (epoch !== generation) return result("disabled");
        return response.state === "ready" && typeof response.text === "string"
          ? result("ready", { text: response.text })
          : result(nativeStatus(response.state));
      } catch {
        return result(epoch === generation ? "error" : "disabled");
      }
    }
    if (!active.has(key)) {
      // Do not even call create() from a transcript event. Only a user action can start a model.
      const availability = await status(source, target);
      if (epoch !== generation) return result("disabled");
      return availability.state === "ready"
        ? result("pack-needs-setup")
        : availability;
    }
    try {
      const translated = await active.get(key).translate(text);
      if (epoch !== generation) return result("disabled");
      return typeof translated === "string" && translated.trim()
        ? result("ready", { text: translated })
        : result("error");
    } catch (error) {
      if (epoch !== generation) return result("disabled");
      return result(
        error?.name === "QuotaExceededError" ? "input-too-long" : "error",
      );
    }
  }

  return { setEnabled, status, prepare, translate };
}
