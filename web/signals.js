import { feelings, mountDiary } from "./diary.js";
// Phone-only state; this module has no caption, storage or network sink.
export function bpmFromHrs(bytes) {
  if (
    !Array.isArray(bytes) ||
    bytes.length < 2 ||
    bytes.length > 64 ||
    bytes.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
  )
    return null;
  const flags = bytes[0],
    wide = Boolean(flags & 1),
    contact = flags & 6;
  if (flags & 224 || contact === 4 || contact === 2) return null;
  const base = (wide ? 3 : 2) + (flags & 8 ? 2 : 0);
  if (
    bytes.length < base ||
    (flags & 16
      ? bytes.length - base < 2 || (bytes.length - base) % 2 !== 0
      : bytes.length !== base)
  )
    return null;
  const bpm = bytes[1] + (wide ? bytes[2] * 256 : 0);
  return bpm > 0 ? bpm : null;
}
export class Signals {
  enabled = false;
  sample = null;
  newest = -Infinity;
  feeling = null;
  lip = null;
  reset() {
    this.enable(false);
    this.feeling = null;
    this.lip = null;
  }
  enable(value) {
    this.enabled = value;
    this.sample = null;
    this.newest = -Infinity;
  }
  ingest(bytes, time, source, now) {
    if (
      !this.enabled ||
      !Number.isFinite(time) ||
      time > now ||
      now - time >= 10000 ||
      time <= this.newest
    )
      return;
    this.newest = time;
    const bpm = bpmFromHrs(bytes);
    this.sample = bpm === null ? null : { bpm, time, source };
  }
  check(value, now) {
    this.feeling = feelings.includes(value) ? { value, time: now } : null;
  }
  observe(features, now) {
    if (!features || !features[3]) {
      this.lip = null;
      return;
    }
    const [gap, width] = features;
    if (!Number.isFinite(gap) || !Number.isFinite(width)) {
      this.lip = null;
      return;
    }
    const previous = this.lip;
    const change =
      previous && now - previous.time < 1000
        ? Math.hypot(gap - previous.gap, width - previous.width)
        : null;
    this.lip = {
      gap,
      width,
      time: now,
      label:
        change === null
          ? "Acquiring lip landmarks"
          : change > 0.015
            ? "Lip movement observed"
            : "Lip landmarks steady",
    };
  }
  current(now) {
    if (
      this.sample &&
      (now < this.sample.time || now - this.sample.time >= 10000)
    )
      this.sample = null;
    if (
      this.feeling &&
      (now < this.feeling.time || now - this.feeling.time >= 120000)
    )
      this.feeling = null;
    if (this.lip && (now < this.lip.time || now - this.lip.time >= 1000))
      this.lip = null;
    return { sample: this.sample, feeling: this.feeling, lip: this.lip };
  }
}
export function mountSignals() {
  const state = new Signals(),
    el = (id) => document.getElementById(id);
  const bridge = window.webkit?.messageHandlers?.pulse;
  const action = (name, id) =>
    bridge.postMessage({ action: name, ...(id ? { id } : {}) });
  let token = 0,
    selected = false,
    busy = false,
    scanning = false;
  function refresh() {
    const now = Date.now(),
      data = state.current(now);
    const age = (t) => Math.floor((now - t) / 1000) + " s ago";
    el("pulseValue").textContent = data.sample
      ? data.sample.bpm +
        " BPM · " +
        data.sample.source +
        " · " +
        age(data.sample.time)
      : "";
    el("checkValue").textContent = data.feeling
      ? "Self-reported: " + data.feeling.value + " · " + age(data.feeling.time)
      : "";
    el("lipValue").textContent = data.lip
      ? data.lip.label + " · camera landmarks"
      : "";
  }
  function stopPulse() {
    token++;
    selected = false;
    busy = false;
    scanning = false;
    if (bridge && state.enabled) action("stop").catch(() => {});
    state.enable(false);
    el("pulseOpt").checked = false;
    el("pulseControls").hidden = true;
    el("sensors").replaceChildren();
    el("pulseState").textContent = "";
    refresh();
  }
  const closeDiary = mountDiary(() => state.current(Date.now()).feeling?.value);
  function reset() {
    stopPulse();
    state.reset();
    closeDiary();
    refresh();
  }
  el("pulseOpt").onchange = () => {
    if (!el("pulseOpt").checked) {
      stopPulse();
      return;
    }
    state.enable(true);
    el("pulseControls").hidden = false;
    el("scanPulse").hidden = !bridge;
    el("pulseState").textContent = bridge
      ? "Choose Scan to find a sensor, or try a simulated sample."
      : "Simulator available. Bluetooth sensors require the iPhone companion.";
  };
  el("samplePulse").onclick = () => {
    if (!state.enabled || selected) return;
    const now = Date.now();
    state.ingest([0, 72], now, "Simulated sample", now);
    refresh();
  };
  el("scanPulse").onclick = async () => {
    if (!state.enabled || !bridge) return;
    const ticket = ++token;
    selected = false;
    scanning = true;
    state.enable(true);
    el("sensors").replaceChildren();
    refresh();
    try {
      await action("scan");
      if (ticket === token)
        el("pulseState").textContent =
          "Choose a nearby Heart Rate Service sensor.";
    } catch {
      if (ticket === token) stopPulse();
    }
  };
  async function poll() {
    refresh();
    if (!bridge || !state.enabled || busy || (!scanning && !selected)) return;
    const ticket = token;
    busy = true;
    try {
      const result = await action("state");
      if (ticket !== token) return;
      if (!selected) {
        const parent = el("sensors");
        for (const device of result.devices) {
          if ([...parent.children].some((b) => b.dataset.id === device.id))
            continue;
          const b = document.createElement("button");
          b.textContent = device.name;
          b.dataset.id = device.id;
          b.onclick = async () => {
            if (ticket !== token || selected) return;
            selected = true;
            scanning = false;
            state.enable(true);
            parent.replaceChildren();
            refresh();
            try {
              await action("select", device.id);
              if (ticket === token)
                el("pulseState").textContent =
                  "Selected sensor: " + device.name;
            } catch {
              if (ticket === token) stopPulse();
            }
          };
          parent.append(b);
        }
        if (!result.scanning) {
          scanning = false;
          if (!result.devices.length)
            el("pulseState").textContent = "No sensors found. Scan again.";
        }
      } else if (result.sample) {
        state.ingest(
          result.sample.bytes,
          result.sample.time,
          "Bluetooth HRS sensor",
          Date.now(),
        );
        refresh();
      }
    } catch {
      if (ticket === token) stopPulse();
    } finally {
      if (ticket === token) busy = false;
    }
  }
  el("checkButtons").onclick = (e) => {
    if (e.target.tagName === "BUTTON") {
      state.check(e.target.value, Date.now());
      refresh();
    }
  };
  window.addEventListener("voiceback-pulse-lost", () => {
    stopPulse();
    el("pulseState").textContent = "Sensor disconnected or unavailable.";
  });
  setInterval(poll, 250);
  return { reset, observe: (f) => state.observe(f, Date.now()) };
}
