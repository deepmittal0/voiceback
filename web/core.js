// Temporal nearest-template classifier. Each frame uses dimensionless local coordinates.
const steps = 16;
function normalize(frames) {
  if (
    frames.length < 8 ||
    frames.length > 180 ||
    !frames.every((f) => f.length === 8 && f.every(Number.isFinite))
  )
    throw Error("Capture 8–180 valid landmark frames.");
  return Array.from({ length: steps }, (_, i) => {
    const t = (i * (frames.length - 1)) / (steps - 1),
      a = Math.floor(t),
      b = Math.ceil(t);
    return frames[a].map((x, j) => x + (frames[b][j] - x) * (t - a));
  });
}
function distance(a, b) {
  return Math.sqrt(
    a.reduce(
      (s, f, i) => s + f.reduce((u, x, j) => u + (x - b[i][j]) ** 2, 0),
      0,
    ) /
      (steps * 8),
  );
}
export const labelKey = label => typeof label === "string" ?
  label.normalize("NFKC").toLowerCase().replace(/\s+/gu, "") : "";
function displayLabel(label) {
  const text = typeof label === "string" ? label.trim().replace(/\s+/gu," ") : "";
  if (!text || text.length > 80 || !labelKey(text))
    throw Error("Enter a phrase of 1–80 characters.");
  return text;
}
export class Dictionary {
  samples = new Map();
  labels = new Map();
  count(label) { return this.samples.get(labelKey(label))?.length ?? 0; }
  display(label) { return this.labels.get(labelKey(label)); }
  snapshot() { return {schema:1, phrases:[...this.labels].map(([key,label])=>({label,takes:this.samples.get(key)}))}; }
  static fromSnapshot(data) {
    if(data?.schema!==1 || !Array.isArray(data.phrases) || data.phrases.length>100) throw Error("Unsupported model.");
    const dictionary=new Dictionary();
    for(const {label,takes} of data.phrases){
      const cleaned=displayLabel(label),key=labelKey(cleaned);
      if(dictionary.samples.has(key)||!Array.isArray(takes)||!takes.length||takes.length>30)throw Error("Invalid model.");
      dictionary.labels.set(key,cleaned);
      dictionary.samples.set(key,takes.map(t=>normalize(t)));
    }
    return dictionary;
  }
  list() {
    return [...this.labels].map(([key, label]) => ({label, count:this.samples.get(key).length}));
  }
  delete(label) {
    const key = labelKey(label);
    this.labels.delete(key);
    return this.samples.delete(key);
  }
  replace(label, frames) {
    const key = labelKey(label);
    if (!this.samples.has(key)) throw Error("Phrase no longer exists.");
    const sample = normalize(frames); // Validate before replacing any saved take.
    this.samples.set(key, [sample]);
  }
  train(label, frames) {
    const text = displayLabel(label), key = labelKey(text);
    const sample = normalize(frames);
    if(!this.samples.has(key) && this.samples.size>=100) throw Error("Phrase limit reached.");
    if(this.count(label)>=30) throw Error("Take limit reached. Re-record to replace old takes.");
    if (!this.labels.has(key)) this.labels.set(key, text);
    this.samples.set(key, [...(this.samples.get(key) || []), sample]);
  }
  infer(frames) {
    const seq = normalize(frames);
    const ranked = [...this.samples]
      .filter(([, v]) => v.length >= 2)
      .map(([label, v]) => ({
        label: this.labels.get(label),
        d: Math.min(...v.map((x) => distance(x, seq))),
      }))
      .sort((a, b) => a.d - b.d);
    const first = ranked[0],
      second = ranked[1];
    const abstain = !second || first.d > 0.18 || second.d - first.d < 0.015;
    return {
      ranked: ranked.slice(0, 2),
      abstain,
      similarity: first ? 1 / (1 + first.d) : 0,
    };
  }
}
export class Conversation {
  pending = [];
  caption = "";
  active = false;
  clear() {
    this.pending = [];
    this.armed = false;
    this.last = "";
    this.since = 0;
  }
  offer(labels, duration = Infinity, now = performance.now()) {
    this.clear();
    this.pending = labels.slice(0, 2);
    this.expires = now + duration;
  }
  expire(now = performance.now()) {
    if (!this.pending.length || now < this.expires) return false;
    this.clear();
    return true;
  }
  confirm(index, now = performance.now()) {
    if (this.expire(now)) return false;
    if (!this.pending[index]) return false;
    this.caption = this.pending[index];
    this.clear();
    return true;
  }
  pause() {
    this.active = false;
    this.clear();
  }
  gesture(value, time) {
    if (!this.active || this.expire(time) || !this.pending.length) return false;
    if (!value) {
      this.armed = true;
      this.last = "";
      return;
    }
    if (!this.armed) return;
    const separated = time - this.previousTime > 300;
    this.previousTime = time;
    if (value !== this.last || separated) {
      this.last = value;
      this.since = time;
      return;
    }
    if (time - this.since < 500) return;
    if (value === "reject") this.clear();
    else if (value === "one" || value === "two") return this.confirm(value === "one" ? 0 : 1, time);
    return false;
  }
}
export function features(face, hand) {
  if (!face && !hand) return null;
  const dist = (p, a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
  const ratio = (p, a, b, scale) =>
    p ? dist(p, a, b) / Math.max(scale, 0.001) : 0;
  const fs = face ? dist(face, 33, 263) : 1,
    hs = hand ? dist(hand, 0, 9) : 1;
  return [
    ratio(face, 13, 14, fs),
    ratio(face, 61, 291, fs),
    ratio(face, 0, 17, fs),
    face ? 1 : 0,
    ...[4, 8, 12, 20].map((i) => ratio(hand, 0, i, hs)),
  ];
}
export function sign(h) {
  if (!h) return "";
  const up = (tip) => h[tip].y + 0.025 < h[tip - 2].y;
  if (up(16) || up(20)) return "";
  if (up(8)) return up(12) ? "two" : "one";
  if (!up(12) && h[4].y > h[2].y + 0.055 && h[4].y > h[0].y) return "reject";
  return "";
}
