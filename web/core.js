// Temporal nearest-template classifier. Each frame uses dimensionless local coordinates.
export const FEATURE_COUNT = 14;
const rms2=(a,b)=>a.reduce((s,v,i)=>s+(v-b[i])**2,0)/FEATURE_COUNT;
function checkFrames(frames,min=8,max=180){
  if(!Array.isArray(frames)||frames.length<min||frames.length>max||
    !frames.every(f=>Array.isArray(f)&&f.length===FEATURE_COUNT&&f.every(Number.isFinite)))
    throw Error("Capture 8–180 valid landmark frames.");
  return frames;
}
const thin=frames=>frames.filter((_,i)=>i % Math.ceil(frames.length/60)===0||i===frames.length-1);
export function trimMotion(frames){
  checkFrames(frames);
  const active=[];
  for(let i=3;i<frames.length;i++)
    if(rms2(frames[i],frames[i-3])>=0.010**2)active.push(i);
  if(active.length<2 || active.at(-1)-active[0]<2)return [];
  return thin(frames.slice(Math.max(0,active[0]-4),Math.min(frames.length,active.at(-1)+2)));
}
function prepare(frames){
  const clipped=trimMotion(frames);
  if(clipped.length<5)throw Error("Not enough motion. Repeat the phrase or use manual communication.");
  return clipped;
}
export function dtw(a,b) {
  const n=a.length,m=b.length;
  if(!n||!m)return Infinity;
  let old=new Float64Array(m+1).fill(Infinity),oldLen=new Float64Array(m+1);
  old[0]=0;
  const band=Math.max(3, Math.ceil(m*0.25));
  for(let i=1;i<=n;i++){
    const row=new Float64Array(m+1).fill(Infinity),len=new Float64Array(m+1);
    const center=Math.round((i-1)*(m-1)/Math.max(1,n-1))+1;
    for(let j=Math.max(1,center-band);j<=Math.min(m,center+band);j++){
      const up=old[j],left=row[j-1],diag=old[j-1];
      let prior=diag,count=oldLen[j-1];
      if(up<prior){prior=up;count=oldLen[j];}
      if(left<prior){prior=left;count=len[j-1];}
      row[j]=prior+rms2(a[i-1],b[j-1]);len[j]=count+1;
    }
    old=row;oldLen=len;
  }
  return Math.sqrt(old[m]/Math.max(1,oldLen[m]));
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
  rests = [];
  count(label) { return this.samples.get(labelKey(label))?.length ?? 0; }
  display(label) { return this.labels.get(labelKey(label)); }
  snapshot() { return {schema:4, rests:this.rests, phrases:[...this.labels].map(([key,label])=>({label,takes:this.samples.get(key)}))}; }
  static fromSnapshot(data) {
    if(data?.schema!==4 || !Array.isArray(data.phrases) || data.phrases.length>100) throw Error("Unsupported model.");
    const dictionary=new Dictionary();
    for(const {label,takes} of data.phrases){
      const cleaned=displayLabel(label),key=labelKey(cleaned);
      if(dictionary.samples.has(key)||!Array.isArray(takes)||!takes.length||takes.length>30)throw Error("Invalid model.");
      dictionary.labels.set(key,cleaned);
      dictionary.samples.set(key,takes.map(t=>checkFrames(t,5,61)));
    }
    if(!Array.isArray(data.rests)||data.rests.length>30)throw Error("Invalid rest takes.");
    dictionary.rests=data.rests.map(t=>checkFrames(t,5,61));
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
    const sample = prepare(frames); // Validate before replacing any saved take.
    this.samples.set(key, [sample]);
  }
  train(label, frames) {
    const text = displayLabel(label), key = labelKey(text);
    const sample = prepare(frames);
    if(!this.samples.has(key) && this.samples.size>=100) throw Error("Phrase limit reached.");
    if(this.count(label)>=30) throw Error("Take limit reached. Re-record to replace old takes.");
    if (!this.labels.has(key)) this.labels.set(key, text);
    this.samples.set(key, [...(this.samples.get(key) || []), sample]);
  }
  trainRest(frames) {
    if(this.rests.length>=30)throw Error("Rest take limit reached.");
    const clipped=trimMotion(frames);
    this.rests.push(clipped.length>=5?clipped:thin(frames));
  }
  clearRest(){this.rests=[];}
  infer(frames) {
    const seq=trimMotion(frames);
    if(seq.length<5)return {ranked:[],abstain:true,similarity:0,reason:"rest"};
    const ranked = [...this.samples]
      .filter(([, v]) => v.length >= 2)
      .map(([label, v]) => ({
        label: this.labels.get(label),
        d: Math.min(...v.map((x) => dtw(x, seq))),
      }))
      .sort((a, b) => a.d - b.d);
    const first = ranked[0],
      second = ranked[1];
    const negative=this.rests.length>=2?Math.min(...this.rests.map(t=>dtw(t,seq))):Infinity;
    if(negative<=0.145 && (!first||negative<=first.d+0.012))
      return {ranked:[],abstain:true,similarity:0,reason:"rest"};
    const abstain = !second || first.d > 0.145 || second.d - first.d < 0.012;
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
export function features(face, hand, width=1, height=1) {
  if ((!face && !hand) || !Number.isFinite(width) || !Number.isFinite(height) || width<=0 || height<=0) return null;
  const aspect=width/height;
  const vec=(p,q)=>[(p.x-q.x)*aspect,p.y-q.y,((p.z??0)-(q.z??0))*aspect];
  const length=v=>Math.hypot(...v);
  const plane=(p,q)=>Math.hypot(...vec(p,q).slice(0,2));
  const fs=face?Math.max(plane(face[33],face[263]),0.001):1;
  const hs=hand?Math.max(plane(hand[0],hand[9]),0.001):1;
  const relative=face&&hand?vec(hand[0],face[1]).slice(0,2).map(x=>Math.max(-4,Math.min(4,x/fs))/4):[0,0];
  let palm=[0,0,0];
  if(hand){
    const [a,b,c]=vec(hand[5],hand[0]),[d,e,f]=vec(hand[17],hand[0]);
    const normal=[b*f-c*e,c*d-a*f,a*e-b*d], n=length(normal);
    if(n>1e-6)palm=normal.map(x=>x/n);
  }
  const ratio=(p,a,b,scale)=>p?plane(p[a],p[b])/scale:0;
  const features=[
    ratio(face,13,14,fs),ratio(face,61,291,fs),ratio(face,0,17,fs),face?1:0,
    ...[4,8,12,20].map(i=>ratio(hand,0,i,hs)),
    ...relative,...palm,hand?1:0
  ];
  return features.every(Number.isFinite)?features:null;
}
export function sign(h) {
  if (!h) return "";
  const up = (tip) => h[tip].y + 0.025 < h[tip - 2].y;
  if (up(16) || up(20)) return "";
  if (up(8)) return up(12) ? "two" : "one";
  if (!up(12) && h[4].y > h[2].y + 0.055 && h[4].y > h[0].y) return "reject";
  return "";
}
