import { BODY_MOTIONS, createBodyMovementSession } from "./body-movements.js";
import {
  mountTabs,
  speakLocal,
  mountListening,
  registerOffline,
  mountSwitch,
  mountHelp,
  helpPhrases,
} from "./experience.js";
import { mountLabs } from "./lab-signals.js";
import { createLocalTranslation } from "./local-translation.js";
import { addLanguageOptions } from "./languages.js";
import { mountVault } from "./vault.js";
import { mountSignals } from "./signals.js";
import { mountBoard } from "./board.js";
import { glasses, nextGlassesFrame } from "./glasses.js";
import {
  Conversation,
  Dictionary,
  features,
  sign,
  labelKey,
  trainingQuality,
} from "./core.js";
const el = (id) => document.getElementById(id);
const session = new Conversation();
const signals = mountSignals();
for (const id of [
  "captionLanguage",
  "phraseLocale",
  "listenerLanguage",
  "translationLanguage",
])
  addLanguageOptions(el(id));
el("translationLanguage").value = "hi-IN";
mountTabs(el("experienceTabs"));
mountSwitch({
  toggle: el("switchMode"),
  next: el("switchNext"),
  choices: el("choices"),
  reject: el("reject"),
});
const labs = mountLabs({
  cameraToggle: el("cameraPulseOpt"),
  cameraStatus: el("cameraPulseStatus"),
  ageToggle: el("ageOpt"),
  ageStatus: el("ageStatus"),
});
const listener = mountListening({
  language: el("listenerLanguage"),
  start: el("listenStart"),
  stop: el("listenStop"),
  output: el("listenerText"),
  status: el("listenerStatus"),
});
const translator = createLocalTranslation();
const translationMessage = (state) =>
  ({
    ready: "Local translation ready.",
    unsupported: "Translation is unavailable for this pair or on this device.",
    disabled: "Local translation off.",
    "pack-missing":
      "Prepare the selected pair or install its system language pack.",
    "pack-needs-setup": "Prepare this pair first.",
    "pack-downloading": "Preparing the selected language pair.",
    empty: "No transcript to translate.",
    "input-too-long": "Transcript is too long for this model.",
    error: "Local translation failed. Original stays visible.",
  })[state];
let translationRevision = 0;
function translationOpt() {
  translationRevision++;
  const enabled = el("translationOpt").checked;
  translator.setEnabled(enabled);
  el("translationPrepare").disabled = el("translationRun").disabled = !enabled;
  el("translatedText").textContent = "";
  el("translationStatus").textContent = enabled
    ? "Prepare a supported local pair. No cloud fallback."
    : "";
}
el("translationOpt").onchange = translationOpt;
for (const id of ["listenerLanguage", "translationLanguage"])
  el(id).addEventListener("change", () => {
    translationRevision++;
    el("translatedText").textContent = "";
    el("translationStatus").textContent = "";
  });
function pair() {
  return [el("listenerLanguage").value, el("translationLanguage").value];
}
el("translationPrepare").onclick = async () => {
  const ticket = ++translationRevision;
  const found = await translator.prepare(...pair(), (progress) => {
    if (ticket === translationRevision)
      el("translationStatus").textContent =
        "Preparing " + Math.round(progress * 100) + "%.";
  });
  if (ticket === translationRevision)
    el("translationStatus").textContent = translationMessage(found.state);
};
async function translateTranscript() {
  if (!el("translationOpt").checked) return;
  const ticket = ++translationRevision,
    [source, target] = pair(),
    original = el("listenerText").textContent;
  const translated = await translator.translate(original, source, target);
  if (
    ticket !== translationRevision ||
    original !== el("listenerText").textContent
  )
    return;
  el("translationStatus").textContent = translationMessage(translated.state);
  el("translatedText").lang = target;
  el("translatedText").textContent = translated.text ?? "";
}
el("translationRun").onclick = translateTranscript;
new MutationObserver(() => {
  void translateTranscript();
}).observe(el("listenerText"), { childList: true });
mountHelp(el("needHelp"), () => {
  capture = null;
  const code = el("captionLanguage").value;
  offer(
    [helpPhrases[code] || helpPhrases["en-US"]],
    true,
    helpPhrases[code] ? code : "en-US",
  );
});
el("offlineInstall").hidden = Boolean(
  window.webkit?.messageHandlers?.confirmedCaption,
);
el("offlineInstall").onclick = () => registerOffline(el("offlineStatus"));
let model = new Dictionary(),
  stream,
  generation = 0,
  capture,
  models,
  lastFrame = -1,
  trials = 0,
  hits = 0,
  covered = 0;
const status = (message) => (el("status").textContent = message);
let expiryTimer,
  reviewLanguage = "en-US";
function offer(labels, focus = false, language = el("captionLanguage").value) {
  reviewLanguage = language;
  const duration = Number(el("reviewTime").value) || Infinity;
  session.offer(labels, duration);
  clearTimeout(expiryTimer);
  if (Number.isFinite(duration))
    expiryTimer = setTimeout(() => {
      if (session.expire()) {
        render();
        status("Review expired. Prepare the phrase again.");
      }
    }, duration + 1);
  render();
  if (focus) el("choices").querySelector("button")?.focus();
}
function render() {
  const box = el("choices");
  box.replaceChildren();
  session.pending.forEach((label, i) => {
    const b = document.createElement("button");
    b.textContent = "Confirm " + (i + 1) + " · " + label;
    b.dir = "auto";
    b.onclick = () => {
      const accepted = session.confirm(i);
      render();
      if (accepted) publish();
      else status("Review expired. Prepare the phrase again.");
    };
    box.append(b);
  });
  el("caption").textContent = session.caption;
}
let deliveryEpoch = 0;
let lensMayContainText = false;
const lens = () => window.webkit?.messageHandlers?.confirmedCaption;
async function sendToLens(action, phrase = "") {
  const bridge = lens();
  if (!bridge) return;
  const ticket = ++deliveryEpoch;
  if (action === "show") lensMayContainText = true;
  try {
    const answer = await bridge.postMessage({ action, phrase });
    if (ticket !== deliveryEpoch) return;
    if (answer !== true)
      throw Error("Display did not acknowledge the request.");
    if (action === "clear") lensMayContainText = false;
    el("delivery").textContent = {
      show: "Glasses accepted the caption.",
      clear: "Glasses accepted the clear request.",
      connect: "Display connected.",
    }[action];
  } catch {
    if (ticket !== deliveryEpoch) return;
    el("delivery").textContent =
      action === "clear"
        ? "Phone cleared. Lens clear unverified; reconnect and press Clear caption again."
        : "Glasses unavailable or busy. Connect the display, then prepare and confirm again.";
  }
}
el("connectLens").hidden = !lens();
el("connectLens").onclick = () => sendToLens("connect");
function eraseCaption(forceLens = false) {
  session.caption = "";
  window.speechSynthesis?.cancel();
  if (forceLens || lensMayContainText) void sendToLens("clear");
  render();
}
el("erase").onclick = () => eraseCaption(true);
function publish() {
  el("caption").lang = reviewLanguage;
  void sendToLens("show", session.caption);
  if (!el("speak").checked) return;
  if (!speakLocal(session.caption, reviewLanguage))
    status("No installed local voice for this language. Caption shown.");
}
let useGlasses = false,
  lastGlassesFrame = 0;
el("sourceLabel").hidden = !glasses;
el("source").onchange = () => stop();
const body = createBodyMovementSession();
let pose,
  bodyCapture = null,
  bodyEpoch = 0;
const bodyStatus = (text) => (el("bodyStatus").textContent = text);
const bodyMappings = new Map();
for (const [id, name] of Object.entries(BODY_MOTIONS)) {
  el("bodyMotion").add(new Option(name, id));
  const row = document.createElement("label"),
    checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  checkbox.onchange = () => body.setMotionEnabled(id, checkbox.checked);
  row.append(checkbox, document.createTextNode(name));
  el("bodyToggles").append(row);
}
el("bodyMotion").onchange = () => {
  el("bodyPhrase").value = bodyMappings.get(el("bodyMotion").value) ?? "";
};
function stopBody() {
  bodyEpoch++;
  bodyCapture = null;
  body.cancel();
  pose?.close?.();
  pose = null;
}
el("bodyOpt").onchange = () => {
  const enabled = el("bodyOpt").checked;
  body.setEnabled(enabled);
  el("bodyControls").hidden = !enabled;
  if (!enabled) stopBody();
  bodyStatus(
    enabled
      ? "Opted in. No pose analysis until you start a capture."
      : "Body movement capture off.",
  );
};
el("bodyClear").onclick = () => {
  stopBody();
  body.clear();
  bodyMappings.clear();
  el("bodyPhrase").value = "";
  el("bodyToggles")
    .querySelectorAll("input")
    .forEach((input) => (input.checked = true));
  el("bodyOpt").checked = false;
  el("bodyOpt").onchange();
  el("bodyMetrics").textContent = "";
};
el("bodyMap").onclick = () => {
  const m = el("bodyMotion").value,
    text = el("bodyPhrase").value.trim();
  if (body.setMapping(m, text)) {
    if (text) bodyMappings.set(m, text);
    else bodyMappings.delete(m);
    bodyStatus(
      text ? "Personal meaning saved for this session." : "Mapping removed.",
    );
  }
};
async function captureBody(train) {
  if (!session.active || !el("bodyOpt").checked || bodyCapture) {
    bodyStatus("Enable body movement and start the camera first.");
    return;
  }
  const ticket = ++bodyEpoch;
  try {
    if (!pose) {
      const { FilesetResolver, PoseLandmarker } =
        await import("/assets/vision.mjs");
      const files = await FilesetResolver.forVisionTasks("/assets/wasm");
      const model = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/assets/pose_landmarker_lite.task" },
        runningMode: "VIDEO",
        numPoses: 2,
      });
      if (ticket !== bodyEpoch || !session.active) {
        model.close();
        return;
      }
      pose = model;
    }
    if (ticket !== bodyEpoch || !body.start()) return;
    capture = null;
    session.clear();
    render();
    bodyCapture = {
      start: performance.now(),
      last: -Infinity,
      trainMotion: train ? el("bodyMotion").value : undefined,
    };
    bodyStatus("Begin at rest, then make one movement.");
  } catch {
    if (ticket === bodyEpoch)
      bodyStatus(
        "Local pose model unavailable. Run npm run setup:body, then try again.",
      );
  }
}
el("bodyTrain").onclick = () => captureBody(true);
el("bodyRecognize").onclick = () => captureBody(false);
function observeBody(v, hands, now, facingCount) {
  if (!bodyCapture || !pose || now - bodyCapture.last < 32) return;
  bodyCapture.last = now;
  try {
    const people = pose.detectForVideo(v, now).landmarks;
    if (people.length > 1 || facingCount > 1) {
      body.cancel();
      bodyCapture = null;
      bodyStatus("Multiple people. Capture cancelled.");
      return;
    }
    body.add({ t: now, landmarks: people[0], handLandmarks: hands });
    if (now - bodyCapture.start < 1900) return;
    const cameraAspect =
      (v.videoWidth || v.naturalWidth || v.width) /
      (v.videoHeight || v.naturalHeight || v.height);
    const out = body.finish({
      trainMotion: bodyCapture.trainMotion,
      cameraAspect,
      seated: el("bodySeated").checked,
    });
    bodyCapture = null;
    const m = body.metrics();
    el("bodyMetrics").textContent =
      m.completed +
      " captures · " +
      m.suggested +
      " suggested · " +
      m.abstained +
      " rejected · " +
      m.trained +
      " trained.";
    if (out.state === "suggestion") {
      bodyStatus(
        "Observed " +
          BODY_MOTIONS[out.motion] +
          ". Confirm or reject your assigned phrase.",
      );
      offer([out.text], true);
    } else if (out.state === "trained")
      bodyStatus(
        "Saved training example " +
          out.examples +
          " for " +
          BODY_MOTIONS[out.motion] +
          ".",
      );
    else
      bodyStatus(
        "No clear assigned movement. Try again or use a typed phrase.",
      );
  } catch {
    body.cancel();
    bodyCapture = null;
    bodyStatus(
      "Local pose capture failed. Try again or use manual communication.",
    );
  }
}
function stop() {
  stopBody();
  signals.reset();
  labs.reset();
  listener.stop();
  el("translationOpt").checked = false;
  translationOpt();
  if (useGlasses) glasses.postMessage("stop").catch(() => {});
  useGlasses = false;
  el("preview").hidden = true;
  el("preview").removeAttribute("src");
  generation++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  el("video").srcObject = null;
  capture = null;
  session.pause();
  eraseCaption();
  lastFrame = -1;
  render();
  status("Camera paused.");
}
async function start() {
  stop();
  const token = generation;
  if (!el("consent").checked) {
    status("Speaker consent is required.");
    return;
  }
  try {
    if (!models) {
      const { FilesetResolver, FaceLandmarker, HandLandmarker } =
        await import("/assets/vision.mjs");
      const resolver = await FilesetResolver.forVisionTasks("/assets/wasm");
      const options = (name) => ({
        baseOptions: { modelAssetPath: "/assets/" + name + ".task" },
        runningMode: "VIDEO",
      });
      const face = await FaceLandmarker.createFromOptions(resolver, {
        ...options("face_landmarker"),
        numFaces: 2,
      });
      let hand;
      try {
        hand = await HandLandmarker.createFromOptions(resolver, {
          ...options("hand_landmarker"),
          numHands: el("twoHands").checked ? 2 : 1,
        });
      } catch (e) {
        face.close();
        throw e;
      }
      if (token !== generation) {
        face.close();
        hand.close();
        return;
      }
      models = { face, hand };
    }
    if (token !== generation) return;
    useGlasses = Boolean(glasses && el("source").value === "glasses");
    if (useGlasses) {
      await glasses.postMessage("start");
      lastGlassesFrame = performance.now();
    } else {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: 640, height: 480 },
      });
      if (token !== generation) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      el("video").srcObject = s;
      s.getVideoTracks()[0].onended = stop;
      await el("video").play();
    }
    if (token !== generation) return;
    session.active = true;
    status("Camera active. One speaker in view.");
    requestAnimationFrame(() => tick(token));
  } catch (e) {
    if (token === generation) {
      stop();
      status(
        "Camera unavailable. " +
          e.message +
          " Manual communication is available.",
      );
    }
  }
}
async function tick(token) {
  if (token !== generation || !session.active) return;
  try {
    let v = el("video");
    if (useGlasses) {
      v = await nextGlassesFrame();
      if (token !== generation) return;
      if (v) {
        lastGlassesFrame = performance.now();
        el("preview").src = v.src;
        el("preview").hidden = false;
      } else if (performance.now() - lastGlassesFrame > 3000)
        throw Error("Glasses stopped delivering frames.");
    }
    const now = performance.now();
    if (
      v &&
      (useGlasses || (v.readyState >= 2 && v.currentTime !== lastFrame))
    ) {
      lastFrame = v.currentTime;
      const faces = models.face.detectForVideo(v, now).faceLandmarks;
      const hands = models.hand
        .detectForVideo(v, now)
        .landmarks.slice()
        .sort((a, b) => a[0].x - b[0].x);
      const f = features(
        faces[0],
        hands[0],
        v.videoWidth || v.naturalWidth || v.width,
        v.videoHeight || v.naturalHeight || v.height,
        hands[1],
      );
      labs.observe(v, faces.length === 1 ? faces[0] : null, now);
      const recordingBody = Boolean(bodyCapture);
      observeBody(v, hands, now, faces.length);
      signals.observe(faces.length === 1 ? f : null);
      if (faces.length > 1) {
        capture = null;
        session.clear();
        render();
        status("Multiple faces. Capture cancelled.");
      } else if (capture) {
        capture.seen++;
        if (f) capture.frames.push(f);
        if (now - capture.start >= 1600) finish();
      } else if (session.pending.length && !recordingBody) {
        const before = session.pending.length,
          g = sign(hands[0]);
        const accepted = session.gesture(g, now);
        if (before && !session.pending.length) {
          render();
          if (accepted) publish();
        }
      }
    }
    requestAnimationFrame(() => tick(token));
  } catch (e) {
    if (token === generation) {
      stop();
      status(e.message);
    }
  }
}
function resetMetrics() {
  trials = hits = covered = 0;
  el("metrics").textContent = "";
}
function changedModel() {
  resetMetrics();
  renderPhrases();
}
function renderFavorites() {
  const filter = el("favouriteCategory"),
    previous = filter.value,
    all = model.list().filter((x) => x.favorite);
  filter.replaceChildren(new Option("All categories", ""));
  for (const name of [...new Set(all.map((x) => x.category).filter(Boolean))])
    filter.add(new Option(name, name));
  if ([...filter.options].some((x) => x.value === previous))
    filter.value = previous;
  const box = el("favorites");
  box.replaceChildren();
  for (const item of all.filter(
    (x) => !filter.value || x.category === filter.value,
  )) {
    const b = document.createElement("button");
    b.textContent = item.label;
    b.dir = "auto";
    b.lang = item.language;
    b.onclick = () => {
      capture = null;
      offer([item.label], true, item.language);
    };
    box.append(b);
  }
}
el("favouriteCategory").onchange = renderFavorites;
el("multiPhrase").onchange = () => {
  el("phraseLocaleLabel").hidden = !el("multiPhrase").checked;
  capture = null;
  session.clear();
  render();
};
el("phraseLocale").onchange = () => {
  capture = null;
  session.clear();
  resetMetrics();
  render();
};
el("twoHands").onchange = () => {
  stop();
  models?.face.close?.();
  models?.hand.close?.();
  models = null;
};
function renderPhrases() {
  renderFavorites();
  el("restCount").textContent =
    model.rests.length + " rest / non-phrase take(s)";
  const list = el("phraseList");
  list.replaceChildren();
  for (const item of model.list()) {
    const row = document.createElement("li");
    row.append(
      document.createTextNode(
        item.label + " · " + item.language + " · " + item.count + " take(s) ",
      ),
    );
    const cat = document.createElement("input");
    cat.maxLength = 28;
    cat.value = item.category;
    cat.setAttribute("aria-label", "Category " + item.label);
    cat.onchange = () => {
      model.setMetadata(item.label, item.language, { category: cat.value });
      renderFavorites();
    };
    row.append(cat);
    const fav = document.createElement("input");
    fav.type = "checkbox";
    fav.checked = item.favorite;
    fav.setAttribute("aria-label", "Favourite " + item.label);
    fav.onchange = () => {
      model.setMetadata(item.label, item.language, { favorite: fav.checked });
      renderFavorites();
    };
    row.append(fav);
    const button = (text, action) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.setAttribute("aria-label", text + " " + item.label);
      b.onclick = action;
      row.append(b);
    };
    button("Delete", () => {
      capture = null;
      session.clear();
      model.delete(item.label, item.language);
      changedModel();
      render();
      status("Deleted " + item.label + ".");
    });
    button("Re-record", () => begin("replace", item.label, item.language));
    list.append(row);
  }
  if (!list.children.length) {
    const row = document.createElement("li");
    row.textContent = "No trained phrases.";
    list.append(row);
  }
}
function begin(mode, selectedLabel, selectedLanguage) {
  if (bodyCapture) {
    body.cancel();
    bodyCapture = null;
    bodyStatus("Movement capture cancelled.");
  }
  if (!session.active) {
    status("Start the camera with speaker consent first.");
    return;
  }
  const label = selectedLabel ?? el("label").value.trim();
  const language =
    selectedLanguage ??
    (el("multiPhrase").checked ? el("phraseLocale").value : "en-US");
  if (mode !== "predict" && mode !== "rest" && !label) {
    status("Enter the expected phrase.");
    return;
  }
  if (
    mode === "score" &&
    (model.list().filter((x) => x.language === language && x.count >= 2)
      .length < 3 ||
      model.count(label, language) < 2)
  ) {
    status("Train three phrases and select an enrolled label.");
    return;
  }
  session.clear();
  render();
  capture = {
    mode,
    label,
    language,
    seen: 0,
    frames: [],
    start: performance.now(),
  };
  status("Perform the phrase now.");
}
function finish() {
  const { mode, label, frames, start, language, seen } = capture;
  capture = null;
  try {
    if (mode === "rest") {
      model.trainRest(frames);
      changedModel();
      status(
        "Saved a non-phrase example. Rest examples can never become captions.",
      );
      return;
    }
    if (mode === "train" || mode === "replace") {
      const q = trainingQuality(frames, seen);
      el("trainQuality").textContent =
        "Capture quality " + q.score + "/100 (heuristic). " + q.guidance;
      if (mode === "replace") model.replace(label, frames, language);
      else model.train(label, frames, language);
      changedModel();
      status(
        "Saved " +
          model.count(label, language) +
          " examples of " +
          model.display(label, language) +
          " in memory.",
      );
      return;
    }
    const t = performance.now(),
      result = model.infer(frames, language);
    if (mode === "score") {
      trials++;
      if (!result.abstain) {
        covered++;
        if (result.ranked.some((x) => labelKey(x.label) === labelKey(label)))
          hits++;
      }
      el("metrics").textContent =
        "Held-out top-two including abstentions: " +
        hits +
        "/" +
        trials +
        " · covered " +
        covered +
        "/" +
        trials;
    } else if (!result.abstain)
      offer(
        result.ranked.map((x) => x.label),
        false,
        language,
      );
    status(
      (result.abstain
        ? result.reason === "rest"
          ? "Uncertain. Rest or non-phrase detected; use manual communication."
          : "Uncertain. Use manual communication."
        : "Review candidates.") +
        " Similarity " +
        result.similarity.toFixed(2) +
        " · classifier " +
        (performance.now() - t).toFixed(1) +
        " ms · capture to decision " +
        Math.round(performance.now() - start) +
        " ms.",
    );
    render();
  } catch (e) {
    if (mode === "score") {
      trials++;
      el("metrics").textContent =
        "Held-out top-two including abstentions: " +
        hits +
        "/" +
        trials +
        " · covered " +
        covered +
        "/" +
        trials;
    }
    status(e.message);
  }
}
el("speakRecognize").onclick = () => begin("predict");
el("camera").onclick = start;
el("pause").onclick = stop;
for (const mode of ["train", "predict", "score", "rest"])
  el(mode).onclick = () => begin(mode);
el("clearRest").onclick = () => {
  capture = null;
  session.clear();
  model.clearRest();
  changedModel();
  render();
  status("Deleted rest takes.");
};
el("reject").onclick = () => {
  session.clear();
  render();
};
el("draft").onclick = () => {
  capture = null;
  const label = el("manual").value.trim();
  offer(label ? [label] : [], true);
};
el("consent").onchange = () => {
  if (!el("consent").checked) {
    stop();
    lockVault();
    el("bodyClear").click();
    model = new Dictionary();
    renderPhrases();
    session.caption = "";
    window.speechSynthesis?.cancel();
    el("speak").checked = false;
    trials = hits = covered = 0;
    el("metrics").textContent = "";
    el("manual").value = el("label").value = "";
    render();
    status("Consent withdrawn. Session data cleared.");
  }
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stop();
    lockVault();
  }
});
window.addEventListener("pagehide", stop);

mountBoard((phrase) => {
  capture = null;
  offer(phrase === null ? [] : [phrase], phrase !== null);
});
el("reviewTime").onchange = () => {
  if (session.pending.length)
    offer([...session.pending], false, reviewLanguage);
};

renderPhrases();
const lockVault = mountVault({
  snapshot: () => model.snapshot(),
  restore: (snapshot) => {
    const incoming = Dictionary.fromSnapshot(snapshot);
    stop();
    model = incoming;
    changedModel();
  },
  forget: () => {
    stop();
    model = new Dictionary();
    changedModel();
  },
});
