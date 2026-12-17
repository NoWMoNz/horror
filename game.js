'use strict';
/* =====================================================================
   ตู้ไม้สีขาว — a short two-role horror game
   Timeline (in-game clock):
   07:24 prologue (senior) · 07:30 bell, Gift locked in · 07:45 senior in line
   07:50 footsteps, door opens · ~07:55 head twist · 07:58 door closes
   08:00 anthem · 08:05 eyes in the slit, scream, banging
   08:10 senior hears nothing · 08:25 dismissal · sneak up · 08:28 rescue
   ===================================================================== */
const W = 1280, H = 720;
const $ = id => document.getElementById(id);
const cvs = $('c'), ctx = cvs.getContext('2d');
const wrap = $('wrap');
let K = 1;
function resize() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  wrap.style.width = Math.round(W * s) + 'px';
  wrap.style.height = Math.round(H * s) + 'px';
  wrap.style.fontSize = Math.max(16 * s, 9) + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  K = s * dpr;
  cvs.width = Math.round(W * K); cvs.height = Math.round(H * K);
}
addEventListener('resize', resize); resize();
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');

/* ---------------- utils ---------------- */
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const damp = (v, t, k, dt) => v + (t - v) * (1 - Math.exp(-k * dt));
const R = Math.random;
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill(); }
const NIGHT = [8, 10, 16];
function col(c, sh = 0, a = 1) { return `rgba(${Math.round(lerp(c[0], NIGHT[0], sh))},${Math.round(lerp(c[1], NIGHT[1], sh))},${Math.round(lerp(c[2], NIGHT[2], sh))},${a})`; }
function fmt(m) { const h = Math.floor(m / 60), mm = Math.floor(m % 60); return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }

/* ---------------- engine ---------------- */
const G = { clock: 444, time: 0, scene: null, role: null, frame: 0 };
let DT = 1 / 60;
let waiters = [], tweens = [], hooks = [];
function wait(s) { return new Promise(r => waiters.push({ t: s, r })); }
function until(fn) { return new Promise(r => waiters.push({ fn, r })); }
function tickWaiters(dt) {
  const done = [];
  waiters = waiters.filter(w => {
    if (w.t != null) { w.t -= dt; if (w.t <= 0) { done.push(w.r); return false; } }
    else if (w.fn()) { done.push(w.r); return false; }
    return true;
  });
  done.forEach(r => r());
}
function tween(obj, key, to, dur, ef = ease) {
  tweens = tweens.filter(t => !(t.obj === obj && t.key === key));
  return new Promise(r => tweens.push({ obj, key, from: obj[key], to, dur: Math.max(dur, 1e-4), t: 0, ef, r }));
}
function tickTweens(dt) {
  const done = [];
  tweens = tweens.filter(t => {
    t.t += dt; const k = clamp(t.t / t.dur);
    t.obj[t.key] = lerp(t.from, t.to, t.ef(k));
    if (k >= 1) { done.push(t.r); return false; }
    return true;
  });
  done.forEach(r => r());
}
const clockTo = (m, dur) => tween(G, 'clock', m, dur, t => t);
function setScene(s) { G.scene = s; if (s.enter) s.enter(); }

/* ---------------- input ---------------- */
const input = { hold: false, keys: {}, pressed: {}, click: null, advance: false };
const holdSrc = new Set();
function setHold(s, on) { on ? holdSrc.add(s) : holdSrc.delete(s); input.hold = holdSrc.size > 0; }
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
addEventListener('keydown', e => {
  if (BLOCK.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  input.keys[e.code] = true; input.pressed[e.code] = true;
  if (e.code === 'Space') setHold('space', true);
  if (e.code === 'Space' || e.code === 'Enter') input.advance = true;
});
addEventListener('keyup', e => { input.keys[e.code] = false; if (e.code === 'Space') setHold('space', false); });
addEventListener('blur', () => { holdSrc.clear(); input.hold = false; input.keys = {}; });
function toLogical(e) { const r = cvs.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; }
cvs.addEventListener('pointerdown', e => { input.click = toLogical(e); input.advance = true; setHold('mouse', true); });
addEventListener('pointerup', () => setHold('mouse', false));
addEventListener('pointercancel', () => setHold('mouse', false));
cvs.addEventListener('pointermove', e => { const p = toLogical(e); input.mx = p.x; input.my = p.y; });
cvs.addEventListener('contextmenu', e => e.preventDefault());
const bAct = $('bAct');
bAct.addEventListener('pointerdown', e => { e.preventDefault(); setHold('btn', true); input.advance = true; bAct.classList.add('down'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => bAct.addEventListener(ev, () => { setHold('btn', false); bAct.classList.remove('down'); }));
$('bSkip').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); input.pressed.KeyK = true; });
$('bHand').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); input.pressed.KeyF = true; });
document.querySelectorAll('#dpad .tb').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); input.keys[k] = true; input.pressed[k] = true; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { input.keys[k] = false; }));
});

/* ---------------- images / textures ---------------- */
const IMG = {}, TEX = {};
function loadImg(k, src) { return new Promise(r => { const i = new Image(); i.onload = () => { IMG[k] = i; r(); }; i.onerror = () => r(); i.src = src; }); }
function fallbackFace(g, w, h) {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#b9b6ad'; g.beginPath(); g.ellipse(w / 2, h * .48, w * .36, h * .42, 0, 0, 7); g.fill();
  [w * .32, w * .68].forEach(x => {
    g.fillStyle = '#111'; g.beginPath(); g.ellipse(x, h * .36, 30, 22, 0, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(x, h * .36, 12, 0, 7); g.stroke();
  });
  g.fillStyle = '#120a08'; g.beginPath(); g.ellipse(w / 2, h * .7, w * .22, 26, 0, 0, Math.PI); g.fill();
}
function makeFace() {
  const [c, g] = mk(360, 480);
  if (IMG.g1) { g.filter = 'grayscale(1) contrast(1.45) brightness(0.95)'; g.drawImage(IMG.g1, 220, 40, 360, 480, 0, 0, 360, 480); g.filter = 'none'; }
  else fallbackFace(g, 360, 480);
  const [t, tg] = mk(360, 480); tg.drawImage(c, 0, 0);
  const r = rng(7);
  for (let x = 170; x < 360; x += 4) {
    const k = (x - 170) / 190, off = (r() * .6 + .4) * k * 80;
    g.drawImage(t, x, 150, 4, 330, x, 150 + off * .2, 4, 330 + off);
  }
  g.globalCompositeOperation = 'multiply';
  let gr = g.createLinearGradient(130, 0, 360, 0);
  gr.addColorStop(0, '#fff'); gr.addColorStop(.5, 'rgb(170,140,130)'); gr.addColorStop(1, 'rgb(95,60,55)');
  g.fillStyle = gr; g.fillRect(0, 0, 360, 480);
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(18,6,5,${.15 + r() * .4})`; g.beginPath(); g.ellipse(200 + r() * 150, 170 + r() * 290, 3 + r() * 18, 3 + r() * 14, r() * 3, 0, 7); g.fill(); }
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) { const x = 190 + r() * 160, y = 240 + r() * 140; g.strokeStyle = `rgba(14,4,3,${.5 + r() * .4})`; g.lineWidth = 2 + r() * 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 4 - 2, y + 30 + r() * 100); g.stroke(); }
  g.globalCompositeOperation = 'destination-in';
  g.setTransform(1, 0, 0, 1.3, 180, 230);
  gr = g.createRadialGradient(0, 0, 90, 0, 0, 185);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.75, 'rgba(0,0,0,.92)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(-200, -200, 400, 400);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  return c;
}
function makeEyes() {
  const [c, g] = mk(500, 200);
  if (IMG.g2) { g.filter = 'grayscale(.55) contrast(1.35) brightness(.85)'; g.drawImage(IMG.g2, 180, 110, 250, 100, 0, 0, 500, 200); g.filter = 'none'; }
  else { const [f, fg] = mk(360, 480); fallbackFace(fg, 360, 480); g.drawImage(f, 40, 120, 280, 112, 0, 0, 500, 200); }
  return c;
}
function makeFace3() {
  const [c, g] = mk(400, 218);
  if (IMG.g3) { g.filter = 'grayscale(.4) contrast(1.5) brightness(1.25)'; g.drawImage(IMG.g3, 330, 110, 400, 218, 0, 0, 400, 218); g.filter = 'none'; }
  else { const [f, fg] = mk(360, 480); fallbackFace(fg, 360, 480); g.drawImage(f, 20, 100, 320, 175, 0, 0, 400, 218); }
  return c;
}
function makeEyes3() {
  const [c, g] = mk(460, 150);
  if (IMG.g3) { g.filter = 'grayscale(.3) contrast(1.4) brightness(.95)'; g.drawImage(IMG.g3, 300, 140, 460, 150, 0, 0, 460, 150); g.filter = 'none'; }
  else { const [f, fg] = mk(360, 480); fallbackFace(fg, 360, 480); g.drawImage(f, 30, 120, 300, 100, 0, 0, 460, 150); }
  return c;
}
const GRAIN = [];
for (let f = 0; f < 4; f++) {
  const [c, g] = mk(640, 360); const id = g.createImageData(640, 360); const d = id.data;
  for (let i = 0; i < d.length; i += 4) { const v = R() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 16 + R() * 14; }
  g.putImageData(id, 0, 0); GRAIN.push(c);
}
const VIG = (() => {
  const [c, g] = mk(W, H);
  const gr = g.createRadialGradient(W / 2, H / 2, H * .28, W / 2, H / 2, H * .95);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.92)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H); return c;
})();

/* ---------------- audio ---------------- */
const AU = {
  ok: false, lv: { hb: 0, hbRate: 70, breath: 0, breathRate: .32, birds: 0, anthem: 0, sob: 0 },
  hbT: 0, brT: 0, brIn: false, paT: 0, birdT: 1, anT: 0, anI: 0, sobT: 0, paOn: false,
  init() {
    if (this.ok) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const a = this.a = new C(); this.ok = true;
    this.master = a.createGain(); this.master.gain.value = .9;
    const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5;
    this.master.connect(comp); comp.connect(a.destination);
    this.verb = a.createConvolver(); this.verb.buffer = this.ir(2.8);
    const vg = a.createGain(); vg.gain.value = .55; this.verb.connect(vg); vg.connect(this.master);
    this.dry = a.createGain(); this.dry.connect(this.master);
    this.muf = a.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 18000; this.muf.Q.value = .5;
    this.world = a.createGain(); this.world.connect(this.muf); this.muf.connect(this.master);
    const ws = a.createGain(); ws.gain.value = .22; this.muf.connect(ws); ws.connect(this.verb);
    this.white = this.noise(2, false); this.brown = this.noise(5, true);
    this.ambient();
    this.loadSamples();
  },
  has(k) { return this.ok && this.buf && this.buf[k]; },
  play(k, o = {}) {
    const { vol = 1, bus = 'world', pan = 0, offset = 0, dur = null, rate = 1, verb = 0, t = 0 } = o;
    const A = this.a, b = this.buf[k], t0 = this.now() + t;
    const s = A.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const len = dur != null ? dur : (b.duration - offset) / rate;
    const g = A.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.setValueAtTime(vol, t0 + Math.max(0, len - .06)); g.gain.linearRampToValueAtTime(0, t0 + len);
    s.connect(g); g.connect(this.out(this.bus(bus), pan)); this.send(g, verb);
    s.start(t0, Math.max(0, offset)); s.stop(t0 + len + .05); return s;
  },
  loadSamples() {
    this.buf = {}; const S = window.SFX || {};
    Object.entries(S).forEach(([k, b64]) => {
      try {
        const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        this.a.decodeAudioData(u.buffer, buf => { this.buf[k] = buf; if (k === 'amb') this.startAmb(); }, () => { });
      } catch (e) { }
    });
  },
  startAmb() {
    const a = this.a, s = a.createBufferSource(); s.buffer = this.buf.amb; s.loop = true;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    this.ambG = a.createGain(); this.ambG.gain.value = (this.droneLv || 0) * 1.5;
    s.connect(lp); lp.connect(this.ambG); this.ambG.connect(this.dry); s.start(0, R() * 30);
    this.droneG.gain.setTargetAtTime((this.droneLv || 0) * .35, this.now(), .5);
  },
  riser(lead = 2) { if (this.has('riser')) this.play('riser', { offset: Math.max(0, this.buf.riser.duration - lead), vol: 1.3, bus: 'dry', verb: .3 }); },
  noise(sec, brown) {
    const a = this.a, n = a.sampleRate * sec, b = a.createBuffer(2, n, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let last = 0; for (let i = 0; i < n; i++) { const w = R() * 2 - 1; if (brown) { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
    return b;
  },
  ir(sec) {
    const a = this.a, n = a.sampleRate * sec, b = a.createBuffer(2, n, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    return b;
  },
  now() { return this.a.currentTime; },
  bus(n) { return n === 'dry' ? this.dry : n === 'verb' ? this.verb : this.world; },
  out(dest, pan) {
    if (pan && this.a.createStereoPanner) { const s = this.a.createStereoPanner(); s.pan.value = clamp(pan, -1, 1); s.connect(dest); return s; }
    return dest;
  },
  send(node, amt) { if (amt > 0) { const g = this.a.createGain(); g.gain.value = amt; node.connect(g); g.connect(this.verb); } },
  osc(type, f, o = {}) {
    if (!this.ok) return; const { t = 0, dur = 1, vol = .2, a = .01, f2 = null, bus = 'world', pan = 0, filt = null, q = 1, verb = 0 } = o;
    const A = this.a, t0 = this.now() + t;
    const os = A.createOscillator(); os.type = type; os.frequency.setValueAtTime(f, t0);
    if (f2) os.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = A.createGain(); g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + a); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    let n = os; if (filt) { const fl = A.createBiquadFilter(); fl.type = filt[0]; fl.frequency.value = filt[1]; fl.Q.value = q; os.connect(fl); n = fl; }
    n.connect(g); g.connect(this.out(this.bus(bus), pan)); this.send(g, verb);
    os.start(t0); os.stop(t0 + dur + .05);
  },
  nz(o = {}) {
    if (!this.ok) return; const { t = 0, dur = .3, vol = .3, a = .005, type = 'lowpass', f = 1000, q = 1, f2 = null, bus = 'world', pan = 0, buf = null, verb = 0 } = o;
    const A = this.a, t0 = this.now() + t;
    const s = A.createBufferSource(); s.buffer = buf || this.white;
    const fl = A.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur); fl.Q.value = q;
    const g = A.createGain(); g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(a, dur * .8)); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(this.out(this.bus(bus), pan)); this.send(g, verb);
    s.start(t0, R() * 1.5); s.stop(t0 + dur + .05);
  },
  loopNoise(buf, type, f, q, dest) {
    const a = this.a, s = a.createBufferSource(); s.buffer = buf; s.loop = true;
    const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = a.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(dest); s.start(0, R()); return g;
  },
  ambient() {
    const a = this.a;
    this.droneG = a.createGain(); this.droneG.gain.value = 0;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 2;
    [[46.25, 'sine', .5], [46.9, 'sine', .5], [69.3, 'triangle', .22], [92.5, 'sine', .1], [138.6, 'sine', .05], [207.6, 'sine', .02]].forEach(([f, t, v]) => {
      const o = a.createOscillator(); o.type = t; o.frequency.value = f; const gg = a.createGain(); gg.gain.value = v; o.connect(gg); gg.connect(lp); o.start();
    });
    const lfo = a.createOscillator(); lfo.frequency.value = .07; const lg = a.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    lp.connect(this.droneG); this.droneG.connect(this.dry);
    this.roomG = this.loopNoise(this.brown, 'lowpass', 420, .7, this.world);
    this.tensG = this.loopNoise(this.white, 'bandpass', 5200, 14, this.dry);
    this.fanG = this.loopNoise(this.brown, 'bandpass', 230, 1.1, this.dry);
    // PA "speech" through a megaphone
    const s = a.createBufferSource(); s.buffer = this.white; s.loop = true;
    this.paBP = a.createBiquadFilter(); this.paBP.type = 'bandpass'; this.paBP.frequency.value = 700; this.paBP.Q.value = 3;
    const pk = a.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1800; pk.gain.value = 10; pk.Q.value = 2;
    this.paEnv = a.createGain(); this.paEnv.gain.value = 0;
    this.paG = a.createGain(); this.paG.gain.value = 0;
    s.connect(this.paBP); this.paBP.connect(pk); pk.connect(this.paEnv); this.paEnv.connect(this.paG); this.paG.connect(this.world); s.start();
  },
  set(name, v, tc = .5) {
    if (!this.ok) return;
    if (name === 'drone') { this.droneLv = v; if (this.ambG) { this.ambG.gain.setTargetAtTime(v * 1.5, this.now(), tc); v *= .35; } }
    const m = { drone: this.droneG, room: this.roomG, tens: this.tensG, fan: this.fanG, pa: this.paG }[name];
    if (m) { m.gain.setTargetAtTime(v, this.now(), tc); if (name === 'pa') this.paOn = v > 0; }
    else this.lv[name] = v;
  },
  muffle(f, tc = .3) { if (this.ok) this.muf.frequency.setTargetAtTime(f, this.now(), tc); },
  silence(tc = .15) { ['drone', 'room', 'tens', 'pa', 'fan'].forEach(n => this.set(n, 0, tc)); Object.assign(this.lv, { hb: 0, breath: 0, birds: 0, anthem: 0, sob: 0 }); },
  update(dt) {
    if (!this.ok) return; const L = this.lv;
    if (L.hb > 0) { this.hbT -= dt; if (this.hbT <= 0) { this.hbT = 60 / L.hbRate; this.thump(L.hb); } }
    if (L.breath > 0) { this.brT -= dt; if (this.brT <= 0) { const per = 1 / L.breathRate; this.brIn = !this.brIn; this.brT = per * (this.brIn ? .45 : .55); this.breathe(this.brIn, L.breath, per); } }
    if (this.paOn) { this.paT -= dt; if (this.paT <= 0) { const pause = R() < .13; this.paT = pause ? .35 + R() * .7 : .07 + R() * .15; this.paEnv.gain.setTargetAtTime(pause ? 0 : .35 + R() * .65, this.now(), .02); this.paBP.frequency.setTargetAtTime(480 + R() * 760, this.now(), .03); } }
    if (L.birds > 0) { this.birdT -= dt; if (this.birdT <= 0) { this.birdT = 1.2 + R() * 4; this.bird(L.birds); } }
    if (L.anthem > 0) { this.anT -= dt; if (this.anT <= 0) { this.anT = 1.1; this.chord(L.anthem); } }
    if (L.sob > 0) { this.sobT -= dt; if (this.sobT <= 0) { this.sobT = .9 + R() * .9; this.sob(L.sob); } }
  },
  thump(v) { this.osc('sine', 62, { f2: 38, dur: .2, vol: v * .9, a: .006, bus: 'dry' }); this.osc('sine', 55, { t: .19, f2: 36, dur: .17, vol: v * .55, a: .006, bus: 'dry' }); },
  breathe(inh, v, per) { this.nz({ dur: per * .42, vol: v * .1, a: per * .2, type: 'bandpass', f: inh ? 1250 : 720, q: .9, bus: 'dry' }); },
  bird(v) { const f = 2600 + R() * 1400, pan = R() * 1.6 - .8; for (let i = 0, n = 2 + (R() * 3 | 0); i < n; i++) this.osc('sine', f, { t: i * .11, f2: f * (1.2 + R() * .3), dur: .07, vol: .035 * v, a: .005, pan }); },
  chord(v) {
    const P = [[261.6, 329.6, 392], [220, 277.2, 329.6], [246.9, 293.7, 392], [196, 246.9, 293.7], [261.6, 329.6, 392], [174.6, 220, 261.6], [196, 246.9, 293.7], [261.6, 329.6, 392]];
    const c = P[this.anI++ % P.length];
    c.forEach(f => { this.osc('triangle', f, { dur: 1.15, vol: .03 * v, a: .08, filt: ['lowpass', 900] }); this.osc('sawtooth', f * 1.003, { dur: 1.1, vol: .012 * v, a: .1, filt: ['lowpass', 700] }); });
    this.osc('triangle', c[0] / 2, { dur: 1.1, vol: .03 * v, a: .05 });
  },
  footHeavy(pan = 0, v = .6) {
    if (this.has('heels')) { const on = [.94, 2, 2.8, 4.24, 4.94][R() * 5 | 0]; this.play('heels', { offset: on - .03, dur: .42, vol: v * 1.5, pan, rate: .86 + R() * .08, verb: .12 }); this.osc('sine', 90, { f2: 40, dur: .2, vol: v * .45, a: .004, pan }); return; }
    this.nz({ dur: .04, vol: v * .45, type: 'highpass', f: 1800, pan });
    this.osc('sine', 120, { f2: 42, dur: .24, vol: v, a: .004, pan });
    this.nz({ dur: .2, vol: v * .5, type: 'lowpass', f: 320, pan, verb: .15 });
  },
  footSoft(pan = 0, v = .3) { this.nz({ dur: .09, vol: v * .5, type: 'lowpass', f: 900, pan }); this.osc('sine', 130, { f2: 70, dur: .08, vol: v * .4, pan }); },
  creak(dur = 1.8, vol = .4, bus = 'world') {
    if (!this.ok) return;
    if (this.has('creak')) { this.play('creak', { offset: .15, dur: Math.min(dur + .4, 3.4), vol: vol * 2, bus, verb: .25, rate: dur < 1.2 ? 1.15 : .95 }); return; } const A = this.a, t0 = this.now();
    const o = A.createOscillator(); o.type = 'sawtooth';
    const n = 64, curve = new Float32Array(n); let f = 170;
    for (let i = 0; i < n; i++) { f += (R() - .5) * 46; f = clamp(f, 120, 330); curve[i] = f + i * 1.3; }
    o.frequency.setValueCurveAtTime(curve, t0, dur);
    const am = A.createOscillator(); am.type = 'square'; am.frequency.setValueAtTime(31, t0); am.frequency.linearRampToValueAtTime(17, t0 + dur);
    const amg = A.createGain(); amg.gain.value = .5; const vg = A.createGain(); vg.gain.value = .5; am.connect(amg); amg.connect(vg.gain);
    const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 3;
    const pk = A.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2600; pk.gain.value = 9;
    const g = A.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .12); g.gain.setValueAtTime(vol * .8, t0 + dur * .7); g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(vg); vg.connect(bp); bp.connect(pk); pk.connect(g); g.connect(this.bus(bus)); this.send(g, .3);
    o.start(t0); am.start(t0); o.stop(t0 + dur + .1); am.stop(t0 + dur + .1);
  },
  doorClose(soft) { const v = soft ? .3 : .7; this.osc('sine', 72, { f2: 44, dur: .35, vol: v, a: .005 }); this.nz({ dur: .22, vol: v * .5, type: 'lowpass', f: 500, verb: .2 }); this.nz({ t: .1, dur: .03, vol: v * .35, type: 'highpass', f: 2500 }); },
  bell(v = .35) {
    if (!this.ok) return;
    if (this.has('bell')) { this.play('bell', { vol: v * 1.8, verb: .3 }); return; } const A = this.a, t0 = this.now(), dur = 3.2;
    const o = A.createOscillator(); o.type = 'square'; o.frequency.value = 960;
    const o2 = A.createOscillator(); o2.type = 'square'; o2.frequency.value = 1442;
    const am = A.createOscillator(); am.type = 'square'; am.frequency.value = 23; const amg = A.createGain(); amg.gain.value = .5;
    const vg = A.createGain(); vg.gain.value = .5; am.connect(amg); amg.connect(vg.gain);
    const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.4;
    const g = A.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v * .25, t0 + .03); g.gain.setValueAtTime(v * .25, t0 + dur - .2); g.gain.linearRampToValueAtTime(0, t0 + dur);
    const g2 = A.createGain(); g2.gain.value = .4; o2.connect(g2); g2.connect(vg);
    o.connect(vg); vg.connect(bp); bp.connect(g); g.connect(this.world); this.send(g, .3);
    [o, o2, am].forEach(x => { x.start(t0); x.stop(t0 + dur + .1); });
  },
  bang(v = .7) {
    if (this.has('bang1') && this.has('bang2')) { const a = R() < .55, h = a ? [0, .5, 1] : [0, .26, .5, .76]; this.play(a ? 'bang1' : 'bang2', { offset: h[R() * h.length | 0], dur: a ? .45 : .25, vol: v * 1.5, bus: 'dry', verb: .2, rate: .8 + R() * .15 }); this.osc('sine', 75, { f2: 38, dur: .4, vol: v * .7, a: .004, bus: 'dry' }); return; }
    this.nz({ dur: .36, vol: v * .9, type: 'lowpass', f: 320, bus: 'dry', verb: .2 });
    this.osc('sine', 88, { f2: 38, dur: .45, vol: v, a: .004, bus: 'dry' });
    this.nz({ dur: .15, vol: v * .45, type: 'bandpass', f: 950, q: 4, bus: 'dry' });
    for (let i = 0; i < 4; i++) this.nz({ t: .03 + i * .035 + R() * .02, dur: .03, vol: v * .16, type: 'bandpass', f: 3200, q: 3, bus: 'dry' });
  },
  scream() {
    if (!this.ok) return;
    if (this.has('scream')) { this.play('scream', { vol: 1.3, bus: 'dry', verb: .55 }); return; } const A = this.a, t0 = this.now(), dur = 2;
    const out = A.createGain(); out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(.55, t0 + .06); out.gain.linearRampToValueAtTime(.42, t0 + 1.3); out.gain.linearRampToValueAtTime(0, t0 + dur);
    out.connect(this.dry); this.send(out, .6);
    const forms = [[950, 6, 1], [2400, 8, .6], [3400, 10, .35]].map(([f, q, v]) => { const b = A.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const gg = A.createGain(); gg.gain.value = v * 3; b.connect(gg); gg.connect(out); return b; });
    const vib = A.createOscillator(); vib.frequency.value = 6.5; const vibG = A.createGain(); vibG.gain.value = 38; vib.connect(vibG); vib.start(t0); vib.stop(t0 + dur + .1);
    [1, 1.5].forEach(m => { const o = A.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(760 * m, t0); o.frequency.linearRampToValueAtTime(1080 * m, t0 + .15); o.frequency.linearRampToValueAtTime(880 * m, t0 + dur); vibG.connect(o.frequency); forms.forEach(f => o.connect(f)); o.start(t0); o.stop(t0 + dur + .1); });
    const s = A.createBufferSource(); s.buffer = this.white; const ng = A.createGain(); ng.gain.value = .25; s.connect(ng); forms.forEach(f => ng.connect(f)); s.start(t0); s.stop(t0 + dur);
  },
  stinger(v = .6, which = 'sting1') {
    if (this.has(which)) { this.play(which, { vol: v * 1.25, bus: 'dry', verb: .45 }); this.osc('sine', 55, { f2: 26, dur: 1.8, vol: v * .8, a: .005, bus: 'dry' }); return; }
    [98, 103.8, 207.6, 311, 466, 622, 739].forEach(f => this.osc('sawtooth', f * (1 + (R() - .5) * .012), { dur: 2.8, vol: v * .085, a: .008, bus: 'dry', filt: ['lowpass', 2600], verb: .5 }));
    this.nz({ dur: 1.3, vol: v * .55, type: 'highpass', f: 1400, bus: 'dry', verb: .6 });
    this.osc('sine', 62, { f2: 28, dur: 1.4, vol: v, a: .005, bus: 'dry' });
  },
  neckCrack() {
    if (this.has('bones')) { this.play('bones', { vol: 1.6, bus: 'dry', verb: .15, rate: .9 }); return; } let t = 0; for (let i = 0; i < 9; i++) { t += .07 + R() * .2; this.nz({ t, dur: .025, vol: .45, type: 'highpass', f: 1600, bus: 'dry' }); this.osc('sine', 320, { t, f2: 110, dur: .05, vol: .12, bus: 'dry' }); } },
  gasp() { this.nz({ dur: .5, vol: .45, a: .05, type: 'bandpass', f: 1500, q: 1.2, bus: 'dry' }); this.nz({ dur: .4, vol: .2, a: .05, type: 'bandpass', f: 2700, q: 2, bus: 'dry' }); },
  keyTurn() { [0, .22].forEach((t, i) => { this.nz({ t, dur: .035, vol: .32, type: 'highpass', f: 3000 }); this.osc('square', i ? 1600 : 2300, { t, dur: .03, vol: .05 }); }); },
  cough(pan = 0) { [0, .24].forEach(t => { this.nz({ t, dur: .14, vol: .28, a: .01, type: 'bandpass', f: 430, q: 1.4, pan }); this.osc('sawtooth', 170, { t, dur: .1, vol: .03, pan, filt: ['lowpass', 600] }); }); },
  alert() { this.osc('sawtooth', 233, { dur: .6, vol: .09, bus: 'dry', filt: ['lowpass', 1500] }); this.osc('sawtooth', 247, { dur: .6, vol: .09, bus: 'dry', filt: ['lowpass', 1500] }); this.osc('sine', 70, { f2: 40, dur: .4, vol: .5, bus: 'dry' }); },
  whoosh() { this.nz({ dur: .8, vol: .28, a: .35, type: 'bandpass', f: 250, f2: 2400, q: 1.6, bus: 'dry', verb: .5 }); },
  sob(v) { for (let i = 0; i < 3; i++) { this.nz({ t: i * .2, dur: .17, vol: v * .25, a: .03, type: 'bandpass', f: 950 + R() * 300, q: 3, bus: 'dry' }); this.osc('triangle', 430 - i * 25, { t: i * .2, f2: 340, dur: .17, vol: v * .05, bus: 'dry', filt: ['bandpass', 900], q: 2 }); } },
  click() { this.nz({ dur: .03, vol: .25, type: 'highpass', f: 2600 }); }
};

/* ---------------- UI helpers ---------------- */
const ROLES = {
  gift: { name: 'กิ๊ฟ', acc: '#8fd3d1', tag: 'รุ่นน้อง · ผู้ที่ซ่อนอยู่ในตู้' },
  senior: { name: 'พี่ (คุณ)', acc: '#e6b46e', tag: 'รุ่นพี่ · ผู้ถือกุญแจตู้' }
};
const SPEAKER = { 'กิ๊ฟ': '#8fd3d1', 'กิ๊ฟ (ในตู้)': '#8fd3d1', 'พี่ (คุณ)': '#e6b46e', 'มิ้นท์': '#c7a6e0', 'อาจารย์เวร': '#ff7a66' };
function showHUD(on) { $('hud').classList.toggle('hidden', !on); }
const seg = (window.Intl && Intl.Segmenter) ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;
const graphemes = s => seg ? [...seg.segment(s)].map(x => x.segment) : Array.from(s);
async function say(name, text, o = {}) {
  const d = $('dialog'), tx = $('dlgText'), nm = $('dlgName');
  d.classList.remove('hidden', 'ready'); d.classList.toggle('narr', !name);
  nm.textContent = name || ''; nm.style.color = SPEAKER[name] || '#ddd';
  const g = graphemes(text); let shown = 0, last = -1;
  input.advance = false;
  await until(() => {
    shown += (o.speed || 34) * DT;
    if (input.advance) { shown = g.length; input.advance = false; }
    const n = Math.min(g.length, Math.floor(shown));
    if (n !== last) { tx.textContent = g.slice(0, n).join(''); last = n; }
    return n >= g.length;
  });
  d.classList.add('ready');
  await until(() => { if (input.advance) { input.advance = false; return true; } return false; });
  d.classList.remove('ready');
}
function hideDialog() { $('dialog').classList.add('hidden'); }
function thought(text, dur = 3.4, cls = '') {
  const d = document.createElement('div'); d.className = 'th ' + cls; d.innerHTML = text;
  $('thoughts').appendChild(d);
  requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('in')));
  wait(dur).then(() => { d.classList.remove('in'); d.classList.add('out'); setTimeout(() => d.remove(), 1000); });
  return wait(dur);
}
function clearThoughts() { $('thoughts').innerHTML = ''; }
let capTimer = 0;
function caption(text, dur = 3) { const c = $('caption'); c.textContent = '[ ' + text + ' ]'; c.classList.add('in'); const id = ++capTimer; wait(dur).then(() => { if (id === capTimer) c.classList.remove('in'); }); }
function prompt(html, urgent = false) {
  const p = $('prompt');
  if (!html) { p.classList.add('hidden'); return; }
  p.innerHTML = html; p.classList.toggle('urgent', urgent); p.classList.remove('hidden');
}
function meter(label, v) {
  const m = $('meter');
  if (label === null) { m.classList.add('hidden'); return; }
  if (label) $('meterLbl').textContent = label;
  m.classList.remove('hidden'); $('meterFill').style.width = (clamp(v) * 100).toFixed(1) + '%';
}
function fadeTo(a, d) { const f = $('fade'); f.style.transition = `opacity ${d}s ease`; f.style.opacity = a; return wait(d); }
function touchMode(m) {
  $('bAct').classList.toggle('hidden', m !== 'hold');
  $('dpad').classList.toggle('hidden', m !== 'stealth');
}
const HOLD = () => document.body.classList.contains('touch') ? 'กดปุ่มค้าง' : 'กดค้าง <kbd>Space</kbd> หรือคลิกค้าง';

/* ---------------- timeline ---------------- */
const TL = { a: 440, b: 515, segs: [], marks: [] };
const pct = m => clamp((m - TL.a) / (TL.b - TL.a)) * 100;
function setRole(r, loc) {
  G.role = r; wrap.style.setProperty('--acc', ROLES[r].acc);
  $('roleName').textContent = ROLES[r].name; $('roleLoc').textContent = loc || '';
  const el = document.createElement('div'); el.className = 'seg';
  $(r === 'gift' ? 'trGift' : 'trSenior').appendChild(el);
  TL.segs.push({ r, from: G.clock, el });
}
function tlMark(r, label, m = G.clock) {
  const el = document.createElement('div'); el.className = 'mk'; el.style.left = pct(m) + '%'; el.title = fmt(m) + ' ' + label;
  $(r === 'gift' ? 'trGift' : 'trSenior').appendChild(el);
  TL.marks.push({ r, label, m });
}
let lastClockTxt = '';
function updateHUD() {
  const t = fmt(G.clock); if (t !== lastClockTxt) { $('clock').textContent = t; lastClockTxt = t; }
  const s = TL.segs[TL.segs.length - 1];
  if (s) { s.el.style.left = pct(s.from) + '%'; s.el.style.width = Math.max(.6, pct(G.clock) - pct(s.from)) + '%'; }
  $('tlNow').style.left = pct(G.clock) + '%';
}

/* ---------------- role card ---------------- */
async function card(o) {
  const c = $('card'), r = ROLES[o.role];
  c.style.setProperty('--acc', r.acc);
  $('cKick').textContent = o.kick || ''; $('cName').textContent = r.name; $('cTag').textContent = r.tag;
  $('cLoc').textContent = o.loc || ''; $('cSub').textContent = o.sub || '';
  const from = o.from ?? G.clock, to = o.to ?? from;
  $('cClock').textContent = fmt(from);
  c.classList.remove('hidden');
  await wait(.75);
  const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 0;
  clearThoughts(); hideDialog(); prompt(null); meter(null);
  G.clock = from;
  if (o.swap) o.swap();
  if (to !== from) {
    const obj = { v: from }; const h = () => { $('cClock').textContent = fmt(obj.v); };
    hooks.push(h); await tween(obj, 'v', to, 1.3, easeIO); hooks.splice(hooks.indexOf(h), 1);
    G.clock = to; $('cClock').textContent = fmt(to);
  }
  setRole(o.role, o.loc);
  await wait(o.hold ?? 1.7);
  c.classList.add('hidden');
  await wait(.6);
}

/* ---------------- FX ---------------- */
const FX = { shake: 0, flash: 0, flashCol: '#fff', grain: 1, flicker: 0 };
function postFX(g) {
  g.globalAlpha = FX.grain; g.drawImage(GRAIN[(G.frame >> 1) % 4], 0, 0, W, H); g.globalAlpha = 1;
  g.drawImage(VIG, 0, 0, W, H);
  if (FX.flicker > 0) { g.fillStyle = `rgba(0,0,0,${R() * FX.flicker})`; g.fillRect(0, 0, W, H); }
  if (FX.flash > .002) { g.globalAlpha = Math.min(1, FX.flash); g.fillStyle = FX.flashCol; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}
function jolt(sh, fl = 0, colr = '#fff') { FX.shake = Math.max(FX.shake, sh); if (fl) { FX.flash = fl; FX.flashCol = colr; } }

/* =====================================================================
   CHARACTER DRAWING
   ===================================================================== */
function drawStudent(g, x, base, s, o = {}) {
  const sh = o.shade ?? .45, t = o.t || 0, wk = o.walk || 0;
  g.save(); g.translate(x + (o.jit ? Math.sin(t * 47) * o.jit : 0), base - Math.abs(Math.sin(wk)) * 5 * (o.moving ? 1 : 0)); g.scale(s, s); g.globalAlpha = o.alpha ?? 1;
  const skin = col([196, 160, 138], sh), sock = col([232, 232, 228], sh);
  const la = o.moving ? Math.sin(wk) * 10 : 0;
  g.fillStyle = skin; g.fillRect(-15, -118 - Math.max(0, la), 11, 92); g.fillRect(4, -118 - Math.max(0, -la), 11, 92);
  g.fillStyle = sock; g.fillRect(-16, -46 - Math.max(0, la), 13, 34); g.fillRect(3, -46 - Math.max(0, -la), 13, 34);
  g.fillStyle = col([18, 18, 20], sh); rr(g, -19, -14 - Math.max(0, la), 17, 14, 4); rr(g, 2, -14 - Math.max(0, -la), 17, 14, 4);
  g.fillStyle = col([30, 38, 68], sh);
  g.beginPath(); g.moveTo(-24, -198); g.lineTo(24, -198); g.lineTo(35, -112); g.lineTo(-35, -112); g.closePath(); g.fill();
  g.strokeStyle = col([16, 20, 40], sh); g.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * 8, -196); g.lineTo(i * 12, -114); g.stroke(); }
  const shirt = col([226, 223, 214], sh);
  g.fillStyle = shirt;
  g.beginPath(); g.moveTo(-30, -292); g.quadraticCurveTo(-37, -288, -37, -270); g.lineTo(-28, -188); g.lineTo(28, -188); g.lineTo(37, -270); g.quadraticCurveTo(37, -288, 30, -292); g.closePath(); g.fill();
  if (o.messy) { g.fillStyle = shirt; g.beginPath(); g.moveTo(-28, -192); g.lineTo(-32, -176); g.lineTo(-6, -184); g.lineTo(10, -174); g.lineTo(28, -190); g.fill(); }
  g.beginPath(); g.moveTo(-31, -290); g.lineTo(-48, -246); g.lineTo(-35, -238); g.lineTo(-28, -262); g.fill();
  g.beginPath(); g.moveTo(31, -290); g.lineTo(48, -246); g.lineTo(35, -238); g.lineTo(28, -262); g.fill();
  g.fillStyle = skin;
  const armA = o.handsUp ? -60 : 0;
  g.save(); g.translate(-43, -244); g.rotate(armA * Math.PI / 180 * -1); g.fillRect(-5, 0, 9, 62); g.restore();
  g.save(); g.translate(43, -244); g.rotate(armA * Math.PI / 180); g.fillRect(-4, 0, 9, 62); g.restore();
  if (!o.messy) { g.fillStyle = col([30, 38, 68], sh); g.beginPath(); g.moveTo(-9, -287); g.lineTo(9, -287); g.lineTo(0, -270); g.fill(); }
  g.fillStyle = skin; g.fillRect(-7, -306, 14, 18);
  g.beginPath(); g.ellipse(0, -330, 24, 29, 0, 0, 7); g.fill();
  const hair = col([12, 10, 10], sh * .5);
  g.fillStyle = hair;
  g.beginPath(); g.moveTo(-28, -308); g.lineTo(-29, -340); g.quadraticCurveTo(-27, -367, 0, -367); g.quadraticCurveTo(27, -367, 29, -340); g.lineTo(28, -308);
  g.lineTo(20, -310); g.lineTo(21, -336); g.quadraticCurveTo(0, -347, -21, -336); g.lineTo(-20, -310); g.closePath(); g.fill();
  if (o.messy) { g.strokeStyle = hair; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(-24 + i * 8, -360); g.quadraticCurveTo(-30 + i * 10, -350 + Math.sin(t + i) * 3, -34 + i * 11, -332 + (i % 3) * 6); g.stroke(); } }
  const lk = o.look || 0;
  g.fillStyle = col([25, 18, 18], sh);
  g.fillRect(-11 + lk * 6, -329, 5, 3); g.fillRect(6 + lk * 6, -329, 5, 3);
  if (o.sweat) { g.fillStyle = 'rgba(220,235,255,.55)'; for (let i = 0; i < 6; i++) { const yy = -340 + ((t * 30 + i * 23) % 60); g.beginPath(); g.ellipse(-16 + i * 6, yy, 1.4, 2.4, 0, 0, 7); g.fill(); } }
  g.restore();
}
function drawBack(g, x, base, s, sh, t, i) {
  g.save(); g.translate(x, base + Math.sin(t * .8 + i) * 1.2); g.scale(s, s);
  g.fillStyle = col([222, 220, 212], sh);
  g.beginPath(); g.moveTo(-34, 0); g.lineTo(-38, -240); g.quadraticCurveTo(-36, -262, -14, -266); g.lineTo(14, -266); g.quadraticCurveTo(36, -262, 38, -240); g.lineTo(34, 0); g.closePath(); g.fill();
  g.fillStyle = col([190, 160, 140], sh); g.fillRect(-7, -282, 14, 18);
  g.fillStyle = col([10, 9, 9], sh * .4);
  g.beginPath(); g.ellipse(0, -306, 27, 31, 0, 0, 7); g.fill();
  g.fillRect(-27, -306, 54, 22);
  g.restore();
}
function drawTeacher(g, x, base, s, o = {}) {
  const sh = o.shade ?? .4, f = o.face ?? 0, t = o.t || 0, wk = o.walk || 0;
  g.save(); g.translate(x, base - (o.moving ? Math.abs(Math.sin(wk)) * 4 : 0)); g.scale(s, s);
  const la = o.moving ? Math.sin(wk) * 12 : 0;
  g.fillStyle = col([38, 40, 48], sh);
  g.fillRect(-20, -200, 17, 188 - Math.max(0, la)); g.fillRect(3, -200, 17, 188 - Math.max(0, -la));
  g.fillStyle = col([12, 12, 12], sh); rr(g, -24 + (f < 0 ? -4 : 0), -14 - Math.max(0, la), 22, 14, 4); rr(g, 2 + (f > 0 ? 4 : 0), -14 - Math.max(0, -la), 22, 14, 4);
  g.fillStyle = col([150, 160, 172], sh);
  g.beginPath(); g.moveTo(-36, -350); g.lineTo(-40, -196); g.lineTo(40, -196); g.lineTo(36, -350); g.quadraticCurveTo(0, -362, -36, -350); g.fill();
  g.fillStyle = col([30, 30, 36], sh); g.fillRect(-40, -204, 80, 10);
  g.fillStyle = col([150, 160, 172], sh);
  g.fillRect(-50, -346, 14, 96); g.fillRect(36, -346, 14, 96);
  g.fillStyle = col([186, 150, 126], sh);
  g.fillRect(-49, -252, 12, 40); g.fillRect(37, -252, 12, 40);
  if (o.busy) { g.fillStyle = col([120, 96, 60], sh); g.fillRect(-26, -300, 52, 64); g.fillStyle = col([235, 232, 222], sh); g.fillRect(-21, -294, 42, 54); g.fillStyle = col([186, 150, 126], sh); g.fillRect(-30, -268, 12, 12); g.fillRect(18, -268, 12, 12); }
  g.fillStyle = col([186, 150, 126], sh); g.fillRect(-8, -372, 16, 18);
  g.beginPath(); g.ellipse(f * 4, -396, 26, 31, 0, 0, 7); g.fill();
  if (f !== 0) { g.beginPath(); g.moveTo(f * 27, -398); g.lineTo(f * 36, -388); g.lineTo(f * 27, -382); g.fill(); }
  g.fillStyle = col([20, 18, 18], sh * .5);
  g.beginPath(); g.ellipse(-f * 3, -412, 28, 18, 0, Math.PI, 0); g.fill();
  if (f >= 0) g.fillRect(-28, -414, 9, 24);
  if (f <= 0) g.fillRect(19, -414, 9, 24);
  g.strokeStyle = col([20, 20, 20], sh); g.lineWidth = 2;
  if (f === 0) { g.strokeRect(-17, -402, 13, 9); g.strokeRect(4, -402, 13, 9); g.beginPath(); g.moveTo(-4, -398); g.lineTo(4, -398); g.stroke(); }
  else { g.strokeRect(f > 0 ? 12 : -26, -402, 14, 9); }
  if (o.glint) { g.fillStyle = `rgba(255,255,240,${.6 + .4 * Math.sin(t * 9)})`; if (f === 0) { g.fillRect(-14, -400, 5, 3); g.fillRect(7, -400, 5, 3); } else g.fillRect(f > 0 ? 18 : -20, -400, 5, 3); }
  g.restore();
}
const GH = (() => { const r = rng(3), st = [], sp = []; for (let i = 0; i < 52; i++) st.push({ x: r() * 2 - 1, l: .8 + r() * .55, w: 1 + r() * 2.4, ph: r() * 6.28 }); for (let i = 0; i < 14; i++) sp.push({ x: r() * 70 - 35, y: -r() * 140, r: 3 + r() * 10, a: .15 + r() * .3 }); return { st, sp }; })();
function drawGhost(g, x, base, s, o = {}) {
  const t = o.t || 0, tilt = o.tilt || 0, ph = o.phase || 0, sh = o.shade ?? .3;
  const bob = -Math.abs(Math.sin(ph)) * 6;
  g.save(); g.translate(x, base + bob * s); g.scale(s, s); g.globalAlpha = o.alpha ?? 1;
  const pale = col([176, 182, 176], sh);
  const sw = Math.sin(ph) * 9;
  g.strokeStyle = pale; g.lineCap = 'round'; g.lineWidth = 12;
  g.beginPath(); g.moveTo(-12, -130); g.lineTo(-12 + sw, -10); g.stroke();
  g.beginPath(); g.moveTo(12, -130); g.lineTo(12 - sw, -10); g.stroke();
  g.fillStyle = col([40, 36, 32], sh); g.beginPath(); g.ellipse(-12 + sw, -6, 11, 6, 0, 0, 7); g.ellipse(12 - sw, -6, 11, 6, 0, 0, 7); g.fill();
  g.fillStyle = '#060606';
  g.beginPath(); g.moveTo(-30, -276); g.lineTo(30, -276); g.lineTo(44, -128);
  for (let i = 0; i <= 10; i++) g.lineTo(44 - i * 8.8, -122 + (i % 2 ? -7 : 3) + Math.sin(t * 2 + i) * 2);
  g.closePath(); g.fill();
  g.save(); g.translate(0, -275); g.rotate(-tilt * .55);
  const shirt = col([198, 194, 180], sh);
  g.fillStyle = shirt;
  g.beginPath(); g.moveTo(-34, 4); g.lineTo(-42, -118); g.quadraticCurveTo(-46, -150, -20, -154); g.quadraticCurveTo(0, -140, 20, -154); g.quadraticCurveTo(46, -150, 42, -118); g.lineTo(34, 4); g.closePath(); g.fill();
  GH.sp.forEach(p => { g.fillStyle = `rgba(70,55,40,${p.a})`; g.beginPath(); g.ellipse(p.x, p.y, p.r, p.r * .7, 0, 0, 7); g.fill(); });
  g.strokeStyle = pale; g.lineWidth = 10;
  const asw = Math.sin(ph) * 4;
  g.beginPath(); g.moveTo(-42, -132); g.quadraticCurveTo(-52, -40, -48 + asw, 92); g.stroke();
  g.beginPath(); g.moveTo(42, -132); g.quadraticCurveTo(52, -40, 48 - asw, 92); g.stroke();
  g.lineWidth = 3; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-48 + asw, 90); g.lineTo(-48 + asw + i * 3, 116 + Math.abs(i) * -3); g.stroke(); g.beginPath(); g.moveTo(48 - asw, 90); g.lineTo(48 - asw + i * 3, 116 + Math.abs(i) * -3); g.stroke(); }
  g.save(); g.translate(0, -150); g.rotate(-tilt * 1.05);
  const nl = 22 + tilt * 34;
  g.fillStyle = pale; g.fillRect(-8, -nl, 16, nl + 4);
  g.translate(0, -nl);
  g.beginPath(); g.ellipse(0, -38, 30, 38, 0, 0, 7); g.fill();
  if (o.reveal > 0) {
    g.save(); g.globalAlpha *= o.reveal; g.beginPath(); g.ellipse(0, -38, 29, 37, 0, 0, 7); g.clip();
    g.drawImage(TEX.face, -40, -92, 80, 107); g.restore();
  }
  const th = tilt * 1.6;
  const dwx = -Math.sin(th), dwy = Math.cos(th);
  const hang = (sx, sy, len, k) => [sx * 1.18 + dwx * len * .9 + Math.sin(t * 1.3 + k) * 2.5, sy + lerp(1, dwy, .9) * len];
  g.fillStyle = '#050505';
  g.beginPath(); g.ellipse(0, -50, 34, 32, 0, Math.PI, 0); g.fill();
  if (!(o.reveal > 0)) {
    g.beginPath();
    for (let i = 0; i <= 14; i++) { const u = i / 14, a = Math.PI + u * Math.PI; g.lineTo(Math.cos(a) * 35, -48 + Math.sin(a) * 34); }
    for (let i = 14; i >= 0; i--) { const u = i / 14, sx = lerp(-35, 35, u); const [ex, ey] = hang(sx, -40, 118 + Math.sin(i * 1.7) * 14, i); g.lineTo(ex, ey); }
    g.closePath(); g.fill();
  }
  g.strokeStyle = '#060606'; g.lineCap = 'round';
  GH.st.forEach((h, k) => {
    const sx = h.x * 32, sy = -76 + Math.abs(h.x) * 16;
    const [ex, ey] = hang(sx, sy, 128 * h.l, h.ph);
    g.lineWidth = h.w * .7;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx * 1.3, sy + 40, ex, ey); g.stroke();
  });
  g.restore(); g.restore(); g.restore();
}
function drawGiftCurled(g, cx, base, s, t, o = {}) {
  const br = Math.sin(t * (o.fast ? 4 : 2)) * 1.5;
  g.save(); g.translate(cx + (o.jit ? Math.sin(t * 40) * o.jit : 0), base); g.scale(s, s);
  const sh = o.shade ?? .5, skin = col([196, 160, 138], sh);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.ellipse(0, 0, 80, 11, 0, 0, 7); g.fill();
  g.fillStyle = col([30, 38, 68], sh);
  g.beginPath(); g.moveTo(-62, -4); g.lineTo(62, -4); g.lineTo(46, -58); g.lineTo(-46, -58); g.closePath(); g.fill();
  g.fillStyle = col([218, 216, 206], sh);
  g.beginPath(); g.moveTo(-46, -60); g.quadraticCurveTo(-50, -150 + br, -26, -158 + br); g.lineTo(26, -158 + br); g.quadraticCurveTo(50, -150 + br, 46, -60); g.closePath(); g.fill();
  g.fillStyle = skin;
  rr(g, -36, -128, 24, 122, 11); rr(g, 12, -128, 24, 122, 11);
  g.fillStyle = col([232, 232, 228], sh); g.fillRect(-35, -42, 22, 34); g.fillRect(13, -42, 22, 34);
  g.fillStyle = col([18, 18, 20], sh); rr(g, -38, -12, 27, 12, 4); rr(g, 11, -12, 27, 12, 4);
  const hair = col([10, 9, 9], sh * .3);
  g.fillStyle = hair;
  g.beginPath(); g.ellipse(0, -136 + br, 34, 27, 0, 0, 7); g.fill();
  g.strokeStyle = hair; g.lineWidth = 2;
  for (let i = 0; i < 9; i++) { const x = -26 + i * 6.5; g.beginPath(); g.moveTo(x, -124 + br); g.quadraticCurveTo(x * 1.2, -108, x * 1.3 + Math.sin(t * 2 + i) * 1.5, -96 - (i % 3) * 4); g.stroke(); }
  g.fillStyle = skin;
  g.beginPath(); g.moveTo(-50, -102 + br); g.quadraticCurveTo(0, -84, 50, -102 + br); g.lineTo(50, -88 + br); g.quadraticCurveTo(0, -70, -50, -88 + br); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(-8, -86, 9, 7, 0, 0, 7); g.ellipse(9, -86, 9, 7, 0, 0, 7); g.fill();
  if (o.sweat) { for (let i = 0; i < 12; i++) { const yy = -160 + ((t * 25 + i * 37) % 150); g.fillStyle = 'rgba(210,230,255,.55)'; g.beginPath(); g.ellipse(-44 + (i * 23) % 88, yy, 1.6, 2.8, 0, 0, 7); g.fill(); } }
  g.restore();
}
function drawGiftSit(g, cx, base, s, t, o = {}) {
  const jit = o.jit ? Math.sin(t * 43) * o.jit : 0, sh = o.shade ?? .45;
  g.save(); g.translate(cx + jit, base); g.scale(s, s);
  g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(10, 0, 110, 14, 0, 0, 7); g.fill();
  g.fillStyle = col([196, 160, 138], sh); g.fillRect(-10, -26, 120, 14); g.fillRect(-6, -48, 100, 14);
  g.fillStyle = col([232, 232, 228], sh); g.fillRect(100, -28, 26, 16); g.fillRect(84, -50, 24, 16);
  g.fillStyle = col([30, 38, 68], sh); g.beginPath(); g.moveTo(-50, -6); g.lineTo(60, -6); g.lineTo(40, -70); g.lineTo(-40, -76); g.fill();
  g.fillStyle = col([220, 218, 208], sh);
  g.beginPath(); g.moveTo(-40, -70); g.lineTo(40, -70); g.lineTo(34, -190); g.quadraticCurveTo(0, -204, -34, -190); g.closePath(); g.fill();
  g.fillStyle = col([196, 160, 138], sh); g.fillRect(-8, -214, 16, 22);
  const lk = o.look || 0;
  g.beginPath(); g.ellipse(lk * 6, -236, 23, 28, 0, 0, 7); g.fill();
  g.fillStyle = col([12, 10, 10], sh * .4);
  g.beginPath(); g.ellipse(lk * 6, -246, 28, 24, 0, Math.PI, 0); g.fill(); g.fillRect(-26 + lk * 6, -248, 12, 34); g.fillRect(14 + lk * 6, -248, 12, 34);
  g.fillStyle = col([25, 18, 18], sh); g.fillRect(-10 + lk * 10, -236, 5, 3); g.fillRect(6 + lk * 10, -236, 5, 3);
  if (o.cover) { g.fillStyle = col([190, 156, 134], sh * .7); rr(g, -22 + lk * 6, -226, 44, 18, 8); }
  g.fillStyle = col([196, 160, 138], sh);
  g.fillRect(-46, -180, 12, 80); g.fillRect(34, -180, 12, 80);
  if (o.sweat) { for (let i = 0; i < 8; i++) { const yy = -260 + ((t * 25 + i * 31) % 90); g.fillStyle = 'rgba(210,230,255,.5)'; g.beginPath(); g.ellipse(-22 + (i * 13) % 44, yy, 1.4, 2.6, 0, 0, 7); g.fill(); } }
  g.restore();
}

/* =====================================================================
   SCENE: ROOM (senior's view of the dorm room)
   ===================================================================== */
const W1 = { x: 280, y: 160, w: 190, h: 436 };
function drawWardrobe(g, x, y, w, h, o = {}) {
  const open = o.open || 0, ih = h - 16, dw = w / 2, sh = o.shade ?? 0;
  g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + 10, y + 4, w + 6, h);
  if (open > .001) {
    g.fillStyle = '#0c0a08'; g.fillRect(x, y, w, ih);
    g.fillStyle = '#2b261f'; g.fillRect(x + 6, y + 26, w - 12, 4);
    for (let i = 0; i < 4; i++) { const cx = x + 30 + i * 42; g.fillStyle = ['#1d1f26', '#2a2724', '#22201d', '#1a1c22'][i]; g.beginPath(); g.moveTo(cx - 20, y + 40); g.lineTo(cx + 20, y + 40); g.lineTo(cx + 24, y + 190); g.lineTo(cx - 24, y + 190); g.fill(); g.strokeStyle = '#3a342b'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, y + 30); g.lineTo(cx, y + 40); g.stroke(); }
    if (o.interior) { g.save(); g.beginPath(); g.rect(x, y, w, ih); g.clip(); o.interior(g); g.restore(); }
    const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(.3, 'rgba(0,0,0,0)'); gr.addColorStop(.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = gr; g.fillRect(x, y, w, ih);
  }
  g.fillStyle = col([200, 195, 182], sh); g.fillRect(x - 7, y - 14, w + 14, 15);
  g.fillStyle = col([150, 146, 134], sh); g.fillRect(x - 7, y, w + 14, 3);
  g.fillStyle = col([140, 136, 124], sh); g.fillRect(x - 2, y + h - 16, w + 4, 16);
  for (const side of [-1, 1]) {
    const hx = side < 0 ? x : x + w, ang = open * 1.95, c = Math.cos(ang), sn = Math.sin(ang);
    const ex = hx - side * dw * c, grow = sn * 26;
    const P = (u, v) => [lerp(hx, ex, u), lerp(y, y - grow * .5, u) + v / ih * lerp(ih, ih + grow, u)];
    const front = c > 0;
    const L = front ? lerp(1, .62, open) : .45;
    g.fillStyle = col([Math.round(214 * L), Math.round(205 * L), Math.round(184 * L)], sh);
    g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(1, 0)); g.lineTo(...P(1, ih)); g.lineTo(...P(0, ih)); g.closePath(); g.fill();
    if (front && c > .12) {
      for (let i = 0; i < 9; i++) {
        const u = .06 + i * .11; g.strokeStyle = col([150, 135, 110], sh, .16 + (i % 3) * .05); g.lineWidth = 1;
        g.beginPath(); g.moveTo(...P(u, 0)); g.quadraticCurveTo(...P(u + .03 * Math.sin(i * 2.3), ih * .5), ...P(u, ih)); g.stroke();
      }
      const dg = g.createLinearGradient(0, y + ih * .6, 0, y + ih); dg.addColorStop(0, 'rgba(60,45,30,0)'); dg.addColorStop(1, 'rgba(60,45,30,.22)');
      g.fillStyle = dg; g.beginPath(); g.moveTo(...P(0, ih * .6)); g.lineTo(...P(1, ih * .6)); g.lineTo(...P(1, ih)); g.lineTo(...P(0, ih)); g.closePath(); g.fill();
      g.strokeStyle = col([150, 145, 132], sh, .9); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(...P(.12, 118)); g.lineTo(...P(.88, 118)); g.lineTo(...P(.88, ih - 30)); g.lineTo(...P(.12, ih - 30)); g.closePath(); g.stroke();
      g.fillStyle = col([22, 20, 18], sh);
      g.beginPath(); g.moveTo(...P(.14, 30)); g.lineTo(...P(.86, 30)); g.lineTo(...P(.86, 92)); g.lineTo(...P(.14, 92)); g.closePath(); g.fill();
      if (o.eyes > 0 && side < 0 && open < .05) {
        g.save(); g.beginPath(); g.rect(x + dw * .14, y + 30, dw * .72, 62); g.clip();
        g.globalAlpha = o.eyes; g.drawImage(TEX.face3, x + dw * .5 - 36, y + 38, 72, 39); g.globalAlpha = 1; g.restore();
      }
      for (let i = 0; i < 6; i++) {
        const v = 32 + i * 10.5;
        g.strokeStyle = col([182, 177, 164], sh); g.lineWidth = 5.5;
        g.beginPath(); g.moveTo(...P(.14, v)); g.lineTo(...P(.86, v)); g.stroke();
        g.strokeStyle = col([230, 226, 214], sh, .7); g.lineWidth = 1;
        g.beginPath(); g.moveTo(...P(.14, v - 2.5)); g.lineTo(...P(.86, v - 2.5)); g.stroke();
      }
      g.fillStyle = col([90, 86, 78], sh); const hp = P(.9, ih * .47); g.fillRect(hp[0] - (side < 0 ? 4 : 0), hp[1], 4, 26);
    }
  }
  if (open < .05) {
    g.strokeStyle = col([120, 116, 104], sh); g.lineWidth = 2; g.beginPath(); g.moveTo(x + dw, y); g.lineTo(x + dw, y + ih); g.stroke();
    g.fillStyle = col([60, 54, 44], sh); g.beginPath(); g.arc(x + dw + 9, y + ih * .44, 4, 0, 7); g.fill(); g.fillRect(x + dw + 8, y + ih * .44, 2, 7);
  }
}
let ROOM_BG = null, ROOM_FG = null;
function buildRoom() {
  const [c, g] = mk(W, H); const r = rng(11);
  let gr = g.createLinearGradient(0, 0, 0, 600); gr.addColorStop(0, '#2c2f28'); gr.addColorStop(1, '#52574a');
  g.fillStyle = gr; g.fillRect(0, 0, W, 600);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${20 + r() * 30},${25 + r() * 25},${15 + r() * 20},${.05 + r() * .1})`; g.beginPath(); g.ellipse(r() * W, r() * 600, 20 + r() * 120, 10 + r() * 80, 0, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, W, 22);
  gr = g.createLinearGradient(0, 596, 0, H); gr.addColorStop(0, '#2a1f17'); gr.addColorStop(1, '#120d0a');
  g.fillStyle = gr; g.fillRect(0, 596, W, H - 596);
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2;
  for (let i = -12; i < 24; i++) { g.beginPath(); g.moveTo(640 + i * 60, 596); g.lineTo(640 + i * 140, H); g.stroke(); }
  g.fillStyle = '#1d1712'; g.fillRect(0, 590, W, 8);
  g.fillStyle = '#3a2a1e'; g.fillRect(62, 142, 194, 456);
  gr = g.createLinearGradient(70, 0, 246, 0); gr.addColorStop(0, '#4a3524'); gr.addColorStop(1, '#3a2a1c');
  g.fillStyle = gr; g.fillRect(70, 150, 176, 446);
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; g.strokeRect(90, 175, 136, 170); g.strokeRect(90, 370, 136, 200);
  g.fillStyle = '#b39a5a'; g.beginPath(); g.arc(228, 380, 7, 0, 7); g.fill();
  drawWardrobe(g, 490, 160, 190, 436, { shade: .08 });
  drawWardrobe(g, 700, 160, 190, 436, { shade: .12 });
  gr = g.createLinearGradient(0, 150, 0, 420); gr.addColorStop(0, '#d9d8cc'); gr.addColorStop(1, '#aeb1a8');
  g.fillStyle = '#20201c'; g.fillRect(940, 140, 280, 290);
  g.fillStyle = gr; g.fillRect(952, 152, 256, 266);
  g.fillStyle = 'rgba(120,130,110,.5)'; g.fillRect(952, 330, 256, 88);
  g.strokeStyle = '#2a2a26'; g.lineWidth = 3;
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(952 + i * 32, 152); g.lineTo(952 + i * 32, 418); g.stroke(); }
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(952, 152 + i * 66); g.lineTo(1208, 152 + i * 66); g.stroke(); }
  g.fillStyle = '#6d6150'; g.beginPath(); g.moveTo(930, 130); g.lineTo(990, 130); g.quadraticCurveTo(970, 300, 985, 440); g.lineTo(930, 440); g.fill();
  g.fillStyle = '#5f5444'; g.beginPath(); g.moveTo(1230, 130); g.lineTo(1170, 130); g.quadraticCurveTo(1190, 300, 1175, 440); g.lineTo(1230, 440); g.fill();
  g.fillStyle = '#c9c4b4'; g.beginPath(); g.arc(160, 70, 26, 0, 7); g.fill(); g.fillStyle = '#7d786c'; g.fillRect(156, 92, 8, 26);
  ROOM_BG = c;
  const [f, fg] = mk(W, H);
  fg.fillStyle = '#0b0c0f';
  fg.fillRect(1070, 210, 18, 510); fg.fillRect(1262, 210, 18, 510);
  fg.fillRect(1070, 300, 210, 14); fg.fillRect(1070, 540, 210, 14);
  fg.fillStyle = '#16171b'; fg.fillRect(1088, 270, 180, 30); fg.fillRect(1088, 510, 180, 30);
  fg.fillStyle = '#1d1c22'; fg.beginPath(); fg.moveTo(1088, 300); fg.lineTo(1268, 300); fg.lineTo(1262, 420); fg.quadraticCurveTo(1180, 400, 1100, 440); fg.fill();
  fg.strokeStyle = 'rgba(160,160,170,.15)'; fg.lineWidth = 2; fg.beginPath(); fg.moveTo(1071, 210); fg.lineTo(1071, 720); fg.stroke();
  fg.fillStyle = '#0d0e10'; fg.fillRect(0, 640, 120, 80); fg.fillRect(0, 610, 160, 30);
  ROOM_FG = f;
}
const Room = {
  t: 0, w1Open: 0, eyes: 0, fan: 0, fanA: 0, dim: .25, zoom: 0, zx: 375, zy: 216, hot: null, gift: null, mint: null, dust: [],
  reset(mode) {
    if (!ROOM_BG) buildRoom();
    Object.assign(this, { mode, w1Open: 0, eyes: 0, fan: 0, zoom: 0, hot: null, dim: mode === 'final' ? .55 : .22 });
    this.gift = mode === 'prologue' ? { x: 600, base: 652, s: 1.12, state: 'stand', a: 1, look: 0 } : mode === 'rescue' ? { x: W1.x + 95, base: 588, s: .92, state: 'curled', a: 1, look: 0, jit: 0, cover: false } : null;
    this.mint = mode === 'final' ? null : { x: 870, base: 664, s: 1.12, a: 1 };
    this.dust = Array.from({ length: 40 }, () => ({ x: 600 + R() * 600, y: 150 + R() * 500, v: 4 + R() * 8, p: R() * 6 }));
  },
  update(dt) { this.t += dt; this.fanA += dt * this.fan * 22; this.dust.forEach(d => { d.y += d.v * dt * .3; d.x -= d.v * dt * .2; if (d.y > 700) { d.y = 150; d.x = 700 + R() * 500; } }); },
  draw(g, t) {
    const z = 1 + ease(this.zoom) * 5.5;
    g.save();
    g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-lerp(W / 2, this.zx, ease(this.zoom)), -lerp(H / 2, this.zy, ease(this.zoom)));
    g.drawImage(ROOM_BG, 0, 0, W, H);
    g.save(); g.translate(160, 70); g.rotate(this.fanA); g.fillStyle = '#9d988b';
    for (let i = 0; i < 3; i++) { g.rotate(Math.PI * 2 / 3); g.beginPath(); g.ellipse(0, -14, 6, 14, 0, 0, 7); g.fill(); } g.restore();
    const gf = this.gift;
    drawWardrobe(g, W1.x, W1.y, W1.w, W1.h, {
      open: this.w1Open, eyes: this.eyes, interior: gx => {
        if (!gf) return;
        if (gf.state === 'inside') drawStudent(gx, gf.x, gf.base, gf.s, { shade: .65, messy: true, alpha: gf.a, t });
        if (gf.state === 'curled') drawGiftCurled(gx, gf.x, gf.base, gf.s, t, { shade: .55, sweat: true, fast: true });
      }
    });
    if (this.mint) drawStudent(g, this.mint.x, this.mint.base, this.mint.s, { shade: .4, t, look: this.mintLook || 0, alpha: this.mint.a });
    if (gf && gf.state === 'stand') drawStudent(g, gf.x, gf.base, gf.s, { shade: .35, messy: true, t, alpha: gf.a, moving: gf.moving, walk: t * 9 });
    if (gf && gf.state === 'sit') drawGiftSit(g, gf.x, gf.base, gf.s, t, { shade: .35, jit: gf.jit, look: gf.look, cover: gf.cover, sweat: true });
    g.save(); g.globalCompositeOperation = 'lighter';
    const lg = g.createLinearGradient(1080, 150, 700, 700); lg.addColorStop(0, 'rgba(190,190,170,.16)'); lg.addColorStop(1, 'rgba(190,190,170,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(952, 152); g.lineTo(1208, 152); g.lineTo(980, 720); g.lineTo(560, 720); g.closePath(); g.fill();
    this.dust.forEach(d => { g.fillStyle = `rgba(230,225,200,${.18 + .15 * Math.sin(t + d.p)})`; g.fillRect(d.x, d.y, 2, 2); });
    g.restore();
    g.drawImage(ROOM_FG, 0, 0, W, H);
    if (this.hot) { const h = this.hot, a = .35 + .3 * Math.sin(t * 4); g.strokeStyle = `rgba(230,180,110,${a})`; g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeRect(h.x - 6, h.y - 6, h.w + 12, h.h + 12); g.setLineDash([]); }
    g.restore();
    g.fillStyle = `rgba(4,6,12,${this.dim})`; g.fillRect(0, 0, W, H);
  }
};

/* =====================================================================
   SCENE: INSIDE THE WARDROBE (Gift)
   ===================================================================== */
const R1 = { x: 140, y: 150, w: 1000, h: 420 };
const R0 = { x: 490, y: 26, w: 300, h: 126 };
const SLAT = 36, NGAP = 5, GAP = (R1.h - SLAT * (NGAP + 1)) / NGAP;
const GAPS = Array.from({ length: NGAP }, (_, i) => ({ x: R1.x, y: R1.y + SLAT + i * (SLAT + GAP), w: R1.w, h: GAP }));
const [OV, ovg] = mk(W, H);
let OUT_BG = null;
function buildOutside() {
  const [c, g] = mk(W, H); const r = rng(21);
  let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#24271f'); gr.addColorStop(1, '#4b5043');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(20,24,14,${.05 + r() * .1})`; g.beginPath(); g.ellipse(r() * W, r() * H, 30 + r() * 140, 20 + r() * 90, 0, 0, 7); g.fill(); }
  g.fillStyle = '#1a1a17'; g.fillRect(640, 140, 330, 320);
  gr = g.createLinearGradient(0, 150, 0, 450); gr.addColorStop(0, '#e9e8de'); gr.addColorStop(1, '#bfc2b8');
  g.fillStyle = gr; g.fillRect(652, 152, 306, 296);
  g.strokeStyle = '#2b2b27'; g.lineWidth = 4;
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(652 + i * 38, 152); g.lineTo(652 + i * 38, 448); g.stroke(); }
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(652, 152 + i * 74); g.lineTo(958, 152 + i * 74); g.stroke(); }
  g.fillStyle = '#6a604f'; g.fillRect(610, 130, 60, 360); g.fillRect(940, 130, 60, 360);
  g.fillStyle = '#0e0f12'; g.fillRect(160, 120, 16, 600); g.fillRect(520, 120, 16, 600); g.fillRect(160, 250, 376, 16); g.fillRect(160, 520, 376, 16);
  g.fillStyle = '#1b1c21'; g.fillRect(176, 222, 344, 30); g.fillRect(176, 492, 344, 30);
  g.fillStyle = '#26252a'; g.beginPath(); g.moveTo(176, 252); g.lineTo(520, 252); g.lineTo(510, 360); g.quadraticCurveTo(350, 330, 200, 390); g.fill();
  g.fillStyle = '#0e0f12'; g.fillRect(1060, 120, 16, 600); g.fillRect(1060, 260, 240, 16); g.fillRect(1060, 530, 240, 16);
  g.fillStyle = '#1b1c21'; g.fillRect(1076, 232, 220, 30); g.fillRect(1076, 502, 220, 30);
  gr = g.createLinearGradient(0, 560, 0, H); gr.addColorStop(0, '#251b14'); gr.addColorStop(1, '#0e0a08');
  g.fillStyle = gr; g.fillRect(0, 590, W, H - 590);
  g.fillStyle = '#2a1e14'; g.fillRect(0, 0, 120, H);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(110, 0, 14, H);
  OUT_BG = c;
}
const CLOTHES = (() => { const r = rng(5), a = []; for (let i = 0; i < 7; i++) { const left = i < 4; a.push({ x: left ? -40 + i * 90 : 1000 + (i - 4) * 110, w: 120 + r() * 60, h: 380 + r() * 220, c: 10 + r() * 12, sw: r() * 6 }); } return a; })();
const Inside = {
  t: 0, peek: 0, allow: false, force: null, door: 0, heat: 0, hand: 0, pray: 0, eyes: 0, eyesPush: 0, banging: false, bangT: 0, panic: 0, block: 0, stepVol: 1, drops: [],
  gh: null,
  reset(o = {}) {
    if (!OUT_BG) buildOutside();
    Object.assign(this, { peek: 0, allow: false, force: null, door: 0, hand: 0, pray: 0, eyes: 0, eyesPush: 0, banging: false, panic: 0, block: 0, drops: [] }, o);
    this.gh = { on: false, x: -200, base: 942, s: 1.4, dir: 1, ph: 0, tilt: 0, reveal: 0, push: 0, pacing: false, stopAt: null, speed: 95, alpha: 1 };
  },
  update(dt) {
    this.t += dt;
    const target = this.force != null ? this.force : (this.allow && input.hold ? 1 : 0);
    this.peek = damp(this.peek, target, target > this.peek ? 2.1 : 5.5, dt);
    if (this.peek > .999) this.peek = 1;
    const gh = this.gh;
    if (gh.pacing) {
      const p0 = gh.ph; gh.ph += dt * 4.2;
      gh.x += gh.dir * gh.speed * dt;
      if (gh.x > 1040) gh.dir = -1; if (gh.x < 240) gh.dir = 1;
      if (Math.floor(p0 / Math.PI) !== Math.floor(gh.ph / Math.PI)) AU.footHeavy((gh.x - 640) / 700, .6 * this.stepVol);
      if (gh.stopAt != null && Math.abs(gh.x - gh.stopAt) < 6) { gh.pacing = false; gh.stopAt = null; }
    }
    if (this.banging) {
      this.bangT -= dt;
      if (this.bangT <= 0) { this.bangT = .45 + R() * .9; AU.bang(.55 + R() * .35); jolt(9); this.block = 1; this.panic = clamp(this.panic + .1); }
      this.pray = damp(this.pray, input.hold ? 1 : 0, 6, dt);
      if (input.hold) this.panic = clamp(this.panic - .2 * dt);
    }
    this.block = damp(this.block, 0, 3, dt);
    if (R() < this.heat * dt * 1.4) this.drops.push({ x: 80 + R() * 1120, y: -10, v: 20 + R() * 30, r: 3 + R() * 5 });
    this.drops.forEach(d => { d.y += d.v * dt; d.v += dt * 6; });
    this.drops = this.drops.filter(d => d.y < H + 20);
  },
  drawOutside(g, t) {
    const gh = this.gh;
    g.drawImage(OUT_BG, 0, 0);
    if (this.door > .001) {
      const d = this.door;
      g.fillStyle = `rgba(180,175,150,${.85 * d})`; g.fillRect(0, 0, 112 * d, H);
      g.fillStyle = '#1c140e'; g.beginPath(); g.moveTo(112 * d, 0); g.lineTo(112 * d + 26 * d, -20); g.lineTo(112 * d + 26 * d, H + 20); g.lineTo(112 * d, H); g.fill();
      g.save(); g.globalCompositeOperation = 'lighter';
      const lg = g.createLinearGradient(0, 0, 500, 0); lg.addColorStop(0, `rgba(160,150,120,${.22 * d})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.lineTo(130 * d, 0); g.lineTo(600 * d, H); g.lineTo(0, H); g.fill(); g.restore();
    }
    if (gh.on) {
      drawGhost(g, gh.x, gh.base, gh.s, { t, phase: gh.ph, tilt: gh.tilt, shade: .32, alpha: gh.alpha });
      if (gh.reveal > 0) {
        g.save(); g.globalAlpha = Math.min(1, gh.reveal * 1.4);
        g.fillStyle = '#030303'; g.fillRect(0, 0, W, H);
        const z = 1.6 + gh.push * .5, wob = Math.sin(t * 13) * .015 + Math.sin(t * 2.1) * .03;
        g.translate(640 + Math.sin(t * 31) * 2, 360 + Math.cos(t * 27) * 2); g.rotate(-1.48 + wob); g.scale(z, z);
        g.drawImage(TEX.face, -180, -240);
        g.restore();
        g.save(); g.globalAlpha = Math.min(1, gh.reveal * 1.4); g.fillStyle = '#040404';
        const hx = 640 - 330 * (1.6 + gh.push * .5);
        g.beginPath(); g.ellipse(hx, 360, 190, 330, 0, 0, 7); g.fill();
        g.strokeStyle = '#040404'; g.lineCap = 'round';
        GH.st.forEach((h, i) => { if (i % 2) return; const x0 = hx + 80 + h.x * 120, sw = Math.sin(t * 1.2 + h.ph) * 8; g.lineWidth = h.w * 2.4; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(x0 + 30 + sw, 300, x0 + 10 + h.x * 50 + sw, H); g.stroke(); });
        g.restore();
      }
    }
    if (this.eyes > 0) {
      g.save(); g.globalAlpha = this.eyes; g.fillStyle = '#060404'; g.fillRect(0, 0, W, H);
      const z = 1 + this.eyesPush * .25, w = 1150 * z, h = w / 2.5;
      g.translate(Math.sin(t * 23) * 2.5, Math.cos(t * 19) * 2);
      g.drawImage(TEX.eyes, 640 - w / 2, 330 - h / 2, w, h);
      g.restore();
    }
    if (this.block > .01) { g.fillStyle = `rgba(0,0,0,${this.block * .8})`; g.fillRect(0, 0, W, H); }
  },
  draw(g, t) {
    const p = ease(this.peek);
    const needOut = true;
    if (needOut) this.drawOutside(ovg, t);
    const bob = Math.sin(t * 1.7) * 3 * (1 - p * .6) + (this.pray > .5 ? Math.sin(t * 30) * 1.2 : 0);
    const Rx = lerp(R0.x, R1.x, p), Ry = lerp(R0.y, R1.y, p) + bob, sc = lerp(R0.w, R1.w, p) / R1.w;
    g.save();
    g.translate(Rx, Ry); g.scale(sc, sc); g.translate(-R1.x, -R1.y);
    g.fillStyle = '#0d0907'; g.fillRect(R1.x - 2600, R1.y - 1400, R1.w + 5200, R1.h + 4200);
    let gr = g.createRadialGradient(640, 360, 120, 640, 360, 1100);
    gr.addColorStop(0, `rgba(95,72,50,${.32 * (1 - this.block)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(R1.x - 2600, R1.y - 1400, R1.w + 5200, R1.h + 4200);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6;
    for (let x = -1800; x < 3200; x += 150) { g.beginPath(); g.moveTo(x, -1400); g.lineTo(x, 4000); g.stroke(); }
    g.strokeStyle = `rgba(200,190,160,${.12 + .05 * Math.sin(t * .7)})`; g.lineWidth = 3;
    g.beginPath(); g.moveTo(1240, -1400); g.lineTo(1240, 4000); g.stroke();
    g.fillStyle = '#060504'; g.fillRect(R1.x - 22, R1.y - 22, R1.w + 44, R1.h + 44);
    g.save(); g.beginPath(); GAPS.forEach(r => g.rect(r.x, r.y, r.w, r.h)); g.clip();
    g.drawImage(OV, 0, 0);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(R1.x, R1.y, R1.w, R1.h);
    g.restore();
    for (let i = 0; i <= NGAP; i++) {
      const y = R1.y + i * (SLAT + GAP);
      gr = g.createLinearGradient(0, y, 0, y + SLAT);
      gr.addColorStop(0, '#5e4a36'); gr.addColorStop(.12, '#2a1f16'); gr.addColorStop(1, '#0f0b08');
      g.fillStyle = gr; g.fillRect(R1.x, y, R1.w, SLAT);
      g.fillStyle = `rgba(230,210,170,${.18 * (1 - this.block)})`; g.fillRect(R1.x, y, R1.w, 2);
    }
    g.restore();
    if (p < .95) {
      g.save(); g.globalCompositeOperation = 'lighter';
      const a = .055 * (1 - p) * (1 - this.block);
      GAPS.forEach(r0 => {
        const y = Ry + (r0.y - R1.y) * sc, h = r0.h * sc, x0 = Rx, w0 = R1.w * sc;
        const lg = g.createLinearGradient(0, y, 0, H); lg.addColorStop(0, `rgba(210,195,160,${a})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w0, y); g.lineTo(x0 + w0 + 260, H); g.lineTo(x0 - 260, H); g.closePath(); g.fill();
        g.fillStyle = `rgba(220,205,170,${a * 2})`; g.fillRect(x0, y, w0, h);
      });
      g.restore();
    }
    const cy = p * 160, spread = p * 170;
    CLOTHES.forEach((c, i) => {
      const left = c.x < 640, x = c.x + (left ? -spread : spread) + Math.sin(t * .6 + i) * c.sw, y = -60 + cy;
      g.fillStyle = `rgb(${c.c},${c.c * .9 | 0},${c.c * .85 | 0})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + c.w, y); g.lineTo(x + c.w + 30, y + c.h); g.lineTo(x - 30, y + c.h); g.closePath(); g.fill();
      g.strokeStyle = `rgba(160,140,110,${.1 * (1 - this.block)})`; g.lineWidth = 2;
      g.beginPath(); g.moveTo(left ? x + c.w : x, y); g.lineTo(left ? x + c.w + 30 : x - 30, y + c.h); g.stroke();
    });
    g.fillStyle = '#050403'; g.fillRect(0, -20 + cy * .6, W, 40);
    if (this.hand > .01) {
      const hy = lerp(H + 40, H - 150, ease(this.hand));
      g.fillStyle = '#16100d';
      for (let i = 0; i < 4; i++) { g.save(); g.translate(500 + i * 70, hy + Math.abs(i - 1.5) * 20); g.rotate((i - 1.5) * .08); rr(g, -28, 0, 56, 240, 26); g.restore(); }
      g.fillStyle = 'rgba(150,120,95,.15)'; for (let i = 0; i < 4; i++) g.fillRect(482 + i * 70, hy + Math.abs(i - 1.5) * 20 + 6, 36, 3);
    }
    if (this.pray > .01) {
      const hy = lerp(H + 60, H - 250, ease(this.pray));
      g.fillStyle = '#18110e';
      g.save(); g.translate(640 + Math.sin(t * 30) * 1.5, hy);
      g.beginPath(); g.moveTo(-60, 300); g.quadraticCurveTo(-70, 80, -8, 0); g.lineTo(8, 0); g.quadraticCurveTo(70, 80, 60, 300); g.fill();
      g.strokeStyle = 'rgba(160,130,100,.18)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 4); g.lineTo(0, 260); g.stroke();
      g.restore();
    }
    this.drops.forEach(d => { g.fillStyle = 'rgba(200,215,230,.08)'; g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * 1.5, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(d.x - d.r * .3, d.y - d.r * .6, 1.5, 2); });
    const pv = this.panic;
    if (pv > .3) { g.fillStyle = `rgba(60,0,0,${(pv - .3) * .5 * (.7 + .3 * Math.sin(t * 9))})`; g.fillRect(0, 0, W, H); }
  }
};

/* =====================================================================
   SCENE: FLAGPOLE (senior standing in line)
   ===================================================================== */
let FLAG_BG = null;
const FIG_PATH = { y: 330, x0: 852, x1: 1078 };
function buildFlag() {
  const [c, g] = mk(W, H); const r = rng(31);
  let gr = g.createLinearGradient(0, 0, 0, 480); gr.addColorStop(0, '#8d9496'); gr.addColorStop(1, '#c7c5bb');
  g.fillStyle = gr; g.fillRect(0, 0, W, 480);
  g.fillStyle = '#4b5546';
  for (let x = 0; x < W; x += 22) { const h = 40 + r() * 50; g.beginPath(); g.ellipse(x, 470 - h * .4, 26, h, 0, 0, 7); g.fill(); }
  g.fillStyle = '#b9b09b'; g.fillRect(0, 250, 760, 222);
  g.fillStyle = '#7a3d2e'; g.beginPath(); g.moveTo(-20, 252); g.lineTo(380, 190); g.lineTo(780, 252); g.fill();
  for (let f = 0; f < 3; f++) {
    const y = 270 + f * 66;
    g.fillStyle = '#8b8371'; g.fillRect(0, y + 52, 760, 6);
    for (let x = 18; x < 750; x += 46) { g.fillStyle = '#3d4746'; g.fillRect(x, y + 8, 30, 38); g.fillStyle = 'rgba(200,210,205,.25)'; g.fillRect(x + 2, y + 10, 12, 34); }
  }
  const dx0 = 820, dx1 = 1246;
  g.fillStyle = '#857e6e'; g.fillRect(dx0 - 40, 170, 40, 302);
  for (let y = 190; y < 460; y += 36) { g.fillStyle = '#3e4442'; g.fillRect(dx0 - 28, y, 14, 24); }
  g.fillStyle = '#9d9684'; g.fillRect(dx0 - 6, 170, dx1 - dx0 + 12, 16);
  g.fillStyle = '#7f786a'; g.fillRect(dx0, 186, dx1 - dx0, 286);
  [260, 330, 400, 470].forEach((fy, i) => {
    const top = fy - 62;
    g.fillStyle = '#4a463e'; g.fillRect(dx0, top, dx1 - dx0, 62);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(dx0, top, dx1 - dx0, 10);
    for (let x = dx0 + 40; x < dx1 - 20; x += 52) { g.fillStyle = '#2d3935'; g.fillRect(x, fy - 42, 20, 42); g.fillStyle = '#6c7676'; g.fillRect(x + 26, fy - 36, 16, 14); }
    g.fillStyle = '#b5ad9a'; g.fillRect(dx0, fy, dx1 - dx0, 8);
    if (i !== 1) drawRail(g, dx0, dx1, fy);
    g.fillStyle = '#d8d0bc'; g.font = '600 9px Chakra Petch'; g.fillText('ชั้น ' + (4 - i), dx1 - 34, top + 14);
  });
  gr = g.createLinearGradient(0, 470, 0, H); gr.addColorStop(0, '#8e8b83'); gr.addColorStop(1, '#4f4d48');
  g.fillStyle = gr; g.fillRect(0, 470, W, H - 470);
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2;
  for (let i = -10; i < 20; i++) { g.beginPath(); g.moveTo(640 + i * 80, 470); g.lineTo(640 + i * 260, H); g.stroke(); }
  g.fillStyle = '#a7a295'; g.fillRect(540, 478, 120, 16); g.fillStyle = '#7d7a70'; g.fillRect(560, 466, 80, 14);
  g.fillStyle = '#d8d6d0'; g.fillRect(597, 110, 6, 360); g.fillStyle = '#efe9c8'; g.beginPath(); g.arc(600, 108, 6, 0, 7); g.fill();
  g.fillStyle = '#555'; g.beginPath(); g.moveTo(603, 160); g.lineTo(626, 150); g.lineTo(626, 176); g.closePath(); g.fill();
  FLAG_BG = c;
}
function drawRail(g, dx0, dx1, fy) {
  g.fillStyle = '#a49c89'; g.fillRect(dx0, fy - 20, dx1 - dx0, 4);
  g.fillStyle = 'rgba(164,156,137,.85)'; for (let x = dx0; x < dx1; x += 7) g.fillRect(x, fy - 18, 2.5, 18);
}
function drawThaiFlag(g, x, y, w, h, t) {
  const st = [['#a51931', 1], ['#f1f1f4', 1], ['#2d2a4a', 2], ['#f1f1f4', 1], ['#a51931', 1]], n = 20;
  for (let i = 0; i < n; i++) {
    const u = i / n, off = Math.sin(t * 3 - u * 6) * 4 * u, dx = x + u * w; let acc = 0;
    st.forEach(([c, k]) => { g.fillStyle = c; g.fillRect(dx, y + off + acc * h / 6, w / n + .6, k * h / 6 + .4); acc += k; });
    g.fillStyle = `rgba(0,0,0,${.12 * (1 + Math.sin(t * 3 - u * 6))})`; g.fillRect(dx, y + off, w / n + .6, h);
  }
}
const ROWS = (() => { const r = rng(41), rows = []; [[530, .34, 40], [562, .44, 52], [604, .6, 70], [668, .84, 96], [790, 1.32, 0]].forEach(([y, s, sp], ri) => { const xs = []; if (sp) for (let x = 30 + r() * 20; x < 930; x += sp) xs.push(x + r() * 8); else xs.push(160, 450, 820); rows.push({ y, s, xs, sh: .25 + ri * .06 }); }); return rows; })();
const Flag = {
  t: 0, look: 0, allow: false, susp: 0, raised: 0, fig: null, scold: 0, teacher: null, watching: false, calm: 0, listen: false,
  reset(o = {}) {
    if (!FLAG_BG) buildFlag();
    Object.assign(this, { look: 0, allow: false, susp: 0, scold: 0, raised: 0, calm: 0, listen: false }, o);
    this.fig = { on: false, x: FIG_PATH.x0, ph: 0, a: 0, door: 0 };
    this.teacher = { x: 1080, dir: -1, mode: 'walk', timer: 4, ph: 0 };
  },
  update(dt) {
    this.t += dt;
    const tgt = this.allow && this.scold <= 0 && input.hold ? 1 : 0;
    this.look = damp(this.look, tgt, tgt ? 2.6 : 4, dt);
    this.scold -= dt; this.calm -= dt;
    const T = this.teacher; T.timer -= dt;
    if (T.mode === 'walk') {
      T.x += T.dir * 38 * dt; T.ph += dt * 6;
      if (T.x < 975) T.dir = 1; if (T.x > 1190) T.dir = -1;
      if (T.timer <= 0 && this.calm <= 0) { T.mode = 'pre'; T.timer = .9; AU.cough((T.x - 640) / 800); }
      else if (T.timer <= 0) T.timer = 1;
    } else if (T.mode === 'pre') { if (T.timer <= 0) { T.mode = 'watch'; T.timer = 2 + R() * 1.4; } }
    else if (T.mode === 'watch') { if (T.timer <= 0) { T.mode = 'walk'; T.timer = 3.5 + R() * 3; T.dir = R() < .5 ? -1 : 1; } }
    this.watching = T.mode === 'watch';
    if (this.allow) {
      if (this.watching && this.look > .3) this.susp = clamp(this.susp + dt * 1.1);
      else this.susp = clamp(this.susp - dt * .25);
      if (this.susp >= 1) {
        this.susp = 0; this.scold = 2.6; AU.alert(); jolt(6);
        thought('อาจารย์เวร: “เธอ! หันไปมองอะไร ยืนให้ตรง!”', 2.6, 'red');
      }
    }
    const f = this.fig;
    if (f.on && f.x < FIG_PATH.x1) { f.x += dt * 52; f.ph += dt * 4; }
  },
  draw(g, t) {
    const e = ease(this.look), z = 1 + 2.5 * e, px = lerp(640, 1062, e), py = lerp(360, 300, e);
    g.save(); g.translate(640, 360); g.scale(z, z); g.translate(-px, -py);
    g.drawImage(FLAG_BG, 0, 0);
    g.fillStyle = 'rgba(255,255,255,.12)';
    for (let i = 0; i < 5; i++) { const x = ((t * 6 + i * 300) % 1700) - 200; g.beginPath(); g.ellipse(x, 60 + i * 22, 160, 18, 0, 0, 7); g.fill(); }
    const fy = lerp(436, 116, this.raised);
    drawThaiFlag(g, 603, fy, 62, 40, t);
    const f = this.fig;
    if (f.on) {
      const dx = 1068;
      g.fillStyle = '#000'; g.fillRect(dx, 288, 20, 42);
      g.fillStyle = '#2d3935'; g.fillRect(dx, 288, 20 * (1 - f.door), 42);
      drawGhost(g, f.x, FIG_PATH.y, .082, { t, phase: f.ph, shade: .1, alpha: f.a });
    }
    drawRail(g, 820, 1246, 330);
    g.restore();
    g.save(); g.translate(0, e * 520);
    const T = this.teacher;
    ROWS.forEach((row, ri) => {
      row.xs.forEach((x, i) => drawBack(g, x, row.y, row.s, row.sh, t, i + ri * 7));
      if (ri === 2) drawTeacher(g, T.x, 676, .92, { face: T.mode === 'walk' ? T.dir : 0, moving: T.mode === 'walk', walk: T.ph, glint: T.mode === 'watch', t, shade: .3 });
    });
    g.restore();
    g.fillStyle = 'rgba(30,34,44,.18)'; g.fillRect(0, 0, W, H);
  }
};

/* =====================================================================
   SCENE: STEALTH (dorm cross-section)
   ===================================================================== */
const SW = 2600, FLOORS = [690, 470, 250];
const HIDES = [
  { f: 0, x: 520, k: 'pillar' }, { f: 0, x: 880, k: 'pillar' }, { f: 0, x: 1140, k: 'pillar' }, { f: 0, x: 1380, k: 'pillar' }, { f: 0, x: 1760, k: 'pillar' },
  { f: 1, x: 2120, k: 'rack' }, { f: 1, x: 1660, k: 'rack' }, { f: 1, x: 1180, k: 'rack' }, { f: 1, x: 720, k: 'rack' }
];
const STAIRS = [{ from: 0, bx: 2290, tx: 2490 }, { from: 1, bx: 340, tx: 140 }];
const DOOR304 = { f: 2, x: 1500 };
let ST_BG = null;
function drawHide(g, h) {
  const y = FLOORS[h.f];
  if (h.k === 'pillar') {
    const gr = g.createLinearGradient(h.x - 30, 0, h.x + 30, 0); gr.addColorStop(0, '#2b2a26'); gr.addColorStop(.4, '#4a4840'); gr.addColorStop(1, '#22211e');
    g.fillStyle = gr; g.fillRect(h.x - 30, y - 220, 60, 220);
  } else {
    g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.moveTo(h.x - 48, y); g.lineTo(h.x - 48, y - 170); g.lineTo(h.x + 48, y - 170); g.lineTo(h.x + 48, y); g.stroke();
    for (let i = 0; i < 4; i++) { const cx = h.x - 36 + i * 24; g.fillStyle = i % 2 ? '#bdb8ac' : '#a9a598'; g.beginPath(); g.moveTo(cx - 14, y - 166); g.lineTo(cx + 14, y - 166); g.lineTo(cx + 16, y - 70); g.lineTo(cx - 16, y - 70); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(cx - 16, y - 90, 32, 20); }
  }
}
function buildStealth() {
  const [c, g] = mk(SW, H);
  g.fillStyle = '#1a1c1f'; g.fillRect(0, 0, SW, H);
  FLOORS.forEach((fy, f) => {
    const top = fy - 220;
    const gr = g.createLinearGradient(0, top, 0, fy); gr.addColorStop(0, '#24241f'); gr.addColorStop(1, '#3a3930');
    g.fillStyle = gr; g.fillRect(0, top, SW, 220);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, fy - 26, SW, 26);
    for (let x = 200, k = 0; x < SW - 200; x += 260, k++) {
      g.fillStyle = '#1f2522'; g.fillRect(x, fy - 150, 70, 150);
      g.fillStyle = '#2c3430'; g.fillRect(x + 6, fy - 144, 58, 144);
      g.fillStyle = '#a59f8c'; g.fillRect(x + 18, fy - 176, 34, 14);
      g.fillStyle = '#222'; g.font = '600 11px Chakra Petch'; g.textAlign = 'center'; g.fillText(k === 0 ? 'WC' : String((f + 1) * 100 + k - 1), x + 35, fy - 165);
      g.fillStyle = '#655f52'; g.fillRect(x + 100, fy - 140, 60, 40); g.fillStyle = 'rgba(160,170,160,.2)'; g.fillRect(x + 104, fy - 136, 52, 32);
    }
    g.fillStyle = '#5b574c'; g.fillRect(0, fy, SW, 14);
    g.fillStyle = '#2b2a26'; g.fillRect(0, top - 2, SW, 8);
    for (let x = 160; x < SW; x += 320) { g.fillStyle = '#6b6b66'; g.fillRect(x, top + 6, 90, 6); }
  });
  g.fillStyle = '#8d8c83'; g.fillRect(0, 470, 110, 220);
  const gr2 = g.createLinearGradient(0, 0, 160, 0); gr2.addColorStop(0, 'rgba(200,200,190,.5)'); gr2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr2; g.fillRect(0, 470, 240, 220);
  STAIRS.forEach(s => {
    const y0 = FLOORS[s.from], y1 = FLOORS[s.from + 1], n = 11;
    g.fillStyle = '#121212'; const lx = Math.min(s.bx, s.tx) - 20, rx = Math.max(s.bx, s.tx) + 20; g.fillRect(lx, y1 - 2, rx - lx, 16);
    for (let i = 0; i < n; i++) {
      const u = i / n, x = lerp(s.bx, s.tx, u), y = lerp(y0, y1, u), w = (s.tx - s.bx) / n;
      g.fillStyle = '#4e4b43'; g.fillRect(Math.min(x, x + w), y - (y0 - y1) / n, Math.abs(w) + 1, (y0 - y1) / n + 6);
      g.fillStyle = '#6b675c'; g.fillRect(Math.min(x, x + w), y - (y0 - y1) / n, Math.abs(w) + 1, 3);
    }
    g.strokeStyle = '#777'; g.lineWidth = 3; g.beginPath(); g.moveTo(s.bx, y0 - 70); g.lineTo(s.tx, y1 - 70); g.stroke();
  });
  HIDES.forEach(h => drawHide(g, h));
  g.fillStyle = '#b8955a'; g.fillRect(DOOR304.x - 4, FLOORS[2] - 156, 78, 6);
  ST_BG = c;
}
const Stealth = {
  t: 0, done: false, cam: 0, flick: 1, hint: '', caught: 0, ghostGone: false, ghostVis: 0, chk: { f: 0, x: 60 },
  reset() {
    if (!ST_BG) buildStealth();
    Object.assign(this, { done: false, caught: 0, ghostGone: false, ghostVis: 0, flick: 1, chk: { f: 0, x: 60 }, cam: 0, clockAcc: 0, f2Init: false, range: 400, catches: 0 });
    this.p = { x: 60, f: 0, y: FLOORS[0], hidden: false, climb: null, ph: 0, moving: false, detect: 0 };
    this.resetTeachers();
  },
  resetTeachers() {
    this.T = [
      { f: 0, x: 1260, face: -1, kind: 'turn', seq: [[-1, 3], [0, 3.6], [1, 3], [0, 3.6]], si: 0, timer: 3, warned: false, ph: 0 },
      { f: 1, x: 1500, face: -1, kind: 'patrol', min: 560, max: 2180, pause: 0, ph: 0 }
    ];
  },
  nearHide() { const p = this.p; return HIDES.find(h => h.f === p.f && Math.abs(h.x - p.x) < 46); },
  update(dt) {
    this.t += dt; const p = this.p;
    if (this.done) return;
    this.clockAcc += dt; if (this.clockAcc > 22 && G.clock < 507) { this.clockAcc = 0; G.clock += 1; }
    if (this.caught > 0) return;
    const k = input.keys, pr = input.pressed;
    const L = k.ArrowLeft || k.KeyA, Rt = k.ArrowRight || k.KeyD, run = k.ShiftLeft || k.ShiftRight;
    p.moving = false;
    if (p.climb) {
      const c = p.climb; c.t += dt / 1.4; const u = ease(clamp(c.t));
      p.x = lerp(c.x0, c.x1, u); p.y = lerp(c.y0, c.y1, u); p.ph += dt * 9; p.moving = true;
      if ((p.ph % Math.PI) < dt * 9) AU.footSoft(0, .2);
      if (c.t >= 1) {
        p.f = c.to; p.y = FLOORS[p.f]; p.climb = null; this.chk = { f: p.f, x: p.x };
        if (p.f === 1 && !this.f2Init) { this.f2Init = true; Object.assign(this.T[1], { x: 1450, face: -1, pause: 0 }); }
      }
    } else {
      if ((pr.ArrowDown || pr.KeyS) && this.nearHide()) { p.hidden = !p.hidden; AU.footSoft(0, .15); if (p.hidden) p.x = this.nearHide().x; }
      let v = (Rt ? 1 : 0) - (L ? 1 : 0);
      if (v && p.hidden) p.hidden = false;
      if (v) {
        const sp = run ? 330 : 165; p.x += v * sp * dt; p.moving = true;
        const p0 = p.ph; p.ph += dt * (run ? 15 : 9);
        if (Math.floor(p0 / Math.PI) !== Math.floor(p.ph / Math.PI)) AU.footSoft((p.x - this.cam - 640) / 800, run ? .4 : .14);
        if (run) this.T.forEach(T => { if (T.f === p.f && Math.abs(T.x - p.x) < 240) { const d = Math.sign(p.x - T.x); if (T.kind === 'turn') { T.face = d; T.timer = 2.2; T.noise = true; } else { T.face = d; T.pause = 1.2; } } });
      }
      const bounds = [[30, 2330], [110, 2540], [110, 2480]][p.f];
      p.x = clamp(p.x, bounds[0], bounds[1]);
      if (pr.ArrowUp || pr.KeyW || pr.Space) {
        const s = STAIRS.find(s => s.from === p.f && Math.abs(p.x - s.bx) < 70);
        if (s) { p.hidden = false; p.climb = { t: 0, x0: p.x, y0: FLOORS[p.f], x1: s.tx, y1: FLOORS[p.f + 1], to: p.f + 1 }; }
        else if (p.f === 2 && Math.abs(p.x - (DOOR304.x + 35)) < 60) { this.done = true; AU.click(); }
      }
    }
    this.T.forEach(T => {
      if (T.kind === 'turn') {
        T.timer -= dt;
        const nx = T.seq[(T.si + 1) % T.seq.length];
        if (!T.warned && T.timer < .8 && nx[0] !== 0) { T.warned = true; AU.cough((T.x - this.cam - 640) / 800); }
        if (T.timer <= 0) { T.si = (T.si + 1) % T.seq.length; T.face = T.seq[T.si][0]; T.timer = T.seq[T.si][1]; T.warned = false; T.noise = false; }
      } else {
        if (T.pause > 0) T.pause -= dt;
        else { T.x += T.face * 70 * dt; T.ph += dt * 6; if (T.x < T.min) { T.x = T.min; T.pause = 1.7; T.face = 1; } if (T.x > T.max) { T.x = T.max; T.pause = 1.7; T.face = -1; } }
      }
    });
    let seen = false;
    if (!p.climb && !p.hidden) this.T.forEach(T => {
      if (T.f !== p.f) return; const dx = p.x - T.x;
      if (T.face !== 0 && Math.sign(dx) === T.face && Math.abs(dx) < this.range) seen = true;
    });
    p.detect = clamp(p.detect + (seen ? dt / .85 : -dt * .9));
    if (this.catches >= 3 && input.pressed.KeyK) { this.done = true; return; }
    if (p.detect >= 1) this.getCaught();
    const nh = this.nearHide(), ns = STAIRS.find(s => s.from === p.f && Math.abs(p.x - s.bx) < 70);
    this.hint = p.climb ? '' : ns ? 'กด ↑ / W เพื่อขึ้นบันได' : (p.f === 2 && Math.abs(p.x - (DOOR304.x + 35)) < 60) ? 'กด ↑ / W เพื่อเข้าห้อง 304' : nh ? (p.hidden ? 'ซ่อนอยู่ — เดินเพื่อออกจากที่ซ่อน' : 'กด ↓ / S เพื่อซ่อน') : '';
    this.cam = damp(this.cam, clamp(p.x - 640, 0, SW - W), 5, dt);
    if (p.f === 2) {
      this.flick = R() < .04 ? 0 : damp(this.flick, 1, 8, dt);
      if (!this.ghostGone) { this.ghostVis = this.flick > .6 ? 1 : 0; if (p.x > 1050) { this.ghostGone = true; AU.whoosh(); this.flick = 0; } }
    }
  },
  async getCaught() {
    this.caught = 1; AU.alert(); jolt(8, .25, '#300');
    thought('อาจารย์เวร: “นั่นใครน่ะ! ปล่อยแถวแล้วต้องไปตึกเรียนสิ!”', 2.4, 'red');
    this.catches++; this.range = Math.max(260, this.range - 45);
    await wait(1.4); await fadeTo(1, .5);
    if (this.catches === 1) thought('เคล็ดลับ: แสงสีเหลือง = สายตาอาจารย์ · ด้านหลังอาจารย์ปลอดภัย · ตอนอาจารย์ก้มจดงาน (…) ไม่มีใครมอง — เดินผ่านได้', 6, 'sys');
    if (this.catches === 3) thought('ติดอยู่ใช่ไหม? กด <kbd>K</kbd> หรือแตะปุ่ม “ข้าม” เพื่อข้ามด่านนี้', 7, 'sys');
    if (this.catches >= 3) $('bSkip').classList.remove('hidden');
    G.clock = Math.min(507, G.clock + 1);
    const p = this.p; p.x = this.chk.x; p.f = this.chk.f; p.y = FLOORS[p.f]; p.hidden = false; p.detect = 0; p.climb = null;
    this.resetTeachers(); this.cam = clamp(p.x - 640, 0, SW - W);
    await fadeTo(0, .5); this.caught = 0;
  },
  draw(g, t) {
    const cam = this.cam, p = this.p;
    g.save(); g.translate(-Math.round(cam), 0);
    g.drawImage(ST_BG, 0, 0);
    g.save(); g.globalCompositeOperation = 'lighter';
    FLOORS.forEach((fy, f) => {
      const top = fy - 220;
      for (let x = 160; x < SW; x += 320) {
        let on = f === 2 ? this.flick : 1; if (f === 2 && x > 1800) on *= .2;
        const gr = g.createRadialGradient(x + 45, top + 10, 5, x + 45, top + 10, 210);
        gr.addColorStop(0, `rgba(200,210,190,${.22 * on})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x - 170, top, 430, 220);
      }
    });
    g.restore();
    this.T.forEach(T => {
      const y = FLOORS[T.f];
      if (T.face !== 0) {
        const ex = T.x + T.face * 14, ey = y - 200;
        const rg = this.range, fx = ex + T.face * rg;
        const gr = g.createLinearGradient(ex, 0, fx, 0); gr.addColorStop(0, 'rgba(255,215,140,.32)'); gr.addColorStop(1, 'rgba(255,215,140,.12)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(ex, ey); g.lineTo(fx, y - 210); g.lineTo(fx, y); g.lineTo(ex, y - 120); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,215,140,.55)'; g.lineWidth = 2; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(fx, y - 210); g.lineTo(fx, y); g.stroke(); g.setLineDash([]);
      }
      drawTeacher(g, T.x, y, .48, { face: T.face, busy: T.face === 0, moving: T.kind === 'patrol' && T.pause <= 0, walk: T.ph, t, shade: .35, glint: T.face !== 0 });
      if (T.face === 0 && T.kind === 'turn') { g.fillStyle = T.timer < .8 ? 'rgba(255,120,90,.95)' : 'rgba(255,255,255,.75)'; g.font = '600 17px Sarabun'; g.textAlign = 'center'; g.fillText(T.timer < .8 ? '! กำลังจะหันมา' : '… ก้มจดงาน', T.x, y - 212); }
    });
    if (p.f === 2 && !this.ghostGone && this.ghostVis) drawGhost(g, 2360, FLOORS[2], .36, { t, tilt: .35, shade: .55, alpha: .85 });
    drawStudent(g, p.x, p.y, .42, { shade: p.hidden ? .8 : .3, moving: p.moving, walk: p.ph, t, alpha: p.hidden ? .5 : 1 });
    if (p.hidden) { const h = this.nearHide(); if (h) drawHide(g, h); }
    if (p.detect > .02) {
      g.fillStyle = `rgba(255,${120 - p.detect * 100},80,${.5 + p.detect * .5})`; g.font = `700 ${22 + p.detect * 18}px Sarabun`; g.textAlign = 'center';
      g.fillText('!', p.x, p.y - 170 - p.detect * 10);
    }
    if (p.f === 2) {
      const dx = DOOR304.x; g.fillStyle = `rgba(230,180,110,${.25 + .2 * Math.sin(t * 3)})`; g.fillRect(dx - 4, FLOORS[2] - 156, 78, 4);
    }
    g.restore();
    const dk = p.f === 2 ? .35 + (1 - this.flick) * .4 : .25;
    g.fillStyle = `rgba(3,4,8,${dk})`; g.fillRect(0, 0, W, H);
  }
};

/* =====================================================================
   SCENES: TITLE / BLACK
   ===================================================================== */
const TitleScene = {
  t: 0, eyeT: 4, eye: 0,
  update(dt) { this.t += dt; this.eyeT -= dt; if (this.eyeT <= 0) { this.eye = 1; this.eyeT = 6 + R() * 5; } this.eye = damp(this.eye, 0, 3.5, dt); },
  draw(g, t) {
    g.fillStyle = '#050403'; g.fillRect(0, 0, W, H);
    const x0 = 290, w = 700, y0 = 470, n = 4, sl = 26, gp = 18;
    for (let i = 0; i < n; i++) {
      const y = y0 + i * (sl + gp);
      const gr = g.createLinearGradient(0, y + sl, 0, y + sl + gp); gr.addColorStop(0, 'rgba(120,110,90,.35)'); gr.addColorStop(1, 'rgba(60,55,45,.2)');
      g.fillStyle = gr; g.fillRect(x0, y + sl, w, gp);
      if (this.eye > .05 && i === 1 && TEX.eyes3) { g.save(); g.globalAlpha = this.eye * .9; g.beginPath(); g.rect(x0, y + sl, w, gp); g.clip(); g.drawImage(TEX.eyes3, 640 - 230, y + sl - 38, 460, 150); g.restore(); }
      g.fillStyle = '#1a140f'; g.fillRect(x0, y, w, sl); g.fillStyle = 'rgba(200,180,140,.12)'; g.fillRect(x0, y, w, 1.5);
    }
  }
};
const Black = { draw() { } };

/* =====================================================================
   SCRIPT
   ===================================================================== */
const holdTxt = what => `${HOLD()} — ${what}`;
async function peekFor(sec, promptTxt) {
  let acc = 0, shown = false;
  await until(() => {
    if (Inside.peek > .8) { acc += DT; if (shown) { prompt(null); shown = false; } }
    else if (!shown) { prompt(promptTxt); shown = true; }
    return acc >= sec;
  });
  prompt(null);
}

async function prologue() {
  await card({
    role: 'senior', kick: 'บทนำ', loc: 'ห้อง 304 · หอพักหญิงชั้น 3', from: 444, sub: 'เช้าวันธรรมดา อีก 6 นาที กริ่งเข้าแถวจะดัง',
    swap: () => { setScene(Room); Room.reset('prologue'); showHUD(true); AU.set('room', .25); AU.set('birds', 1); AU.set('drone', .05); AU.muffle(18000); touchMode('none'); }
  });
  tlMark('senior', 'เช้าที่หอพัก');
  await say('', 'โรงเรียนของเราเป็นโรงเรียนประจำ — ทุกเช้าต้องลงไปเข้าแถวให้ทัน ใครมาสายหรือโดดเข้าแถว จะถูกทำโทษหน้าเสาธง');
  clockTo(445.5, 4);
  await say('มิ้นท์', 'กิ๊ฟ! ยังแต่งตัวไม่เสร็จอีกเหรอ... วันนี้มีอาจารย์เวรขึ้นมาตรวจนะ ไม่กลัวโดนจับได้เหรอ?');
  clockTo(447, 4);
  await say('กิ๊ฟ', 'ไม่ทันแล้วอะ... งั้นเราจะแอบในตู้เสื้อผ้า พวกแกล็อคตู้ไว้นะ จะได้ทำเหมือนว่าไม่มีใครอยู่..');
  clockTo(448.5, 4);
  await say('พี่ (คุณ)', 'เข้าแถวนานนะ จะรอไหวเหรอ ในตู้มันร้อนนะเว้ย!');
  clockTo(449.6, 4);
  await say('กิ๊ฟ', 'ไหวน่าพี่! เข้าแถวเสร็จแล้ว รีบมาเปิดให้ด้วยนะ!');
  hideDialog();
  await clockTo(450, .6);
  AU.bell(.5); jolt(4); caption('กริ่งเข้าแถวดัง — 07:30', 3);
  tlMark('senior', 'กริ่งเข้าแถว · ล็อกกิ๊ฟไว้ในตู้');
  await wait(.8);
  const gf = Room.gift; gf.moving = true;
  await Promise.all([tween(gf, 'x', W1.x + 95, 1.1), tween(gf, 'base', 610, 1.1), tween(gf, 's', 1.0, 1.1)]);
  gf.moving = false;
  AU.creak(.9, .25); await tween(Room, 'w1Open', 1, .6);
  gf.state = 'inside'; gf.base = 596; gf.s = .95;
  await wait(.5); await tween(gf, 'a', .25, .4);
  AU.creak(.7, .2); await tween(Room, 'w1Open', 0, .5); AU.doorClose(true);
  gf.state = 'gone';
  Room.hot = W1;
  prompt('คลิกที่ตู้ของกิ๊ฟ (ใบติดประตู) เพื่อล็อกกุญแจ');
  await until(() => { const c = input.click; return (c && c.x >= W1.x && c.x <= W1.x + W1.w && c.y >= W1.y && c.y <= W1.y + W1.h) || input.pressed.Enter || input.pressed.Space; });
  Room.hot = null; prompt(null); AU.keyTurn();
  $('inv').classList.remove('hidden');
  await wait(.6);
  await say('กิ๊ฟ (ในตู้)', '...รีบกลับมานะ', { speed: 18 });
  hideDialog();
  for (let i = 0; i < 10; i++) AU.footSoft(R() - .5, .35 - i * .03), await wait(.14);
  await fadeTo(1, .8);
}

async function giftPart1() {
  await card({
    role: 'gift', kick: 'ขณะเดียวกัน', loc: 'ในตู้เสื้อผ้า — ถูกล็อกจากด้านนอก', sub: 'ทุกคนวิ่งลงไปเข้าแถวกันหมดแล้ว',
    swap: () => { setScene(Inside); Inside.reset({ heat: .1 }); AU.muffle(800); AU.set('birds', .4); AU.set('room', .35); AU.set('drone', .14); AU.lv.breath = .55; AU.lv.breathRate = .3; AU.lv.hb = .25; AU.lv.hbRate = 72; touchMode('hold'); }
  });
  await thought('มืด... อบ... แต่ยังพอมีช่องให้หายใจ', 3.4);
  await thought('ช่องระบายอากาศอยู่เหนือหน้าผากหน่อยนึง', 3);
  Inside.allow = true;
  prompt(holdTxt('ค่อยๆ ลุกขึ้นมองลอดช่องตู้'));
  await until(() => Inside.peek > .9);
  prompt(null);
  await thought('ห้องว่างเปล่า... ทุกคนลงไปหมดแล้ว', 3);
  prompt('ปล่อย เพื่อนั่งลง');
  await Promise.race([until(() => Inside.peek < .25), wait(5)]);
  prompt(null);
  meter('ความอบอ้าวในตู้', Inside.heat);
  const hk = () => meter('', Inside.heat); hooks.push(hk);
  tween(Inside, 'heat', .4, 22, t => t);
  const c = clockTo(465, 22);
  await wait(2.5); AU.set('pa', .14); await thought('เสียงไมค์หน้าเสาธงแว่วมาไกลๆ', 3.2);
  await wait(3); await thought('ร้อน... เหงื่อเริ่มไหลแล้ว', 3.2);
  await wait(3.5); await thought('อีกตั้งนานกว่าจะเลิกแถว... ทนไว้นะ กิ๊ฟ', 3.4);
  await c;
  hooks.splice(hooks.indexOf(hk), 1);
}

async function seniorPart1() {
  await card({
    role: 'senior', kick: 'ขณะเดียวกัน', loc: 'ลานเสาธง — ยืนเข้าแถว', sub: 'หอพักอยู่ทางขวา ห้อง 304 อยู่ชั้น 3',
    swap: () => { setScene(Flag); Flag.reset({ raised: 0, calm: 3 }); AU.muffle(18000, .05); AU.lv.breath = 0; AU.lv.hb = 0; AU.set('room', .05); AU.set('pa', .3); AU.set('birds', 1); AU.set('drone', .06); touchMode('hold'); }
  });
  await say('มิ้นท์', '(กระซิบ) พี่... กิ๊ฟจะไหวไหมอะ ในตู้มันร้อนมากเลยนะ');
  await say('พี่ (คุณ)', '(กระซิบ) ทนอีกนิด... เลิกแถวแล้วรีบขึ้นไปเปิดให้');
  hideDialog();
  $('watch').classList.remove('hidden');
  const hk = () => { $('watch').classList.toggle('on', Flag.watching); $('watchTxt').textContent = Flag.watching ? 'อาจารย์เวรกำลังมองมา!' : 'อาจารย์เวรไม่ได้มอง'; meter('อาจารย์เวรสงสัย', Flag.susp); };
  hooks.push(hk);
  Flag.allow = true;
  prompt(holdTxt('เหลียวมองหอพัก · ปล่อยเมื่ออาจารย์เวรหันมา'));
  const c = clockTo(469.5, 16);
  await wait(4); await thought('ห้องเราอยู่ชั้น 3... เงียบดี', 3);
  await c;
  prompt(holdTxt('มองขึ้นไปที่ทางเดินชั้น 3'));
  await until(() => Flag.look > .85);
  prompt(null);
  Flag.calm = 9; Flag.teacher.mode = 'walk'; Flag.teacher.timer = 9;
  G.clock = 470;
  Flag.fig.on = true; tween(Flag.fig, 'a', 1, .8);
  tlMark('senior', 'เห็นผู้หญิงเดินไปห้อง 304');
  await thought('มีคนเดินอยู่ที่ทางเดินชั้น 3...', 2.6);
  await until(() => Flag.fig.x >= FIG_PATH.x1);
  await tween(Flag.fig, 'door', 1, .7);
  await thought('เสื้อขาว กระโปรงดำ... เดินเข้าห้องเรา — อาจารย์เวรขึ้นไปตรวจแล้ว!', 3.2);
  await tween(Flag.fig, 'a', 0, .8);
  await tween(Flag.fig, 'door', 0, .6);
  await thought('กิ๊ฟ... อย่าส่งเสียงนะ', 2.6);
  Flag.allow = false;
  hooks.splice(hooks.indexOf(hk), 1);
  $('watch').classList.add('hidden'); meter(null);
}

async function giftPart2() {
  await card({
    role: 'gift', kick: 'ขณะเดียวกัน', loc: 'ในตู้เสื้อผ้า', sub: 'ผ่านไปประมาณ 20 นาทีแล้ว',
    swap: () => { setScene(Inside); Inside.reset({ heat: .42 }); AU.muffle(900); AU.set('pa', .1); AU.set('birds', .2); AU.set('room', .3); AU.set('drone', .2); AU.lv.breath = .6; AU.lv.breathRate = .34; AU.lv.hb = .3; AU.lv.hbRate = 80; touchMode('hold'); }
  });
  meter('ความอบอ้าวในตู้', Inside.heat);
  thought('...เสียงเดิน', 2.4);
  for (let i = 0; i < 9; i++) { AU.footHeavy(.9 - i * .08, .12 + i * .05); await wait(.72); }
  await thought('ดังมาก... ต้องเป็นอาจารย์เวรที่ชอบมาจับเด็กโดดแถวแน่ๆ', 3);
  await wait(1);
  AU.creak(2.2, .5); caption('แอ๊ดดดด..', 2.6);
  AU.lv.hb = .5; AU.lv.hbRate = 100; AU.set('tens', .02);
  tlMark('gift', 'ประตูห้องเปิด');
  await tween(Inside, 'door', 1, 2);
  prompt('อย่าเพิ่งมอง! นั่งยองๆ นิ่งไว้', true);
  const gh = Inside.gh;
  Object.assign(gh, { on: true, x: 150, dir: 1, pacing: true });
  await wait(2); prompt(null);
  clockTo(473, 12);
  await thought('ไม่เจอใครแล้ว... ทำไมยังไม่ออกไป?', 3.4);
  await wait(1.5);
  await thought('เสียงเดินลงส้นเท้าหนักๆ วนอยู่แถวหน้าตู้...', 3.6);
  await wait(1);
  Inside.allow = true;
  prompt(holdTxt('ค่อยๆ ลุกขึ้นแอบมอง'));
  await until(() => Inside.peek > .9);
  prompt(null);
  await peekFor(1.6, holdTxt('ลุกขึ้นมอง'));
  thought('ผู้หญิง... ผมยาวประบ่าปิดหน้าปิดตา ใส่ชุดคอกลมสีขาวเก่าๆ กระโปรงดำ', 4.2);
  await peekFor(3.6, holdTxt('ลุกขึ้นมอง'));
  thought('ถ้าเป็นอาจารย์เวรมาตรวจ แล้วไม่เจออะไร ก็ควรจะลงไปได้แล้วไม่ใช่เหรอ!?', 3.8);
  await peekFor(2.8, holdTxt('ลุกขึ้นมอง'));
  gh.stopAt = gh.x < 620 ? 620 : 660; gh.dir = gh.x < 620 ? 1 : -1;
  await until(() => !gh.pacing);
  AU.set('drone', 0, .05); AU.set('room', 0, .05); AU.set('pa', 0, .05); AU.lv.hb = .7; AU.lv.hbRate = 128;
  thought('...เธอหยุดเดิน!', 2.2, 'red');
  $('bHand').classList.remove('hidden');
  prompt('เอามือปิดปาก! กด <kbd>F</kbd> หรือแตะ ✋', true);
  input.pressed.KeyF = false;
  const covered = await Promise.race([until(() => input.pressed.KeyF).then(() => true), wait(2).then(() => false)]);
  $('bHand').classList.add('hidden'); prompt(null);
  if (covered) { tween(Inside, 'hand', 1, .25); AU.lv.breath = 0; AU.nz({ dur: .2, vol: .15, type: 'lowpass', f: 600, bus: 'dry' }); }
  else { AU.gasp(); jolt(4); thought('(หลุดเสียงหายใจออกไป...)', 2, 'red'); }
  await wait(covered ? 1 : .4);
  if (Inside.peek < .8) { prompt(holdTxt('มองต่อ...')); await until(() => Inside.peek > .85); prompt(null); }
  Inside.allow = true; Inside.force = 1;
  AU.neckCrack(); AU.riser(covered ? 2.05 : 1.35);
  await Promise.all([tween(gh, 'tilt', 1, covered ? 2 : 1.3, easeIO), tween(gh, 's', 1.9, 2, easeIO), tween(gh, 'x', 600, 2), tween(gh, 'base', 1090, 2)]);
  gh.reveal = 1; AU.stinger(.8, 'sting1'); jolt(16, .6, '#d8d0c0');
  tlMark('gift', 'ใบหน้าเละครึ่งซีก แววตาขาวโพลน');
  thought('ใบหน้าเละไปครึ่งซีก แววตาขาวโพลน — มันไม่ใช่คน!', 3, 'scare');
  tween(gh, 'push', 1, 2.4);
  await wait(1.1);
  Inside.force = null;
  prompt('นั่งลง!! ปล่อยปุ่ม', true);
  await Promise.race([until(() => Inside.peek < .3), wait(2)]);
  Inside.allow = false; prompt(null);
  AU.set('tens', .05);
  await wait(.4);
  gh.reveal = 0; gh.on = false;
  await thought('ขอให้ไปเถอะ... ขอให้ไปจากตรงนี้เสียที...', 4);
  await clockTo(478, 4);
  AU.doorClose(true); caption('เสียงประตูปิดลงเบาๆ', 2.6);
  tween(Inside, 'door', 0, .8);
  tlMark('gift', 'ประตูปิดลงเบาๆ');
  await wait(1.6);
  tween(Inside, 'hand', 0, .6);
  AU.lv.breath = .7; AU.lv.breathRate = .55; AU.lv.hbRate = 110; AU.set('drone', .18, 1);
  await thought('น้ำตาเริ่มไหล... อยากให้พี่ๆ กลับมาไวๆ', 3.6);
  await clockTo(480, 2);
  AU.lv.anthem = 1; caption('เพลงชาติแว่วมาจากหน้าเสาธง — 08:00', 4);
  tlMark('gift', 'เพลงชาติ 08:00');
  await thought('แปดโมงแล้ว... ผู้หญิงคนนั้นออกไปหรือยังนะ?', 3.6);
  await clockTo(484, 5);
  AU.lv.anthem = 0;
  Inside.allow = true;
  prompt(holdTxt('อยากรู้ว่าเธอออกไปหรือยัง... ค่อยๆ ลุกขึ้นมองอีกครั้ง'));
  AU.set('drone', 0, 1.2); AU.set('room', .08, 1); AU.lv.breath = .35; AU.lv.hbRate = 120;
  await until(() => Inside.peek > .72);
  prompt(null);
  Inside.eyes = 1; G.clock = 485;
  AU.stinger(.95, 'sting2'); jolt(20, .7, '#fff');
  tlMark('gift', 'ดวงตาจ้องกลับเข้ามา · กรี๊ด');
  thought('มีดวงตาคู่หนึ่ง มองลอดกลับเข้ามา!!!', 3, 'scare');
  tween(Inside, 'eyesPush', 1, 2);
  await wait(.35); AU.scream(); jolt(10);
  await wait(1.4);
  Inside.allow = false; Inside.force = 0;
  AU.lv.hb = .8; AU.lv.hbRate = 150; AU.lv.breath = .8; AU.lv.breathRate = .8;
  await wait(1.2);
  await thought('กรี๊ดสุดเสียง... แต่ไม่มีใครได้ยินเลย', 3);
  Inside.eyes = 0; Inside.force = null;
  Inside.banging = true; Inside.bangT = .2;
  prompt(holdTxt('พนมมือภาวนา'));
  const hk = () => meter('ความตื่นตระหนก', Inside.panic); hooks.push(hk);
  let blackouts = 0;
  const hk2 = () => { if (Inside.panic >= 1) { Inside.panic = .55; blackouts++; FX.flash = 1; FX.flashCol = '#000'; AU.gasp(); } }; hooks.push(hk2);
  tween(Inside, 'heat', .95, 16);
  const cc = clockTo(490, 16);
  await wait(3); await thought('เธอทุบตู้... เหมือนพยายามจะเปิดให้ได้', 3.4);
  await wait(2); await thought('หายใจไม่ออก... เหมือนจะเป็นลม', 3.2);
  await wait(2); await thought('ได้แต่นั่งพนมมือร้องไห้อยู่ในนั้น... จนหมดแรง', 3.4);
  await cc;
  prompt(null);
  hooks.splice(hooks.indexOf(hk), 1); hooks.splice(hooks.indexOf(hk2), 1);
  await fadeTo(1, 1.4);
  Inside.banging = false;
}

async function seniorPart2() {
  await card({
    role: 'senior', kick: 'ขณะเดียวกัน', loc: 'ลานเสาธง', sub: 'เคารพธงชาติเสร็จแล้ว — ผอ. กำลังอบรมหน้าเสาธง',
    swap: () => { setScene(Flag); Flag.reset({ raised: 1, calm: 4 }); AU.silence(.05); AU.muffle(18000, .05); AU.set('pa', .34); AU.set('birds', 1); AU.set('room', .04); touchMode('hold'); }
  });
  await say('มิ้นท์', '(กระซิบ) พี่... จะเกือบชั่วโมงแล้วนะ กิ๊ฟจะหายใจออกไหม');
  await say('พี่ (คุณ)', '(กระซิบ) เดี๋ยวพี่ลองฟังดู...');
  hideDialog();
  $('watch').classList.remove('hidden');
  const hk = () => { $('watch').classList.toggle('on', Flag.watching); $('watchTxt').textContent = Flag.watching ? 'อาจารย์เวรกำลังมองมา!' : 'อาจารย์เวรไม่ได้มอง'; meter('อาจารย์เวรสงสัย', Flag.susp); };
  hooks.push(hk);
  Flag.allow = true;
  prompt(holdTxt('เหลียวมองและเงี่ยหูฟังทางหอพัก'));
  let acc = 0;
  await until(() => { if (Flag.look > .8) acc += DT; return acc > 2.8; });
  AU.set('pa', .12, .6);
  prompt(null);
  await thought('หอพักเงียบสนิท... ไม่มีเสียงอะไรเลย', 3.2);
  tlMark('senior', 'ไม่มีใครได้ยินเสียงอะไร');
  await thought('...กิ๊ฟคงหลับไปแล้วมั้ง', 3);
  Flag.allow = false; AU.set('pa', .34, .6);
  hooks.splice(hooks.indexOf(hk), 1); $('watch').classList.add('hidden'); meter(null);
  thought('ผอ. อบรมยาวเหยียด... เวลาผ่านไปช้าเหลือเกิน', 4.5);
  await clockTo(505, 5.5);
  AU.set('pa', 0, .2); AU.bell(.5); caption('ปล่อยแถว — 08:25', 3); jolt(3);
  tlMark('senior', 'ปล่อยแถว 08:25');
  await wait(1);
  await say('มิ้นท์', 'พี่! อาจารย์เวรคุมอยู่ในหอ ปล่อยแถวแล้วทุกคนต้องไปตึกเรียนเลย ห้ามขึ้นหอ!');
  await say('พี่ (คุณ)', 'กุญแจอยู่กับพี่... พี่จะแอบขึ้นไปเอง');
  hideDialog();
  await fadeTo(1, 1);
}

async function stealthPart() {
  await card({
    role: 'senior', kick: 'แอบขึ้นหอ', loc: 'หอพักหญิง — ไปให้ถึงห้อง 304 ชั้น 3', sub: 'อย่าให้อาจารย์เวรเห็น · หลบในที่ซ่อนเมื่อแสงไฟฉายหันมา',
    swap: () => { setScene(Stealth); Stealth.reset(); AU.silence(.05); AU.set('room', .3); AU.set('drone', .08); AU.lv.hb = .2; AU.lv.hbRate = 90; touchMode('stealth'); }
  });
  const isT = document.body.classList.contains('touch');
  thought(isT ? 'ปุ่ม ◀ ▶ เดิน · “ซ่อน” หลังเสา/ราวผ้า · “ขึ้น” ขึ้นบันได' : '<kbd>←</kbd><kbd>→</kbd> เดิน · <kbd>↓</kbd> ซ่อนหลังเสา/ราวผ้า · <kbd>↑</kbd> ขึ้นบันได · <kbd>Shift</kbd> วิ่ง (มีเสียง!)', 6, 'sys');
  wait(6.5).then(() => thought('แสงสีเหลือง = สายตาอาจารย์ · ด้านหลังอาจารย์ปลอดภัย · ตอนก้มจดงานเดินผ่านได้', 5, 'sys'));
  let lastHint = null, f3 = false;
  const hk = () => {
    if (Stealth.hint !== lastHint) { lastHint = Stealth.hint; prompt(Stealth.hint || null); }
    if (!f3 && Stealth.p.f === 2) { f3 = true; AU.set('drone', .22, 1); AU.lv.hbRate = 115; thought('ชั้น 3... ไฟกระพริบ', 2.6); }
  };
  hooks.push(hk);
  await until(() => Stealth.done);
  hooks.splice(hooks.indexOf(hk), 1); prompt(null); $('bSkip').classList.add('hidden');
  G.clock = Math.max(G.clock, 508);
  tlMark('senior', 'ถึงห้อง 304');
  await fadeTo(1, .8);
}

async function rescuePart() {
  touchMode('none');
  setScene(Room); Room.reset('rescue'); Room.mint.x = 1000; Room.mint.base = 670;
  AU.set('room', .22); AU.set('drone', .12); AU.lv.hb = .3; AU.lv.hbRate = 100;
  await fadeTo(0, 1);
  await thought('ในห้อง... เงียบสนิท', 2.6);
  Room.hot = W1;
  prompt('คลิกที่ตู้ใบติดประตู เพื่อไขกุญแจ');
  await until(() => { const c = input.click; return (c && c.x >= W1.x && c.x <= W1.x + W1.w && c.y >= W1.y && c.y <= W1.y + W1.h) || input.pressed.Enter || input.pressed.Space; });
  Room.hot = null; prompt(null);
  AU.keyTurn(); $('inv').classList.add('hidden');
  await wait(.7);
  AU.creak(1.6, .35);
  await tween(Room, 'w1Open', 1, 1.5, easeIO);
  tlMark('senior', 'เปิดตู้ — กิ๊ฟหายใจรวยริน');
  await say('', 'กิ๊ฟอยู่ในสภาพนั่งคุดคู้ เหงื่อแตกท่วมตัว และหายใจรวยริน...');
  await say('พี่ (คุณ)', 'กิ๊ฟ!! ได้ยินพี่ไหม!');
  hideDialog();
  const giftRect = { x: W1.x, y: W1.y + 200, w: W1.w, h: 236 };
  Room.hot = giftRect;
  prompt('คลิกที่กิ๊ฟ เพื่อดึงออกมาจากตู้');
  await until(() => { const c = input.click; return (c && c.x >= giftRect.x && c.x <= giftRect.x + giftRect.w && c.y >= giftRect.y && c.y <= giftRect.y + giftRect.h) || input.pressed.Enter || input.pressed.Space; });
  Room.hot = null; prompt(null);
  const gf = Room.gift; gf.state = 'sit'; gf.x = 560; gf.base = 660; gf.s = 1.05; gf.jit = 1.2;
  jolt(3); AU.footSoft(0, .4);
  Room.fan = 1; AU.set('fan', .2);
  await say('', 'พวกเรารีบหายาดม ยาหม่อง เปิดพัดลมให้...');
  AU.lv.sob = .9;
  await say('', 'สักพัก กิ๊ฟก็ร้องไห้ออกมาเสียงดัง');
  hideDialog();
  Room.hot = { x: 480, y: 380, w: 170, h: 280 };
  prompt('รีบปิดปากกิ๊ฟ! เดี๋ยวอาจารย์ได้ยิน (คลิก)', true);
  await until(() => input.click || input.pressed.Enter || input.pressed.Space);
  Room.hot = null; prompt(null);
  gf.cover = true; AU.lv.sob = .25;
  await say('พี่ (คุณ)', 'กิ๊ฟเป็นอะไร? ใจเย็นๆ ตั้งสติก่อน พวกพี่มาแล้ว..');
  hideDialog();
  const lookH = () => { gf.look = Math.sin(Room.t * 2.4) * 1.2; }; hooks.push(lookH);
  await thought('กิ๊ฟตัวสั่น หันซ้ายทีขวาที... เหมือนกลัวอะไรบางอย่าง', 3.4);
  gf.cover = false; AU.lv.sob = .4;
  await say('กิ๊ฟ', '...ออกไปจากห้องนี้ก่อนได้ไหม?', { speed: 16 });
  hideDialog();
  hooks.splice(hooks.indexOf(lookH), 1);
  await fadeTo(1, 1.6);
  AU.silence(1); AU.set('fan', 0);
}

async function endingPart() {
  showHUD(false); setScene(Black);
  await fadeTo(0, .2);
  const lines = [
    'ที่ชั้นล่าง กิ๊ฟเริ่มเล่าทุกอย่างให้พวกเราฟัง...',
    'เสียงเดินลงส้นเท้าหนักๆ — ผู้หญิงผมยาวปิดหน้า — ใบหน้าเละครึ่งซีก แววตาขาวโพลน',
    'และดวงตาคู่นั้น... ที่มองลอดกลับเข้ามาในตู้',
    'กิ๊ฟบอกว่า ช่วงเวลานั้นมันผ่านไปช้ามาก<br>และคงจะจำไปจนวันตาย',
    'หลังจากนั้นไม่นาน กิ๊ฟก็ย้ายโรงเรียนไปเลย...'
  ];
  AU.set('drone', .1, 2);
  for (const l of lines) { await thought(l, 4.4, 'story'); await wait(.9); }
  await fadeTo(1, .6);
  setScene(Room); Room.reset('final'); Room.w1Open = 1;
  AU.set('room', .3); AU.set('drone', .16);
  await fadeTo(0, 2);
  await wait(1.5);
  AU.creak(2.4, .3);
  await tween(Room, 'w1Open', 0, 2.4, easeIO);
  AU.doorClose(true);
  await wait(.8);
  AU.set('tens', .04, 1);
  Room.zx = W1.x + 47; Room.zy = W1.y + 61;
  await tween(Room, 'zoom', 1, 4, easeIO);
  await tween(Room, 'eyes', 1, 1.6);
  await wait(1.2);
  AU.stinger(.8, 'sting1'); jolt(10, .5, '#fff');
  await wait(.15);
  setScene(Black); AU.silence(.05);
  await wait(1.6);
  const list = TL.marks.slice().sort((a, b) => a.m - b.m).map(k => `<div><span class="t">${fmt(k.m)}</span><span class="r" style="color:${ROLES[k.r].acc}">${k.r === 'gift' ? 'กิ๊ฟ' : 'พี่'}</span><span>${k.label}</span></div>`).join('');
  $('endList').innerHTML = list;
  $('end').classList.remove('hidden');
  $('againBtn').onclick = () => location.reload();
}

async function main() {
  setScene(TitleScene);
  $('fade').style.opacity = 0;
  touchMode('none');
  const want = Math.max(0, PARTS.findIndex(p => p.id === QS.get('part')));
  const started = new Promise(r => {
    $('startBtn').onclick = () => r(want);
    buildChapterList($('titleChapters'), i => r(i), want);
  });
  if (want > 0) $('startBtn').textContent = `เริ่มเล่น — บทที่ ${want + 1}: ${PARTS[want].name}`;
  await Promise.all([loadImg('g1', 'assets/ghost1.png'), loadImg('g2', 'assets/ghost2.png'), loadImg('g3', 'assets/ghost3.png')]);
  TEX.face = makeFace(); TEX.eyes = makeEyes(); TEX.eyes3 = makeEyes3(); TEX.face3 = makeFace3();
  const start = await started;
  AU.init(); if (AU.a && AU.a.state === 'suspended') AU.a.resume();
  $('title').classList.add('hidden');
  await fadeTo(1, 1.2);
  prepPart(start);
  $('chapBtn').classList.remove('hidden');
  for (let i = start; i < PARTS.length; i++) { G.part = i; document.body.dataset.stage = PARTS[i].id; await PARTS[i].fn(); }
  $('chapBtn').classList.add('hidden');
  document.body.dataset.stage = 'done';
}

/* ---------------- parts / chapter select ---------------- */
const PARTS = [
  { id: 'prologue', name: 'บทนำ: ล็อกตู้', role: 'senior', time: 444, fn: prologue },
  { id: 'gift1', name: 'มืดและอบ', role: 'gift', time: 450, fn: giftPart1 },
  { id: 'senior1', name: 'หน้าเสาธง', role: 'senior', time: 465, fn: seniorPart1 },
  { id: 'gift2', name: 'เสียงเดิน · ดวงตา', role: 'gift', time: 470, fn: giftPart2 },
  { id: 'senior2', name: 'ไม่มีใครได้ยิน', role: 'senior', time: 490, fn: seniorPart2 },
  { id: 'stealth', name: 'แอบขึ้นหอ', role: 'senior', time: 505, fn: stealthPart },
  { id: 'rescue', name: 'ไขตู้', role: 'senior', time: 508, fn: rescuePart },
  { id: 'ending', name: 'ตอนจบ', role: 'senior', time: 508, fn: endingPart }
];
function buildChapterList(el, onPick, sel = -1) {
  el.innerHTML = '';
  PARTS.forEach((p, i) => {
    const b = document.createElement('button'); b.className = 'ch' + (i === sel ? ' sel' : '');
    b.style.setProperty('--c', ROLES[p.role].acc);
    b.innerHTML = `<b>${i + 1}. ${p.name}</b><i>${fmt(p.time)}</i> · ${p.role === 'gift' ? 'กิ๊ฟ' : 'พี่'}`;
    b.onclick = e => { e.stopPropagation(); onPick(i); };
    el.appendChild(b);
  });
}
function prepPart(i) {
  if (i === 0) return;
  const p = PARTS[i];
  G.clock = p.time;
  showHUD(p.id !== 'ending');
  if (i >= 1 && i <= 6) $('inv').classList.remove('hidden');
  if (p.id === 'rescue') setRole('senior', 'ห้อง 304 · หอพักชั้น 3');
  $('fade').style.transition = 'none'; $('fade').style.opacity = 1;
}
function setPaused(on) {
  if (G.paused === on) return;
  G.paused = on;
  $('chapMenu').classList.toggle('hidden', !on);
  if (on) { buildChapterList($('menuChapters'), i => { location.href = location.pathname + '?part=' + PARTS[i].id; }, G.part ?? -1); holdSrc.clear(); input.hold = false; }
  if (AU.a) on ? AU.a.suspend() : AU.a.resume();
}
$('chapBtn').addEventListener('click', e => { e.stopPropagation(); setPaused(true); });
$('resumeBtn').addEventListener('click', () => setPaused(false));
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('chapBtn').classList.contains('hidden')) setPaused(!G.paused); });

/* ---------------- main loop ---------------- */
const QS = new URLSearchParams(location.search);
const BOT = QS.get('bot') ? 4 : 0, BOTPLAY = QS.get('bot') === '2';
let botT = 0;
window.addEventListener('error', e => { document.body.dataset.err = (document.body.dataset.err || '') + e.message + ' @' + e.lineno + '; '; });
window.addEventListener('unhandledrejection', e => { document.body.dataset.err = (document.body.dataset.err || '') + 'REJ ' + (e.reason && e.reason.stack || e.reason) + '; '; });
function stealthBot() {
  const S = Stealth, p = S.p, k = input.keys; k.ArrowLeft = k.ArrowRight = false;
  if (p.climb || S.caught || S.done) return;
  const goal = p.f === 0 ? 2290 : p.f === 1 ? 340 : DOOR304.x + 35, dir = Math.sign(goal - p.x);
  if (Math.abs(goal - p.x) < 25) { input.pressed.ArrowUp = true; return; }
  const danger = x => S.T.some(T => {
    if (T.f !== p.f) return false; const dx = x - T.x, sd = Math.sign(dx);
    if (Math.abs(dx) > S.range + 70) return false;
    if (T.face === sd) return true;
    if (T.kind === 'turn') { const nx = T.seq[(T.si + 1) % T.seq.length][0]; return T.timer < 1.3 && nx === sd; }
    const toEnd = T.face < 0 ? T.x - T.min : T.max - T.x; return T.face === -sd && toEnd < 90;
  });
  const key = dir > 0 ? 'ArrowRight' : 'ArrowLeft', nx = p.x + dir * 45;
  if (p.hidden) { if (!danger(p.x) && !danger(nx)) k[key] = true; return; }
  if (danger(p.x) || danger(nx)) {
    if (S.nearHide()) { input.pressed.ArrowDown = true; return; }
    const h = HIDES.filter(h => h.f === p.f).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (h) k[h.x > p.x ? 'ArrowRight' : 'ArrowLeft'] = true; return;
  }
  k[key] = true;
}
function botStep(dt) {
  botT += dt;
  const pe = $('prompt'), pt = pe.classList.contains('hidden') ? '' : pe.textContent;
  if (/ปล่อย|นั่งลง|อย่าเพิ่ง/.test(pt)) setHold('bot', false); else if (/ค้าง/.test(pt)) setHold('bot', true);
  if (!$('bHand').classList.contains('hidden')) input.pressed.KeyF = true;
  if (botT > .4) { botT = 0; input.advance = true; if (G.scene === Room && Room.hot) { const h = Room.hot; input.click = { x: h.x + h.w / 2, y: h.y + h.h / 2 }; } }
  if (G.scene === Stealth) { if (BOTPLAY) stealthBot(); else if (Stealth.t > 3) Stealth.done = true; document.body.dataset.catches = Stealth.catches; }
  if (!$('title').classList.contains('hidden') && TEX.face3) $('startBtn').click();
  document.body.dataset.clock = fmt(G.clock); document.body.dataset.sfx = AU.buf ? Object.keys(AU.buf).join(",") : "none";
}
let last = performance.now();
function frame(now) {
  const dt = G.paused ? 0 : Math.min(.05, (now - last) / 1000) * (BOT || 1); last = now; DT = dt; G.time += dt; G.frame++;
  if (G.paused) { input.click = null; input.advance = false; input.pressed = {}; }
  else {
    if (BOT) botStep(dt);
    tickTweens(dt); tickWaiters(dt); hooks.slice().forEach(h => h(dt));
    if (G.scene && G.scene.update) G.scene.update(dt);
    AU.update(dt);
  }
  FX.shake *= Math.exp(-7 * dt); FX.flash *= Math.exp(-4 * dt);
  ctx.setTransform(K, 0, 0, K, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (FX.shake > .2) ctx.translate((R() - .5) * FX.shake, (R() - .5) * FX.shake);
  if (G.scene) G.scene.draw(ctx, G.time);
  ctx.restore();
  postFX(ctx);
  updateHUD();
  input.click = null; input.advance = false; input.pressed = {};
  if (BOT) setTimeout(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* test hook: ?shot=<name> renders a fixed moment for screenshots */
async function shot(name) {
  await Promise.all([loadImg('g1', 'assets/ghost1.png'), loadImg('g2', 'assets/ghost2.png'), loadImg('g3', 'assets/ghost3.png')]);
  TEX.face = makeFace(); TEX.eyes = makeEyes(); TEX.eyes3 = makeEyes3(); TEX.face3 = makeFace3();
  $('title').classList.add('hidden'); const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 0;
  showHUD(true); G.clock = 472;
  const S = {
    room: () => { setRole('senior', 'ห้อง 304'); setScene(Room); Room.reset('prologue'); },
    inside0: () => { setRole('gift', 'ในตู้'); setScene(Inside); Inside.reset({ heat: .5 }); },
    inside1: () => { setRole('gift', 'ในตู้'); setScene(Inside); Inside.reset({ heat: .5, door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 560, pacing: true }); },
    tilt: () => { setScene(Inside); Inside.reset({ door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 600, tilt: .85, s: 1.8, base: 1070 }); },
    reveal: () => { setScene(Inside); Inside.reset({ door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 600, tilt: 1, s: 1.9, base: 1090, reveal: 1, push: .4 }); },
    eyes: () => { setScene(Inside); Inside.reset({}); Inside.force = 1; Inside.peek = 1; Inside.eyes = 1; },
    pray: () => { setScene(Inside); Inside.reset({ heat: .9 }); Inside.banging = true; Inside.pray = 1; Inside.panic = .6; },
    flag: () => { setRole('senior', 'ลานเสาธง'); setScene(Flag); Flag.reset({}); },
    flagzoom: () => { setScene(Flag); Flag.reset({}); Flag.look = 1; Flag.fig.on = true; Flag.fig.a = 1; Flag.fig.x = 1000; },
    stealth: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 900; Stealth.cam = 300; },
    stealth2: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 1700; Stealth.p.f = 1; Stealth.p.y = FLOORS[1]; Stealth.cam = 1100; },
    stealth3: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 700; Stealth.p.f = 2; Stealth.p.y = FLOORS[2]; Stealth.cam = 1320; },
    rescue: () => { setScene(Room); Room.reset('rescue'); Room.w1Open = 1; },
    rescue2: () => { setScene(Room); Room.reset('rescue'); Object.assign(Room.gift, { state: 'sit', x: 560, base: 660, s: 1.05 }); },
    final: () => { setScene(Room); Room.reset('final'); Room.zoom = 1; Room.zx = W1.x + 47; Room.zy = W1.y + 61; Room.eyes = 1; },
    card: () => { setScene(Black); $('card').classList.remove('hidden'); $('cKick').textContent = 'ขณะเดียวกัน'; $('cName').textContent = 'กิ๊ฟ'; $('cTag').textContent = ROLES.gift.tag; $('cLoc').textContent = 'ในตู้เสื้อผ้า'; $('cClock').textContent = '07:50'; $('cSub').textContent = 'ผ่านไปประมาณ 20 นาทีแล้ว'; $('card').style.setProperty('--acc', ROLES.gift.acc); }
  };
  (S[name] || S.room)();
}
const SHOT = QS.get('shot');
if (SHOT) shot(SHOT); else main();
