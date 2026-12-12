import { mountVault } from "./vault.js";
import { mountSignals } from "./signals.js";
import { mountBoard } from "./board.js";
import { glasses, nextGlassesFrame } from "./glasses.js";
import { Conversation, Dictionary, features, sign, labelKey } from "./core.js";
const el = (id) => document.getElementById(id);
const session = new Conversation();
const signals = mountSignals();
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
let expiryTimer;
function offer(labels, focus = false) {
  const duration = Number(el("reviewTime").value) || Infinity;
  session.offer(labels, duration);
  clearTimeout(expiryTimer);
  if (Number.isFinite(duration)) expiryTimer = setTimeout(() => {
    if (session.expire()) { render(); status("Review expired. Prepare the phrase again."); }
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
    if (answer !== true) throw Error("Display did not acknowledge the request.");
    if (action === "clear") lensMayContainText = false;
    el("delivery").textContent = {show:"Glasses accepted the caption.", clear:"Glasses accepted the clear request.",connect:"Display connected."}[action];
  } catch {
    if (ticket !== deliveryEpoch) return;
    el("delivery").textContent = action === "clear" ? "Phone cleared. Lens clear unverified; reconnect and press Clear caption again." :
      "Glasses unavailable or busy. Connect the display, then prepare and confirm again.";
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
  void sendToLens("show", session.caption);
  if (!el("speak").checked) return;
  const synth = window.speechSynthesis;
  const voice = synth
    ?.getVoices()
    .find((v) => v.localService && v.lang.startsWith("en"));
  if (!voice) {
    status("No local English voice available. Caption shown.");
    return;
  }
  const utterance = new SpeechSynthesisUtterance(session.caption);
  utterance.voice = voice;
  synth.cancel();
  synth.speak(utterance);
}
let useGlasses = false,
  lastGlassesFrame = 0;
el("sourceLabel").hidden = !glasses;
el("source").onchange = () => stop();
function stop() {
  signals.reset();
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
      const { FilesetResolver, FaceLandmarker, HandLandmarker } = await import(
        "/assets/vision.mjs"
      );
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
          numHands: 1,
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
      const hands = models.hand.detectForVideo(v, now).landmarks;
      const f = features(faces[0], hands[0], v.videoWidth || v.naturalWidth || v.width, v.videoHeight || v.naturalHeight || v.height);
      signals.observe(faces.length === 1 ? f : null);
      if (faces.length > 1) {
        capture = null;
        session.clear();
        render();
        status("Multiple faces. Capture cancelled.");
      } else if (capture) {
        if (f) capture.frames.push(f);
        if (now - capture.start >= 1600) finish();
      } else if (session.pending.length) {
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
function changedModel() { resetMetrics(); renderPhrases(); }
function renderPhrases() {
  el("restCount").textContent = model.rests.length + " rest / non-phrase take(s)";
  const list = el("phraseList");
  list.replaceChildren();
  for (const item of model.list()) {
    const row = document.createElement("li");
    row.append(document.createTextNode(item.label + " · " + item.count + " take(s) "));
    const button = (text, action) => {
      const b=document.createElement("button");
      b.textContent=text; b.setAttribute("aria-label",text+" "+item.label);
      b.onclick=action; row.append(b);
    };
    button("Delete", () => {
      capture=null; session.clear(); model.delete(item.label); changedModel(); render();
      status("Deleted "+item.label+".");
    });
    button("Re-record", () => begin("replace", item.label));
    list.append(row);
  }
  if (!list.children.length) {
    const row=document.createElement("li"); row.textContent="No trained phrases."; list.append(row);
  }
}
function begin(mode, selectedLabel) {
  if (!session.active) {
    status("Start the camera with speaker consent first.");
    return;
  }
  const label = selectedLabel ?? el("label").value.trim();
  if (mode !== "predict" && mode !== "rest" && !label) {
    status("Enter the expected phrase.");
    return;
  }
  if (
    mode === "score" &&
    ([...model.samples].filter(([, v]) => v.length >= 2).length < 3 ||
      model.count(label) < 2)
  ) {
    status("Train three phrases and select an enrolled label.");
    return;
  }
  session.clear();
  render();
  capture = { mode, label, frames: [], start: performance.now() };
  status("Perform the phrase now.");
}
function finish() {
  const { mode, label, frames, start } = capture;
  capture = null;
  try {
    if(mode==="rest"){
      model.trainRest(frames);changedModel();
      status("Saved a non-phrase example. Rest examples can never become captions.");
      return;
    }
    if (mode === "train" || mode === "replace") {
      if (mode === "replace") model.replace(label, frames);
      else model.train(label, frames);
      changedModel();
      status(
        "Saved " +
          model.count(label) +
          " examples of " +
          model.display(label) +
          " in memory.",
      );
      return;
    }
    const t = performance.now(),
      result = model.infer(frames);
    if (mode === "score") {
      trials++;
      if (!result.abstain) {
        covered++;
        if (result.ranked.some((x) => labelKey(x.label) === labelKey(label))) hits++;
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
      offer(result.ranked.map((x) => x.label));
    status(
      (result.abstain
        ? (result.reason==="rest" ? "Uncertain. Rest or non-phrase detected; use manual communication." : "Uncertain. Use manual communication.")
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
el("camera").onclick = start;
el("pause").onclick = stop;
for (const mode of ["train", "predict", "score", "rest"])
  el(mode).onclick = () => begin(mode);
el("clearRest").onclick = () => {capture=null;session.clear();model.clearRest();changedModel();render();status("Deleted rest takes.");};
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
  if (document.hidden) { stop(); lockVault(); }
});
window.addEventListener("pagehide", stop);

mountBoard(phrase => {
  capture = null;
  offer(phrase === null ? [] : [phrase], phrase !== null);
});
el("reviewTime").onchange = () => { if (session.pending.length) offer([...session.pending]); };

renderPhrases();
const lockVault=mountVault({
  snapshot:()=>model.snapshot(),
  restore:snapshot=>{const incoming=Dictionary.fromSnapshot(snapshot);stop();model=incoming;changedModel();},
  forget:()=>{stop();model=new Dictionary();changedModel();}
});
