// Experimental frame-quality checks only. This branch never emits a pulse number.
const intervalMs = 85;
const windowMs = 9000;
const maximumSamples = 112;
const minimumSamples = 75;
const targetMs = 6600;

export const ageUnavailable =
  "Age range unavailable: no validated on-device model is installed. No image was analyzed.";
const pulsePending =
  "Camera sample quality checks passed. Pulse is withheld until this camera path is validated against a sensor.";
const pulseWaiting =
  "Camera pulse lab: present one consenting speaker to evaluate sample quality.";

export class CameraPulseQuality {
  samples = [];
  last = -Infinity;
  clear() {
    this.samples.length = 0;
    this.last = -Infinity;
  }
  add(sample) {
    const { time, luma, clipped, x, y, scale } = sample ?? {};
    if (
      ![time, luma, clipped, x, y, scale].every(Number.isFinite) ||
      time < 0 ||
      luma < 0 ||
      luma > 1 ||
      clipped < 0 ||
      clipped > 1 ||
      scale <= 0
    ) {
      this.clear();
      return { state: "unavailable", message: pulseWaiting };
    }
    if (time < this.last || time - this.last > 400) this.clear();
    if (time - this.last < intervalMs) return this.quality();
    this.last = time;
    this.samples.push({ time, luma, clipped, x, y, scale });
    while (
      this.samples.length > maximumSamples ||
      time - this.samples[0].time > windowMs
    )
      this.samples.shift();
    return this.quality();
  }
  quality() {
    const frame = this.samples.at(-1);
    if (!frame) return { state: "unavailable", message: pulseWaiting };
    const low = this.samples.filter(
      (s) => s.luma < 0.07 || s.clipped > 0.16,
    ).length;
    if (low > this.samples.length * 0.14)
      return {
        state: "weak",
        message:
          "Weak camera sample: avoid deep shadow or overexposure. No pulse estimate.",
      };
    if (this.samples.length > 4) {
      const steps = this.samples.slice(1).map((s, i) => {
        const p = this.samples[i];
        return (
          Math.hypot(s.x - p.x, s.y - p.y) / Math.min(s.scale, p.scale) +
          Math.abs(Math.log(s.scale / p.scale))
        );
      });
      const jitter = steps.filter((v) => v > 0.1).length / steps.length;
      const travel = Math.max(
        ...this.samples.map(
          (s) =>
            Math.hypot(s.x - frame.x, s.y - frame.y) /
            Math.min(s.scale, frame.scale),
        ),
      );
      if (jitter > 0.12 || travel > 0.34)
        return {
          state: "weak",
          message:
            "Weak camera sample: keep the camera and speaker still. No pulse estimate.",
        };
      const light = this.samples.map((s) => s.luma).sort((a, b) => a - b);
      if (
        light[Math.floor(light.length * 0.9)] -
          light[Math.floor(light.length * 0.1)] >
        0.11
      )
        return {
          state: "weak",
          message:
            "Weak camera sample: lighting is changing. No pulse estimate.",
        };
    }
    if (
      this.samples.length < minimumSamples ||
      frame.time - this.samples[0].time < targetMs
    )
      return {
        state: "collecting",
        message:
          "Checking camera sample quality. Hold still for several seconds.",
      };
    return { state: "ready", message: pulsePending };
  }
}

// Landmarks are used solely to find and track the tiny forehead sampling patch.
export function foreheadPatch(face, width, height) {
  if (
    !Array.isArray(face) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return null;
  const coord = (i) => {
    const p = face[i];
    return p && Number.isFinite(p.x) && Number.isFinite(p.y)
      ? [p.x * width, p.y * height]
      : null;
  };
  const top = coord(10),
    inner = coord(9),
    left = coord(33),
    right = coord(263);
  if (!top || !inner || !left || !right) return null;
  const scale = Math.hypot(right[0] - left[0], right[1] - left[1]);
  const x = (top[0] + inner[0]) / 2,
    y = (top[1] + inner[1]) / 2;
  const w = scale * 0.48,
    h = Math.min(scale * 0.28, Math.abs(inner[1] - top[1]) * 0.6);
  if (
    scale < 32 ||
    w < 10 ||
    h < 8 ||
    x - w / 2 < 0 ||
    y - h / 2 < 0 ||
    x + w / 2 > width ||
    y + h / 2 > height
  )
    return null;
  return { x, y, scale, w, h };
}

export function summarizePixels(bytes) {
  if (!bytes || bytes.length < 4 || bytes.length % 4) return null;
  let luma = 0,
    clipped = 0;
  const n = bytes.length / 4;
  for (let i = 0; i < bytes.length; i += 4) {
    const r = bytes[i],
      g = bytes[i + 1],
      b = bytes[i + 2];
    luma += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (
      Math.max(r, g, b) >= 251 ||
      Math.max(r, g, b) <= 8 ||
      bytes[i + 3] !== 255
    )
      clipped++;
  }
  return { luma: luma / n, clipped: clipped / n };
}

export function mountLabs({
  cameraToggle,
  cameraStatus,
  ageToggle,
  ageStatus,
}) {
  if (![cameraToggle, cameraStatus, ageToggle, ageStatus].every(Boolean))
    return { observe() {}, reset() {} };
  const monitor = new CameraPulseQuality();
  let canvas,
    ctx,
    next = 0;
  const cameraStatusText = (text) => {
    if (cameraStatus.textContent !== text) cameraStatus.textContent = text;
  };
  function clear() {
    next = 0;
    monitor.clear();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    canvas = ctx = null;
  }
  function reset() {
    clear();
    cameraToggle.checked = ageToggle.checked = false;
    cameraStatusText("");
    ageStatus.textContent = "";
  }
  function observe(frame, face, now) {
    if (!cameraToggle.checked || !Number.isFinite(now) || now < next) return;
    next = now + intervalMs;
    const patch = foreheadPatch(
      face,
      frame?.videoWidth || frame?.naturalWidth || frame?.width,
      frame?.videoHeight || frame?.naturalHeight || frame?.height,
    );
    if (!patch) {
      monitor.clear();
      cameraStatusText(
        "No usable face patch. Move closer and face the camera. No pulse estimate.",
      );
      return;
    }
    try {
      if (!ctx) {
        canvas = cameraToggle.ownerDocument.createElement("canvas");
        canvas.width = canvas.height = 8;
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      }
      const { x, y, w, h, scale } = patch;
      ctx.drawImage(frame, x - w / 2, y - h / 2, w, h, 0, 0, 8, 8);
      const summary = summarizePixels(ctx.getImageData(0, 0, 8, 8).data);
      ctx.clearRect(0, 0, 8, 8);
      cameraStatusText(
        monitor.add(summary && { ...summary, time: now, x, y, scale }).message,
      );
    } catch {
      clear();
      cameraStatusText(
        "Camera samples are unavailable on this device. No pulse estimate.",
      );
    }
  }
  cameraToggle.onchange = () => {
    clear();
    cameraStatusText(cameraToggle.checked ? pulseWaiting : "");
  };
  ageToggle.onchange = () => {
    ageStatus.textContent = ageToggle.checked ? ageUnavailable : "";
  };
  reset();
  return { observe, reset };
}
