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
const cvs = $('c'), ctx = cvs.getContext('2d', { alpha: false });
/* quality tiers: 3 desktop · 2 phone default · 1 no bloom · 0 lowest. Drops automatically if frames run slow. */
const COARSE = matchMedia('(pointer:coarse)').matches;
const Q = { tier: (() => { const u = new URLSearchParams(location.search).get('q'); if (u != null) return +u; let t = COARSE ? 2 : 3; try { const v = localStorage.getItem('qtier'); if (v != null) t = Math.min(t, +v); } catch (e) { } return t; })(), dpr: [.7, 1, 1.25, 1.5], ema: 1 / 60, slow: 0 };
const wrap = $('wrap');
let K = 1;
const GL = { on: false };
/* safe-area insets (notch, home indicator) read from CSS env() */
const SAFE = document.createElement('div'); SAFE.id = 'safe'; document.body.appendChild(SAFE);
function insets() { const c = getComputedStyle(SAFE); return [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(v => parseFloat(v) || 0); }
function resize() {
  const [it, ir, ib, il] = insets(), aw = innerWidth - il - ir, ah = innerHeight - it - ib;
  const s = Math.min(aw / W, ah / H);
  wrap.style.marginLeft = (il - ir) / 2 + 'px'; wrap.style.marginTop = (it - ib) / 2 + 'px';
  wrap.style.width = Math.round(W * s) + 'px';
  wrap.style.height = Math.round(H * s) + 'px';
  wrap.style.fontSize = Math.max(16 * s, 9) + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, Q.dpr[Q.tier]);
  K = s * dpr;
  cvs.width = Math.round(W * K); cvs.height = Math.round(H * K);
  if (GL.on) GL.resize();
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 350)); resize();
if (COARSE) document.body.classList.add('touch');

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
  for (let i = 0; i < d.length; i += 4) { const v = 128 + (R() + R() + R() - 1.5) * 150; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 70; }
  g.putImageData(id, 0, 0); GRAIN.push(c);
}
const VIG = (() => {
  const [c, g] = mk(W, H);
  g.setTransform(1, 0, 0, H / W, 0, 0);
  const gr = g.createRadialGradient(W / 2, W / 2, W * .22, W / 2, W / 2, W * .72);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.55, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,.94)');
  g.fillStyle = gr; g.fillRect(0, 0, W, W); return c;
})();

/* ---------------- surface textures (CC0, Poly Haven) ---------------- */
const TEXN = ['wall', 'peel', 'wood', 'paint', 'concrete', 'ground', 'tile'];
function loadTextures() { return Promise.all(TEXN.map(k => loadImg('t_' + k, 'assets/tex/' + k + '.jpg'))); }
const PATC = new WeakMap();
function pat(g, k, sc = 1, rot = 0, ox = 0, oy = 0) {
  const im = IMG['t_' + k]; if (!im) return null;
  let pc = PATC.get(g); if (!pc) PATC.set(g, pc = {});
  const p = pc[k] || (pc[k] = g.createPattern(im, 'repeat'));
  if (p && p.setTransform && window.DOMMatrix) p.setTransform(new DOMMatrix().translateSelf(ox, oy).rotateSelf(rot).scaleSelf(sc, sc));
  return p;
}
/* base colour, then the texture as a detail layer (multiply keeps the paint colour, darkens with the grain) */
function tex(g, k, x, y, w, h, o = {}) {
  g.save();
  if (o.base) { g.fillStyle = o.base; g.fillRect(x, y, w, h); }
  const p = pat(g, k, o.sc || 1, o.rot || 0, o.ox ?? x, o.oy ?? y);
  if (p) { g.globalCompositeOperation = o.op || 'multiply'; g.globalAlpha = o.a ?? 1; g.fillStyle = p; g.fillRect(x, y, w, h); }
  g.restore();
}
function texPath(g, k, path, o = {}) {
  g.save(); path(g); g.clip();
  const b = o.box || [0, 0, W, H];
  tex(g, k, b[0], b[1], b[2], b[3], o);
  g.restore();
}
function vgrad(g, x, y, w, h, stops, op = 'source-over') {
  g.save(); g.globalCompositeOperation = op;
  const gr = g.createLinearGradient(0, y, 0, y + h); stops.forEach(([p, c]) => gr.addColorStop(p, c));
  g.fillStyle = gr; g.fillRect(x, y, w, h); g.restore();
}
function hgrad(g, x, y, w, h, stops, op = 'source-over') {
  g.save(); g.globalCompositeOperation = op;
  const gr = g.createLinearGradient(x, 0, x + w, 0); stops.forEach(([p, c]) => gr.addColorStop(p, c));
  g.fillStyle = gr; g.fillRect(x, y, w, h); g.restore();
}
/* water stains, drips and mould on a wall */
function stains(g, x, y, w, h, seed, k = 1) {
  const r = rng(seed); g.save(); g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 14 * k; i++) {
    const cx = x + r() * w, cy = y + r() * h * .5, rx = 30 + r() * 140, ry = 20 + r() * 90;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
    const a = .1 + r() * .22; gr.addColorStop(0, `rgba(120,108,72,${a})`); gr.addColorStop(.7, `rgba(150,140,100,${a * .5})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy); g.fillRect(cx - rx, cy - rx, rx * 2, rx * 2); g.restore();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 26 * k; i++) {
    const sx = x + r() * w, sy = y + r() * h * .25, len = 40 + r() * h * .7;
    const gr = g.createLinearGradient(0, sy, 0, sy + len); gr.addColorStop(0, `rgba(90,80,55,${.18 + r() * .25})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = gr; g.lineWidth = 1 + r() * 3.5;
    g.beginPath(); g.moveTo(sx, sy); g.bezierCurveTo(sx + r() * 4 - 2, sy + len * .3, sx + r() * 6 - 3, sy + len * .7, sx + r() * 4 - 2, sy + len); g.stroke();
  }
  for (let i = 0; i < 40 * k; i++) { g.fillStyle = `rgba(40,48,30,${.05 + r() * .12})`; g.beginPath(); g.arc(x + r() * w, y + h - r() * h * .35, 1 + r() * 9, 0, 7); g.fill(); }
  g.restore();
}
/* perspective floor: texture strips that compress toward the horizon */
function floorTex(g, k, y0, y1, o = {}) {
  const im = IMG['t_' + k];
  if (o.base) { g.fillStyle = o.base; g.fillRect(0, y0, W, y1 - y0); }
  if (!im) return;
  g.save(); g.globalCompositeOperation = o.op || 'multiply'; g.globalAlpha = o.a ?? 1;
  const p = g.createPattern(im, 'repeat'); let v = 0;
  for (let y = y0; y < y1; y += 2) {
    const t = (y - y0) / (y1 - y0), sx = lerp(o.far ?? .32, o.near ?? 1.25, t), sy = sx * lerp(.28, .75, t);
    if (p.setTransform) p.setTransform(new DOMMatrix().translateSelf(o.cx ?? 640, y).scaleSelf(sx, sy).translateSelf(o.u ?? 0, -v).rotateSelf(o.rot || 0));
    g.fillStyle = p; g.fillRect(0, y, W, 2.2); v += 2 / sy;
  }
  g.restore();
}

/* ---------------- light map ----------------
   Scenes draw their surfaces bright and neutral, then call lit() with an ambient colour and the light sources.
   The light map is drawn at quarter resolution (soft falloff for free) and multiplied over the frame. */
const LMS = 4;
const [LM, lmg] = mk(W / LMS, H / LMS);
function lit(g, amb, fn) {
  if (g.isPx) return g.lit(amb, fn);
  const m = g.getTransform(), s = LM.width / g.canvas.width;
  lmg.setTransform(1, 0, 0, 1, 0, 0); lmg.globalCompositeOperation = 'source-over'; lmg.globalAlpha = 1;
  lmg.fillStyle = amb; lmg.fillRect(0, 0, LM.width, LM.height);
  lmg.globalCompositeOperation = 'lighter';
  lmg.setTransform(m.a * s, m.b * s, m.c * s, m.d * s, m.e * s, m.f * s);
  fn(lmg);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply';
  g.drawImage(LM, 0, 0, g.canvas.width, g.canvas.height); g.restore();
}
function lamp(g, x, y, r, c, a = 1, sy = 1) {
  if (g.isPx) return g.lamp(x, y, r, c, a, sy);
  g.save(); g.translate(x, y); g.scale(1, sy);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(.35, `rgba(${c},${a * .55})`); gr.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
}
function beam(g, pts, x0, y0, x1, y1, c, a0, a1 = 0) {
  if (g.isPx) return g.beam(pts, x0, y0, x1, y1, c, a0, a1);
  const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(${c},${a0})`); gr.addColorStop(1, `rgba(${c},${a1})`);
  g.fillStyle = gr; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
}

/* ---------------- platform: iOS home-screen app ---------------- */
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
function unmuteIOS() {
  const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  const el = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); el.loop = true; el.setAttribute('playsinline', ''); el.play().catch(() => { });
}
if (IOS && !STANDALONE) $('a2hs').classList.remove('hidden');
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol) && !new URLSearchParams(location.search).get('bot')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(() => { if (new URLSearchParams(location.search).get('swtest')) navigator.serviceWorker.ready.then(() => caches.keys()).then(ks => caches.open(ks[0])).then(c => c.keys()).then(k => console.log('SWCACHE ' + k.length + ' ' + JSON.stringify(insets()) + ' ios=' + IOS)); }).catch(e => console.log('SWERR ' + e)));

/* ---------------- audio ---------------- */
const AU = {
  ok: false, lv: { hb: 0, hbRate: 70, breath: 0, breathRate: .32, birds: 0, anthem: 0, sob: 0 },
  hbT: 0, brT: 0, brIn: false, paT: 0, birdT: 1, anT: 0, anI: 0, sobT: 0, paOn: false,
  init() {
    if (this.ok) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    /* iOS: play through the silent switch (audio session 'playback'); older iOS needs a looping silent <audio> */
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; else if (IOS) unmuteIOS(); } catch (e) { }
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
  crack(v = 1) {
    const on = [.215, .345, .8, 1.085, 2.04][R() * 5 | 0];
    if (this.has('bones')) this.play('bones', { offset: on, dur: .16, vol: 1.9 * v, bus: 'dry', verb: .12, rate: .82 + R() * .14 });
    else { this.nz({ dur: .03, vol: .5 * v, type: 'highpass', f: 1600, bus: 'dry' }); }
    this.osc('sine', 140, { f2: 55, dur: .09, vol: .35 * v, bus: 'dry' });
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
  const now = pct(G.clock).toFixed(1);
  if (now === updateHUD.last && s === updateHUD.seg) return;
  updateHUD.last = now; updateHUD.seg = s;
  if (s) { s.el.style.left = pct(s.from) + '%'; s.el.style.width = Math.max(.6, pct(G.clock) - pct(s.from)) + '%'; }
  $('tlNow').style.left = now + '%';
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
const FX = { shake: 0, flash: 0, flashCol: '#fff', grain: 1, flicker: 0, bloom: .55, desat: .5, tint: .32, bars: 0, weaveX: 0, weaveY: 0, expo: 0, glitch: 0, heat: 0 };
/* film look: bloom on highlights, sickly teal grade, desaturation, vignette, grain, dust, scratches, exposure flicker */
const [BL1, bl1] = mk(320, 180), [BL2, bl2] = mk(160, 90), [BL3, bl3] = mk(64, 36);
const SCR = [], DUST = [];
function postFX(g, gpu = false) {
  const cw = cvs.width, ch = cvs.height, q = Q.tier;
  FX.expo = damp(FX.expo, R() * .07, 18, 1 / 60);
  if (!gpu) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  /* bloom: threshold a tiny copy (x^3 via multiply), add a wider blur level, then one upscaled 'screen' pass */
  if (FX.bloom > 0 && q >= 2) {
    if (q >= 3 || (G.frame & 1) === 0 || !postFX.ready) {
      bl1.globalCompositeOperation = 'copy'; bl1.drawImage(cvs, 0, 0, 320, 180);
      bl2.globalCompositeOperation = 'copy'; bl2.drawImage(BL1, 0, 0, 160, 90);
      bl2.globalCompositeOperation = 'multiply'; bl2.drawImage(BL2, 0, 0); bl2.drawImage(BL2, 0, 0);
      bl3.globalCompositeOperation = 'copy'; bl3.drawImage(BL2, 0, 0, 64, 36);
      bl2.globalCompositeOperation = 'screen'; bl2.globalAlpha = .9; bl2.drawImage(BL3, 0, 0, 160, 90); bl2.globalAlpha = 1;
      postFX.ready = true;
    }
    g.globalCompositeOperation = 'screen'; g.globalAlpha = FX.bloom; g.drawImage(BL2, 0, 0, cw, ch);
  }
  /* grade: teal multiply (exposure flicker folded in) + teal lift in the blacks. Desaturation is a CSS filter on the canvas. */
  const e = 1 - FX.expo;
  g.globalAlpha = 1; g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgb(${214 * e | 0},${234 * e | 0},${228 * e | 0})`; g.fillRect(0, 0, cw, ch);
  g.globalCompositeOperation = 'screen'; g.fillStyle = 'rgb(9,17,17)'; g.fillRect(0, 0, cw, ch);
  g.restore();
  g.save();
  if (q >= 1) {
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = Math.min(1, FX.grain * .42);
    const gf = GRAIN[(G.frame >> 1) % 4], ox = (G.frame * 97 % 200) - 100, oy = (G.frame * 61 % 120) - 60;
    g.drawImage(gf, ox, oy, W + 200, H + 120);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  } else g.save();
  /* dust & hair on the print */
  if (R() < .35) DUST.push({ x: R() * W, y: R() * H, r: .6 + R() * 2.2, life: 1 + (R() * 3 | 0), dark: R() < .7, hair: R() < .08, a: R() * 6.28 });
  DUST.forEach(d => {
    g.fillStyle = g.strokeStyle = d.dark ? 'rgba(0,0,0,.55)' : 'rgba(235,230,210,.4)';
    if (d.hair) { g.lineWidth = .8; g.beginPath(); g.moveTo(d.x, d.y); g.quadraticCurveTo(d.x + Math.cos(d.a) * 14, d.y + Math.sin(d.a) * 14, d.x + 22, d.y + 9); g.stroke(); }
    else { g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fill(); }
    d.life--;
  });
  for (let i = DUST.length - 1; i >= 0; i--) if (DUST[i].life <= 0) DUST.splice(i, 1);
  if (R() < .012) SCR.push({ x: R() * W, v: (R() - .5) * 2, life: 8 + R() * 30, a: .08 + R() * .14 });
  SCR.forEach(s => { s.x += s.v; s.life--; g.fillStyle = `rgba(230,225,205,${s.a * (.6 + R() * .4)})`; g.fillRect(s.x, 0, 1.2, H); });
  for (let i = SCR.length - 1; i >= 0; i--) if (SCR[i].life <= 0) SCR.splice(i, 1);
  if (FX.flicker > 0) { g.fillStyle = `rgba(0,0,0,${R() * FX.flicker})`; g.fillRect(0, 0, W, H); }
  if (FX.bars > .5) { g.fillStyle = '#000'; g.fillRect(0, 0, W, FX.bars); g.fillRect(0, H - FX.bars, W, FX.bars); }
  if (FX.flash > .002) { g.globalAlpha = Math.min(1, FX.flash); g.fillStyle = FX.flashCol; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  g.restore();
}
function filmPx(gr) {
  FX.expo = damp(FX.expo, R() * .07, 18, 1 / 60);
  gr.clear();
  if (R() < .35) DUST.push({ x: R() * W, y: R() * H, r: .6 + R() * 2.2, life: 1 + (R() * 3 | 0), dark: R() < .7, hair: R() < .08, a: R() * 6.28 });
  DUST.forEach(d => {
    const c = d.dark ? 0x000000 : 0xebe6d2, a = d.dark ? .55 : .4;
    if (d.hair) gr.moveTo(d.x, d.y).quadraticCurveTo(d.x + Math.cos(d.a) * 14, d.y + Math.sin(d.a) * 14, d.x + 22, d.y + 9).stroke({ width: .8, color: c, alpha: a });
    else gr.circle(d.x, d.y, d.r).fill({ color: c, alpha: a });
    d.life--;
  });
  for (let i = DUST.length - 1; i >= 0; i--) if (DUST[i].life <= 0) DUST.splice(i, 1);
  if (R() < .012) SCR.push({ x: R() * W, v: (R() - .5) * 2, life: 8 + R() * 30, a: .08 + R() * .14 });
  SCR.forEach(s => { s.x += s.v; s.life--; gr.rect(s.x, 0, 1.2, H).fill({ color: 0xe6e1cd, alpha: s.a * (.6 + R() * .4) }); });
  for (let i = SCR.length - 1; i >= 0; i--) if (SCR[i].life <= 0) SCR.splice(i, 1);
  if (FX.flicker > 0) gr.rect(0, 0, W, H).fill({ color: 0x000000, alpha: R() * FX.flicker });
  if (FX.bars > .5) gr.rect(0, 0, W, FX.bars).rect(0, H - FX.bars, W, FX.bars).fill(0x000000);
  if (FX.flash > .002) gr.rect(0, 0, W, H).fill({ color: FX.flashCol, alpha: Math.min(1, FX.flash) });
}
function jolt(sh, fl = 0, colr = '#fff') { FX.shake = Math.max(FX.shake, sh); FX.glitch = Math.max(FX.glitch, Math.min(1, sh / 14)); if (fl) { FX.flash = fl; FX.flashCol = colr; } }

/* ---------------- GPU film pipeline (PixiJS / WebGL) ----------------
   The scene is still painted with Canvas 2D into cvs; Pixi takes it as a texture each frame and does the film look
   on the GPU: bright-pass bloom (2 blur levels), grade, desaturation, grain, vignette, heat haze, lens warp, chromatic
   aberration and tearing on jumpscares. Falls back to the CPU postFX when WebGL is missing (?gl=0 forces it). */
const GLSL_V = `in vec2 aPosition; in vec2 aUV; out vec2 vUV;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() { mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix; gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0); vUV = aUV; }`;
const GLSL_BRIGHT = `precision highp float; in vec2 vUV; uniform sampler2D uTexture;
void main() {
  vec3 c = (texture2D(uTexture, vUV + vec2(-.0009, -.0016)).rgb + texture2D(uTexture, vUV + vec2(.0009, -.0016)).rgb
          + texture2D(uTexture, vUV + vec2(-.0009, .0016)).rgb + texture2D(uTexture, vUV + vec2(.0009, .0016)).rgb) * .25;
  gl_FragColor = vec4(c * c * c, 1.0);
}`;
const GLSL_BLUR = `precision highp float; in vec2 vUV; uniform sampler2D uTexture; uniform vec2 uDir;
void main() {
  vec3 c = texture2D(uTexture, vUV).rgb * .227;
  c += (texture2D(uTexture, vUV + uDir * 1.385).rgb + texture2D(uTexture, vUV - uDir * 1.385).rgb) * .316;
  c += (texture2D(uTexture, vUV + uDir * 3.231).rgb + texture2D(uTexture, vUV - uDir * 3.231).rgb) * .07;
  gl_FragColor = vec4(c, 1.0);
}`;
const GLSL_FINAL = `precision highp float; in vec2 vUV;
uniform sampler2D uTexture; uniform sampler2D uBloom;
uniform float uTime; uniform float uGrain; uniform float uBloomAmt; uniform float uExpo; uniform float uSat;
uniform float uHeat; uniform float uGlitch; uniform float uSeed; uniform vec2 uRes;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec2 uv = vUV;
  if (uHeat > 0.0) {
    float w = sin(uv.y * 34.0 + uTime * 2.6) * .6 + sin(uv.y * 77.0 - uTime * 4.1 + uv.x * 11.0) * .4;
    uv.x += w * .0024 * uHeat;
    uv.y += sin(uv.x * 23.0 + uTime * 1.9) * .0015 * uHeat;
  }
  if (uGlitch > .05) {
    float band = floor(uv.y * 26.0 + uSeed * 9.0);
    if (hash(vec2(band, uSeed)) > 1.0 - uGlitch * .3) uv.x += (hash(vec2(band, uSeed + 3.7)) - .5) * .07 * uGlitch;
  }
  vec2 c = uv - .5;
  float k = .06 + uGlitch * .16;
  vec2 cc = c * (1.0 + k * dot(c, c));
  float ca = .003 + uGlitch * .028;
  vec2 ur = .5 + cc * (1.0 + ca), ug = .5 + cc, ub = .5 + cc * (1.0 - ca);
  vec3 col = vec3(texture2D(uTexture, ur).r, texture2D(uTexture, ug).g, texture2D(uTexture, ub).b);
  vec3 bl = texture2D(uBloom, ug).rgb * uBloomAmt;
  col = 1.0 - (1.0 - col) * (1.0 - bl);
  col *= vec3(.839, .918, .894) * (1.0 - uExpo);
  col = 1.0 - (1.0 - col) * vec3(.965, .933, .933);
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, uSat);
  col = (col - .5) * 1.05 + .5;
  vec2 px = floor(gl_FragCoord.xy / (uRes.y / 560.0));
  float n = hash(px + fract(uTime * 7.31) * 517.0) + hash(px * 1.7 + fract(uTime * 3.17) * 311.0) - 1.0;
  col += n * .075 * uGrain * (1.15 - abs(l - .45));
  float d = length(c / .72);
  float v = d < .4 ? 0.0 : d < .68 ? (d - .4) / .28 * .3 : .3 + min(1.0, (d - .68) / .32) * .62;
  col *= 1.0 - v;
  if (ug.x < 0.0 || ug.x > 1.0 || ug.y < 0.0 || ug.y > 1.0) col = vec3(0.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
Object.assign(GL, {
  async init() {
    if (!window.PIXI || new URLSearchParams(location.search).get('gl') === '0') return;
    try {
      const P = PIXI, glc = document.createElement('canvas'); glc.id = 'gl'; wrap.insertBefore(glc, cvs);
      const r = await P.autoDetectRenderer({ preference: 'webgl', canvas: glc, width: cvs.width, height: cvs.height, resolution: 1, antialias: false, background: '#000', powerPreference: 'high-performance', hello: false });
      const quad = () => new P.Geometry({ attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] });
      const prog = f => P.GlProgram.from({ vertex: GLSL_V, fragment: f });
      const src = new P.CanvasSource({ resource: cvs, width: cvs.width, height: cvs.height, resolution: 1 });
      src.style.scaleMode = 'linear'; src.style.addressMode = 'clamp-to-edge';
      const BW = 256, BH = 144, rtA = P.RenderTexture.create({ width: BW, height: BH }), rtB = P.RenderTexture.create({ width: BW, height: BH });
      const mesh = (f, res, w, h) => { const m = new P.Mesh({ geometry: quad(), shader: new P.Shader({ glProgram: prog(f), resources: res }) }); m.scale.set(w, h); return m; };
      const bright = mesh(GLSL_BRIGHT, { uTexture: src }, BW, BH);
      const bu = () => ({ uDir: { value: new Float32Array([0, 0]), type: 'vec2<f32>' } });
      const blurH = mesh(GLSL_BLUR, { uTexture: rtA.source, b: bu() }, BW, BH), blurV = mesh(GLSL_BLUR, { uTexture: rtB.source, b: bu() }, BW, BH);
      const U = { uTime: { value: 0, type: 'f32' }, uGrain: { value: 1, type: 'f32' }, uBloomAmt: { value: .55, type: 'f32' }, uExpo: { value: 0, type: 'f32' }, uSat: { value: .52, type: 'f32' },
        uHeat: { value: 0, type: 'f32' }, uGlitch: { value: 0, type: 'f32' }, uSeed: { value: 0, type: 'f32' }, uRes: { value: new Float32Array([cvs.width, cvs.height]), type: 'vec2<f32>' } };
      const UG = new P.UniformGroup(U);
      const fin = mesh(GLSL_FINAL, { uTexture: src, uBloom: rtA.source, u: UG }, cvs.width, cvs.height);
      /* native Pixi scenes render into sceneRT, which then feeds the same bloom + film passes */
      const sceneRT = P.RenderTexture.create({ width: cvs.width, height: cvs.height });
      const brightPx = mesh(GLSL_BRIGHT, { uTexture: sceneRT.source }, BW, BH);
      const finPx = mesh(GLSL_FINAL, { uTexture: sceneRT.source, uBloom: rtA.source, u: UG }, cvs.width, cvs.height);
      PX.world = new P.Container(); PX.film = new P.Graphics(); PX.root = new P.Container(); PX.root.addChild(PX.world, PX.film);
      Object.assign(GL, { r, src, rtA, rtB, bright, blurH, blurV, fin, sceneRT, brightPx, finPx, on: true });
      document.body.classList.add('gl');
      glc.addEventListener('webglcontextlost', e => { e.preventDefault(); GL.on = false; document.body.classList.remove('gl'); glc.remove(); console.log('GL lost: back to 2D'); });
    } catch (e) { console.log('GL off: ' + e); GL.on = false; }
  },
  resize() {
    GL.r.resize(cvs.width, cvs.height); GL.src.resize(cvs.width, cvs.height, 1); GL.sceneRT.resize(cvs.width, cvs.height, 1);
    GL.fin.scale.set(cvs.width, cvs.height); GL.finPx.scale.set(cvs.width, cvs.height); GL.fin.shader.resources.u.uniforms.uRes = new Float32Array([cvs.width, cvs.height]);
    for (const sc of [Inside]) if (sc.px && sc.px.root) sc.px.resize();
  },
  render() {
    const { r, src, rtA, rtB, blurH, blurV } = GL, u = GL.fin.shader.resources.u.uniforms;
    const scn = G.scene;
    let bright = GL.bright, fin = GL.fin;
    if (scn) {
      let root;
      if (scn.px) { const sc = scn.px; if (!sc.root) sc.build(); sc.update(G.time); sc.render(r); root = sc.root; }
      else { const A = PX.ctx || (PX.ctx = new PxCtx()); A.begin(); scn.draw(A, G.time); root = A.root; }
      if (PX.world.children[0] !== root) { PX.world.removeChildren(); PX.world.addChild(root); }
      const sx = FX.weaveX + (FX.shake > .2 ? (R() - .5) * FX.shake : 0), sy = FX.weaveY + (FX.shake > .2 ? (R() - .5) * FX.shake : 0);
      PX.world.scale.set(K); PX.world.position.set(sx * K, sy * K); PX.film.scale.set(K);
      filmPx(PX.film);
      r.render({ container: PX.root, target: GL.sceneRT });
      bright = GL.brightPx; fin = GL.finPx;
    } else src.update();
    const bloom = FX.bloom > 0 && Q.tier >= 1;
    if (bloom) {
      r.render({ container: bright, target: rtA });
      for (const st of [1, 2.6]) {
        blurH.shader.resources.b.uniforms.uDir = new Float32Array([st / 256, 0]); r.render({ container: blurH, target: rtB });
        blurV.shader.resources.b.uniforms.uDir = new Float32Array([0, st / 144]); r.render({ container: blurV, target: rtA });
      }
    }
    u.uTime = G.time % 1000; u.uGrain = FX.grain; u.uBloomAmt = bloom ? FX.bloom * 1.05 : 0; u.uExpo = FX.expo; u.uSat = .52;
    u.uHeat = FX.heat; u.uGlitch = FX.glitch; u.uSeed = (G.frame * 13.37) % 97;
    r.render({ container: fin });
  }
});
GL.init();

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
  g.save(); g.translate(-43, -244); g.rotate(armA * Math.PI / 180 * -1); rr(g, -5, 0, 9, 62, 4.5); g.restore();
  g.save(); g.translate(43, -244); g.rotate(armA * Math.PI / 180); rr(g, -4, 0, 9, 62, 4.5); g.restore();
  if (!o.messy) { g.fillStyle = col([30, 38, 68], sh); g.beginPath(); g.moveTo(-9, -287); g.lineTo(9, -287); g.lineTo(0, -270); g.fill(); }
  g.fillStyle = skin; g.fillRect(-7, -306, 14, 18);
  g.beginPath(); g.ellipse(0, -330, 24, 29, 0, 0, 7); g.fill();
  const hair = col([12, 10, 10], sh * .5);
  g.fillStyle = hair;
  g.beginPath(); g.moveTo(-28, -308); g.lineTo(-29, -340); g.quadraticCurveTo(-27, -367, 0, -367); g.quadraticCurveTo(27, -367, 29, -340); g.lineTo(28, -308);
  g.lineTo(20, -310); g.lineTo(21, -336); g.quadraticCurveTo(0, -347, -21, -336); g.lineTo(-20, -310); g.closePath(); g.fill();
  if (o.messy) { g.strokeStyle = hair; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(-24 + i * 8, -360); g.quadraticCurveTo(-30 + i * 10, -350 + Math.sin(t + i) * 3, -34 + i * 11, -332 + (i % 3) * 6); g.stroke(); } }
  const lk = o.look || 0;
  const fg = g.createLinearGradient(-24, 0, 24, 0); fg.addColorStop(0, 'rgba(20,12,10,.5)'); fg.addColorStop(.55, 'rgba(20,12,10,0)'); fg.addColorStop(1, 'rgba(255,240,220,.12)');
  g.fillStyle = fg; g.beginPath(); g.ellipse(0, -330, 24, 29, 0, 0, 7); g.fill();
  g.fillStyle = 'rgba(30,16,12,.38)'; g.beginPath(); g.ellipse(-8 + lk * 6, -328, 7, 4.5, 0, 0, 7); g.ellipse(9 + lk * 6, -328, 7, 4.5, 0, 0, 7); g.fill();
  g.fillStyle = col([14, 10, 10], sh, .85); g.beginPath(); g.arc(-8 + lk * 8, -328, 1.7, 0, 7); g.arc(9 + lk * 8, -328, 1.7, 0, 7); g.fill();
  g.strokeStyle = 'rgba(40,18,14,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-4 + lk * 5, -311); g.quadraticCurveTo(lk * 5, -312.5, 4 + lk * 5, -311); g.stroke();
  g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(0, -303, 9, 4, 0, 0, 7); g.fill();
  const tg = g.createLinearGradient(-40, 0, 40, 0); tg.addColorStop(0, 'rgba(10,10,14,.45)'); tg.addColorStop(.6, 'rgba(10,10,14,0)');
  g.fillStyle = tg; g.beginPath(); g.moveTo(-30, -292); g.quadraticCurveTo(-37, -288, -37, -270); g.lineTo(-28, -188); g.lineTo(28, -188); g.lineTo(37, -270); g.quadraticCurveTo(37, -288, 30, -292); g.closePath(); g.fill();
  g.fillStyle = 'rgba(10,10,14,.3)'; g.beginPath(); g.moveTo(-24, -198); g.lineTo(0, -198); g.lineTo(0, -112); g.lineTo(-35, -112); g.closePath(); g.fill();
  if (o.sweat) { g.fillStyle = 'rgba(220,235,255,.55)'; for (let i = 0; i < 6; i++) { const yy = -340 + ((t * 30 + i * 23) % 60); g.beginPath(); g.ellipse(-16 + i * 6, yy, 1.4, 2.4, 0, 0, 7); g.fill(); } }
  g.restore();
}
function drawBack(g, x, base, s, sh, t, i) {
  if (g.isPx) { const b = backBake(s, sh); return g.drawImage(b.c, x + b.ox, base + Math.sin(t * .8 + i) * 1.2 + b.oy, b.w, b.h); }
  g.save(); g.translate(x, base + Math.sin(t * .8 + i) * 1.2); g.scale(s, s);
  const body = gg => { gg.beginPath(); gg.moveTo(-31, 0); gg.lineTo(-35, -196); gg.quadraticCurveTo(-41, -248, -18, -262); gg.lineTo(18, -262); gg.quadraticCurveTo(41, -248, 35, -196); gg.lineTo(31, 0); gg.closePath(); };
  g.fillStyle = col([216, 214, 206], sh); body(g); g.fill();
  let gr = g.createLinearGradient(-40, 0, 40, 0); gr.addColorStop(0, 'rgba(12,14,18,.42)'); gr.addColorStop(.45, 'rgba(12,14,18,0)'); gr.addColorStop(.8, 'rgba(255,255,250,.06)'); gr.addColorStop(1, 'rgba(12,14,18,.3)');
  g.fillStyle = gr; body(g); g.fill();
  gr = g.createLinearGradient(0, -262, 0, 0); gr.addColorStop(0, 'rgba(255,255,250,.05)'); gr.addColorStop(1, 'rgba(12,14,18,.35)');
  g.fillStyle = gr; body(g); g.fill();
  g.strokeStyle = 'rgba(10,12,16,.22)'; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-26, -236); g.quadraticCurveTo(-29, -180, -27, -112); g.moveTo(26, -236); g.quadraticCurveTo(29, -180, 27, -112); g.stroke();
  g.strokeStyle = 'rgba(10,12,16,.1)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(-8, -250); g.quadraticCurveTo(-4, -200, -10, -150); g.moveTo(10, -240); g.quadraticCurveTo(6, -190, 12, -140); g.stroke();
  g.fillStyle = col([176, 146, 126], sh); g.fillRect(-7, -280, 14, 20);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-7, -266, 14, 6);
  const hair = col([12, 10, 10], sh * .4);
  g.fillStyle = hair;
  g.beginPath(); g.moveTo(-27, -288); g.quadraticCurveTo(-30, -336, 0, -338); g.quadraticCurveTo(30, -336, 27, -288);
  g.quadraticCurveTo(14, -282, 0, -284); g.quadraticCurveTo(-14, -282, -27, -288); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 3; g.beginPath(); g.arc(0, -308, 22, -2.4, -.8); g.stroke();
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
  rr(g, -50, -346, 14, 96, 6); rr(g, 36, -346, 14, 96, 6);
  { const tg = g.createLinearGradient(-50, 0, 50, 0); tg.addColorStop(0, 'rgba(10,12,16,.45)'); tg.addColorStop(.5, 'rgba(10,12,16,0)'); tg.addColorStop(1, 'rgba(10,12,16,.25)'); g.fillStyle = tg; g.beginPath(); g.moveTo(-36, -350); g.lineTo(-40, -196); g.lineTo(40, -196); g.lineTo(36, -350); g.quadraticCurveTo(0, -362, -36, -350); g.fill(); }
  g.fillStyle = col([186, 150, 126], sh);
  rr(g, -49, -254, 12, 42, 5); rr(g, 37, -254, 12, 42, 5);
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
  if (g.isPx) return g.ghost(x, base, s, o);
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
  g.save(); g.translate(0, -275); g.rotate(tilt * .05);
  const shirt = col([198, 194, 180], sh);
  g.fillStyle = shirt;
  g.beginPath(); g.moveTo(-34, 4); g.lineTo(-42, -118); g.quadraticCurveTo(-46, -150, -20, -154); g.quadraticCurveTo(0, -140, 20, -154); g.quadraticCurveTo(46, -150, 42, -118); g.lineTo(34, 4); g.closePath(); g.fill();
  g.save(); g.clip();
  GH.sp.forEach(p => { const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.8); gr.addColorStop(0, `rgba(58,40,26,${p.a * 1.3})`); gr.addColorStop(.5, `rgba(70,52,34,${p.a * .6})`); gr.addColorStop(1, 'rgba(70,52,34,0)'); g.fillStyle = gr; g.fillRect(p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4); });
  { const gr = g.createLinearGradient(-46, 0, 46, 0); gr.addColorStop(0, 'rgba(8,10,12,.55)'); gr.addColorStop(.45, 'rgba(8,10,12,0)'); gr.addColorStop(1, 'rgba(8,10,12,.4)'); g.fillStyle = gr; g.fillRect(-50, -160, 100, 170);
    const vg = g.createLinearGradient(0, -160, 0, 6); vg.addColorStop(0, 'rgba(8,10,12,.25)'); vg.addColorStop(.6, 'rgba(60,48,30,0)'); vg.addColorStop(1, 'rgba(60,48,30,.45)'); g.fillStyle = vg; g.fillRect(-50, -160, 100, 170); }
  g.restore();
  g.strokeStyle = pale; g.lineWidth = 10;
  const asw = Math.sin(ph) * 4;
  g.beginPath(); g.moveTo(-42, -132); g.quadraticCurveTo(-52, -40, -48 + asw, 92); g.stroke();
  g.beginPath(); g.moveTo(42, -132); g.quadraticCurveTo(52, -40, 48 - asw, 92); g.stroke();
  g.lineWidth = 3; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-48 + asw, 90); g.lineTo(-48 + asw + i * 3, 116 + Math.abs(i) * -3); g.stroke(); g.beginPath(); g.moveTo(48 - asw, 90); g.lineTo(48 - asw + i * 3, 116 + Math.abs(i) * -3); g.stroke(); }
  /* --- neck twist: shoulders stay square, the neck bends (not stretches), the head rolls around the top vertebra --- */
  const twitch = tilt > .02 ? (Math.sin(t * 53) * .6 + Math.sin(t * 31.7) * .4) * .014 * Math.min(1, tilt * 2) : 0;
  const A = tilt * 2.25 + twitch, bend = A * .42, nl = 30;
  const N0y = -148, bx = -Math.sin(bend), by = -Math.cos(bend), px = -by, py = bx;
  const N1x = bx * nl, N1y = N0y + by * nl;
  const nw0 = 10, nw1 = 7.5 + tilt * 1.5;
  g.fillStyle = pale;
  g.beginPath();
  g.moveTo(-nw0, N0y + 6); g.quadraticCurveTo(-nw0 + bx * nl * .4, N0y + by * nl * .55, N1x - px * nw1, N1y - py * nw1);
  g.lineTo(N1x + px * nw1, N1y + py * nw1); g.quadraticCurveTo(nw0 + bx * nl * .4, N0y + by * nl * .55, nw0, N0y + 6);
  g.closePath(); g.fill();
  if (tilt > .05) {
    const k = Math.min(1, tilt * 1.3), side = Math.sign(A) || 1;
    g.save(); g.clip();
    const ng = g.createLinearGradient(-nw0 * side, 0, nw0 * side, 0); ng.addColorStop(0, `rgba(30,22,26,${.55 * k})`); ng.addColorStop(.5, 'rgba(30,22,26,0)'); ng.addColorStop(1, `rgba(255,255,250,${.12 * k})`);
    g.fillStyle = ng; g.fillRect(-20, N0y - 40, 40, 50);
    g.strokeStyle = `rgba(20,14,16,${.55 * k})`; g.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) { const u = .25 + i * .18, cx = lerp(0, N1x, u) - px * nw0 * .55 * side, cy = lerp(N0y, N1y, u) - py * nw0 * .55 * side; g.beginPath(); g.arc(cx, cy, 4 + i, 0, Math.PI * .9); g.stroke(); }
    g.strokeStyle = `rgba(230,236,226,${.35 * k})`; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(nw0 * .5 * side, N0y + 4); g.quadraticCurveTo(px * 3 * side, N0y + by * nl * .5, N1x + px * nw1 * .55 * side, N1y + py * nw1 * .55 * side); g.stroke();
    g.strokeStyle = `rgba(20,14,16,${.4 * k})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(nw0 * .5 * side + 2.5 * side, N0y + 4); g.quadraticCurveTo(px * 5 * side, N0y + by * nl * .5, N1x + px * nw1 * .85 * side, N1y + py * nw1 * .85 * side); g.stroke();
    g.fillStyle = `rgba(70,40,58,${.3 * k})`; g.beginPath(); g.ellipse(N1x * .6 - px * 3, N0y + by * nl * .6, 5, 3, bend, 0, 7); g.fill();
    g.restore();
  }
  g.save(); g.translate(N1x, N1y); g.rotate(-A);
  g.fillStyle = pale;
  g.beginPath(); g.ellipse(0, -40, 30, 40, 0, 0, 7); g.fill();
  const faceA = Math.max(o.reveal || 0, clamp((tilt - .5) / .35));
  if (faceA > 0 && TEX.face) {
    g.save(); g.globalAlpha *= faceA; g.beginPath(); g.ellipse(0, -36, 28, 37, 0, 0, 7); g.clip();
    g.drawImage(TEX.face, -40, -90, 80, 107); g.restore();
  }
  /* hair: a skull cap with a curved hairline, then long strands that fall with (lagging) gravity */
  const th = (o.hairTh ?? A) - tilt * .05, gx = -Math.sin(th), gy = Math.cos(th);
  g.save(); g.beginPath(); g.ellipse(0, -42, 33, 41, 0, 0, 7); g.clip();
  g.fillStyle = '#050505'; g.beginPath(); g.rect(-60, -120, 120, 160); g.ellipse(0, -24, 24, 31, 0, 0, 7); g.fill('evenodd');
  g.restore();
  g.strokeStyle = '#050505'; g.lineCap = 'round';
  const N = 64;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1), an = Math.PI * (1.02 + u * .96), h = GH.st[i % GH.st.length];
    const nx = Math.cos(an), ny = Math.sin(an), rx = nx * 32, ry = -42 + ny * 40;
    const len = 104 * h.l + 26, sw = Math.sin(t * 1.3 + h.ph) * 2.5;
    g.lineWidth = 2 + h.w * 1.3;
    g.beginPath(); g.moveTo(rx, ry);
    g.quadraticCurveTo(rx + nx * 15 + gx * 20, ry + ny * 15 + gy * 20, rx + nx * 4 + gx * len + sw * gy, ry + ny * 4 + gy * len - sw * gx);
    g.stroke();
  }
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
    tex(g, 'wood', x, y, w, ih, { base: '#3a2e22', sc: .45, rot: 90 });
    g.fillStyle = 'rgba(8,6,4,.72)'; g.fillRect(x, y, w, ih);
    g.fillStyle = '#4a4036'; g.fillRect(x + 6, y + 26, w - 12, 4);
    for (let i = 0; i < 4; i++) { const cx = x + 30 + i * 42; g.fillStyle = ['#1d1f26', '#2a2724', '#22201d', '#1a1c22'][i]; g.beginPath(); g.moveTo(cx - 20, y + 40); g.lineTo(cx + 20, y + 40); g.lineTo(cx + 24, y + 190); g.lineTo(cx - 24, y + 190); g.fill(); g.strokeStyle = '#3a342b'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, y + 30); g.lineTo(cx, y + 40); g.stroke(); }
    if (o.interior) { g.save(); g.beginPath(); g.rect(x, y, w, ih); g.clip(); o.interior(g); g.restore(); }
    const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(.3, 'rgba(0,0,0,0)'); gr.addColorStop(.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = gr; g.fillRect(x, y, w, ih);
  }
  const trim = (x0, y0, w0, h0, c) => { g.fillStyle = col(c, sh); g.fillRect(x0, y0, w0, h0); tex(g, 'paint', x0, y0, w0, h0, { sc: .5, a: .9 }); };
  trim(x - 7, y - 14, w + 14, 15, [206, 202, 190]);
  g.fillStyle = col([120, 116, 104], sh); g.fillRect(x - 7, y, w + 14, 3);
  trim(x - 2, y + h - 16, w + 4, 16, [150, 146, 134]);
  g.fillStyle = 'rgba(30,24,16,.5)'; g.fillRect(x - 2, y + h - 4, w + 4, 4);
  for (const side of [-1, 1]) {
    const hx = side < 0 ? x : x + w, ang = open * 1.95, c = Math.cos(ang), sn = Math.sin(ang);
    const ex = hx - side * dw * c, grow = sn * 26;
    const P = (u, v) => [lerp(hx, ex, u), lerp(y, y - grow * .5, u) + v / ih * lerp(ih, ih + grow, u)];
    const front = c > 0;
    const L = front ? lerp(1, .62, open) : .45;
    const quad = (u0, v0, u1, v1) => { g.beginPath(); g.moveTo(...P(u0, v0)); g.lineTo(...P(u1, v0)); g.lineTo(...P(u1, v1)); g.lineTo(...P(u0, v1)); g.closePath(); };
    g.fillStyle = col([Math.round(222 * L), Math.round(216 * L), Math.round(198 * L)], sh);
    quad(0, 0, 1, ih); g.fill();
    const tp = pat(g, 'paint', .5);
    if (tp) {
      g.save();
      if (tp.setTransform) tp.setTransform(new DOMMatrix().translateSelf(hx, y).scaleSelf(-side * Math.max(.05, Math.abs(c)) * .5, .5));
      g.globalCompositeOperation = 'multiply'; g.fillStyle = tp; quad(0, 0, 1, ih); g.fill();
      g.restore();
    }
    if (front && c > .12) {
      const dg = g.createLinearGradient(0, y + ih * .55, 0, y + ih); dg.addColorStop(0, 'rgba(70,52,30,0)'); dg.addColorStop(1, 'rgba(70,52,30,.38)');
      g.fillStyle = dg; quad(0, ih * .55, 1, ih); g.fill();
      const hp0 = P(.86, ih * .47), smg = g.createRadialGradient(hp0[0], hp0[1] + 12, 0, hp0[0], hp0[1] + 12, 30);
      smg.addColorStop(0, 'rgba(60,45,28,.35)'); smg.addColorStop(1, 'rgba(60,45,28,0)'); g.fillStyle = smg; quad(.5, ih * .3, 1, ih * .65); g.fill();
      g.lineWidth = 2;
      g.strokeStyle = col([255, 252, 240], sh, .35); quad(.12, 119, .88, ih - 29); g.stroke();
      g.strokeStyle = col([96, 90, 76], sh, .7); quad(.12, 117, .88, ih - 31); g.stroke();
      g.fillStyle = col([12, 10, 9], sh);
      g.beginPath(); g.moveTo(...P(.14, 30)); g.lineTo(...P(.86, 30)); g.lineTo(...P(.86, 92)); g.lineTo(...P(.14, 92)); g.closePath(); g.fill();
      if (o.eyes > 0 && side < 0 && open < .05) {
        g.save(); g.beginPath(); g.rect(x + dw * .14, y + 30, dw * .72, 62); g.clip();
        g.globalAlpha = o.eyes; g.drawImage(TEX.face3, x + dw * .5 - 36, y + 38, 72, 39); g.globalAlpha = 1; g.restore();
      }
      for (let i = 0; i < 6; i++) {
        const v = 32 + i * 10.5;
        g.strokeStyle = col([170, 165, 150], sh); g.lineWidth = 5.5;
        g.beginPath(); g.moveTo(...P(.14, v)); g.lineTo(...P(.86, v)); g.stroke();
        g.strokeStyle = col([240, 236, 222], sh, .6); g.lineWidth = 1;
        g.beginPath(); g.moveTo(...P(.14, v - 2.5)); g.lineTo(...P(.86, v - 2.5)); g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(...P(.14, v + 3)); g.lineTo(...P(.86, v + 3)); g.stroke();
      }
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1.5; quad(.14, 30, .86, 92); g.stroke();
      const hp = P(.9, ih * .47);
      g.fillStyle = col([70, 64, 54], sh); g.fillRect(hp[0] - (side < 0 ? 4 : 0), hp[1], 4, 26);
      g.fillStyle = col([200, 190, 160], sh, .5); g.fillRect(hp[0] - (side < 0 ? 4 : 0), hp[1], 1.2, 26);
    }
  }
  if (open < .05) {
    g.strokeStyle = 'rgba(10,8,6,.75)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + dw, y); g.lineTo(x + dw, y + ih); g.stroke();
    g.fillStyle = col([150, 130, 80], sh); g.fillRect(x + dw - 7, y + ih * .44 - 6, 14, 20);
    g.fillStyle = col([50, 42, 30], sh); g.beginPath(); g.arc(x + dw, y + ih * .44 + 4, 2.4, 0, 7); g.fill();
  }
  if (o.lockHang) {
    const lx = x + dw + 2, ly = y + ih * .44 + 12;
    g.strokeStyle = col([120, 116, 108], sh); g.lineWidth = 2.5; g.beginPath(); g.arc(lx, ly + 6, 6, Math.PI, 0); g.stroke();
    g.fillStyle = col([150, 120, 60], sh); rr(g, lx - 8, ly + 6, 16, 16, 3);
  }
}
let ROOM_BG = null, ROOM_FG = null, W1C = null;
/* shared dorm props ------------------------------------------------------- */
function dormWall(g, y0, dado, y1, seed) {
  tex(g, 'wall', 0, y0, W, dado - y0, { base: '#c9ccb4', sc: .85 });
  tex(g, 'peel', 0, dado, W, y1 - dado, { base: '#80967f', sc: .7, ox: 37 });
  g.fillStyle = '#3f4d3c'; g.fillRect(0, dado - 3, W, 5);
  g.fillStyle = 'rgba(255,255,240,.3)'; g.fillRect(0, dado - 4, W, 1);
  stains(g, 0, y0, W, y1 - y0, seed, 1.2);
  vgrad(g, 0, y0, W, 150, [[0, 'rgba(46,40,30,.85)'], [1, 'rgba(46,40,30,0)']], 'multiply');
  vgrad(g, 0, y1 - 130, W, 130, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(36,30,20,.65)']], 'multiply');
}
function dormWindow(g, x, y, w, h, o = {}) {
  tex(g, 'paint', x - 14, y - 14, w + 28, h + 28, { base: '#6f7d6c', sc: .4 });
  g.fillStyle = '#1c1f1b'; g.fillRect(x - 2, y - 2, w + 4, h + 4);
  vgrad(g, x, y, w, h, [[0, '#fbfbf4'], [.55, '#eef0e6'], [1, '#d5dbcf']]);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.filter = 'blur(7px)';
  const r = rng(o.seed || 9);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${70 + r() * 30},${88 + r() * 30},${70 + r() * 20},${.35 + r() * .3})`; g.beginPath(); g.ellipse(x + r() * w, y + h * .62 + r() * h * .5, 30 + r() * 60, 26 + r() * 50, 0, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(80,84,78,.5)'; g.fillRect(x + w * .55, y + h * .3, w * .5, h * .25);
  g.filter = 'none';
  g.restore();
  const cols = o.cols || 8, rows = o.rows || 4;
  g.strokeStyle = '#2a2d2a'; g.lineWidth = o.bar || 3;
  for (let i = 1; i < cols; i++) { g.beginPath(); g.moveTo(x + i * w / cols, y); g.lineTo(x + i * w / cols, y + h); g.stroke(); }
  for (let i = 1; i < rows; i++) { g.beginPath(); g.moveTo(x, y + i * h / rows); g.lineTo(x + w, y + i * h / rows); g.stroke(); }
  g.strokeStyle = '#3d4540'; g.lineWidth = 6; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
  g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke();
  tex(g, 'paint', x - 22, y + h + 6, w + 44, 14, { base: '#7a8676', sc: .35 });
  g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - 22, y + h + 20, w + 44, 5);
}
function curtain(g, x0, x1, y0, y1, flip, seed) {
  const r = rng(seed), w = x1 - x0;
  g.save();
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0);
  if (!flip) { g.quadraticCurveTo(x1 - w * .35, (y0 + y1) / 2, x1 - w * .1, y1); g.lineTo(x0, y1); }
  else { g.lineTo(x1, y1); g.lineTo(x0 + w * .1, y1); g.quadraticCurveTo(x0 + w * .35, (y0 + y1) / 2, x0, y0); }
  g.closePath(); g.clip();
  g.fillStyle = '#9a8f78'; g.fillRect(x0, y0, w, y1 - y0);
  const gr = g.createLinearGradient(x0, 0, x1, 0); const n = 7;
  for (let i = 0; i <= n; i++) { const d = .25 + r() * .5; gr.addColorStop(i / n, `rgba(${40 * d | 0},${34 * d | 0},${24 * d | 0},${.15 + (i % 2) * .45})`); }
  g.fillStyle = gr; g.fillRect(x0, y0, w, y1 - y0);
  tex(g, 'wall', x0, y0, w, y1 - y0, { sc: .45, a: .7 });
  vgrad(g, x0, y1 - 120, w, 120, [[0, 'rgba(60,50,30,0)'], [1, 'rgba(60,50,30,.45)']], 'multiply');
  g.restore();
  g.fillStyle = '#2b2a26'; g.fillRect(x0 - 10, y0 - 6, w + 20, 6);
}
function bunk(g, x, w, top, floor, o = {}) {
  const post = '#121417';
  g.fillStyle = post; g.fillRect(x, top, 18, floor - top); g.fillRect(x + w - 18, top, 18, floor - top);
  [o.y1, o.y2].forEach(by => {
    if (by == null) return;
    g.fillStyle = post; g.fillRect(x, by + 30, w, 14);
    tex(g, 'wall', x + 18, by, w - 36, 30, { base: '#3c3a44', sc: .3 });
    hgrad(g, x + 18, by, w - 36, 30, [[0, 'rgba(255,255,255,.06)'], [.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.4)']]);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 18, by + 26, w - 36, 4);
  });
  if (o.blanket) { g.fillStyle = '#26252c'; g.beginPath(); g.moveTo(x + 18, o.y1 + 30); g.lineTo(x + w - 18, o.y1 + 30); g.lineTo(x + w - 24, o.y1 + 150); g.quadraticCurveTo(x + w * .5, o.y1 + 120, x + 30, o.y1 + 170); g.fill(); tex(g, 'wall', x + 18, o.y1 + 30, w - 36, 140, { sc: .35, a: .5 }); }
  g.fillStyle = 'rgba(190,195,205,.22)'; g.fillRect(x + 1, top, 2, floor - top); g.fillRect(x + w - 17, top, 2, floor - top);
}
/* the dorm room as the senior sees it --------------------------------------- */
function buildRoom() {
  const [c, g] = mk(W, H);
  dormWall(g, 0, 400, 598, 11);
  g.fillStyle = '#26241f'; g.fillRect(0, 0, W, 20); g.fillStyle = 'rgba(255,255,240,.12)'; g.fillRect(0, 20, W, 1);
  g.strokeStyle = '#6e7068'; g.lineWidth = 5; g.beginPath(); g.moveTo(268, 21); g.lineTo(268, 300); g.stroke();
  g.fillStyle = '#d7d4c8'; g.fillRect(259, 300, 18, 28); g.fillStyle = '#55554e'; g.fillRect(265, 308, 6, 10);
  floorTex(g, 'wood', 598, H, { base: '#a57a52', far: .32, near: 1.15 });
  vgrad(g, 0, 598, W, 60, [[0, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]);
  tex(g, 'wood', 0, 582, W, 16, { base: '#4e3c2a', sc: .35 });
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 597, W, 3);
  // door
  tex(g, 'wood', 54, 134, 210, 464, { base: '#4a392a', sc: .5, rot: 90 });
  tex(g, 'wood', 70, 150, 176, 446, { base: '#76583c', sc: .42, rot: 90, ox: 20 });
  [[90, 175, 136, 170], [90, 370, 136, 200]].forEach(([px, py, pw, ph]) => {
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeRect(px, py, pw, ph);
    g.strokeStyle = 'rgba(255,230,190,.14)'; g.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
  });
  vgrad(g, 70, 420, 176, 176, [[0, 'rgba(30,20,10,0)'], [1, 'rgba(30,20,10,.5)']], 'multiply');
  g.fillStyle = '#7a6a48'; g.fillRect(222, 366, 14, 34); g.fillStyle = '#c2a565'; g.beginPath(); g.arc(229, 382, 6, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,240,200,.5)'; g.beginPath(); g.arc(227, 380, 2, 0, 7); g.fill();
  drawWardrobe(g, 490, 160, 190, 436, { shade: .04 });
  drawWardrobe(g, 700, 160, 190, 436, { shade: .08 });
  dormWindow(g, 952, 152, 256, 266, { seed: 4 });
  curtain(g, 926, 996, 130, 446, false, 3);
  curtain(g, 1166, 1236, 130, 446, true, 5);
  // wall fan housing (blades drawn live)
  g.fillStyle = '#b9b5a8'; g.beginPath(); g.arc(160, 70, 30, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(160, 70, 8 + i * 4, 0, 7); g.stroke(); }
  g.fillStyle = '#6f6b60'; g.fillRect(155, 96, 10, 30); g.fillStyle = '#58554d'; g.fillRect(146, 124, 28, 8);
  ROOM_BG = c;
  const [f, fg] = mk(W, H);
  bunk(fg, 1070, 210, 210, 720, { y1: 270, y2: 510, blanket: true });
  fg.fillStyle = '#0d0e10'; fg.fillRect(0, 640, 120, 80); fg.fillRect(0, 610, 160, 30);
  tex(fg, 'wood', 0, 610, 160, 110, { sc: .4, a: .25 });
  ROOM_FG = f;
}
function roomLights(g, t, o = {}) {
  const br = .94 + .06 * Math.sin(t * .31) * Math.sin(t * .17 + 1);
  lamp(g, 1080, 285, 330, '255,250,236', 1 * br);
  lamp(g, 1080, 300, 760, '190,198,190', .5 * br);
  beam(g, [[952, 418], [1208, 418], [1000, 720], [560, 720]], 1080, 418, 780, 720, '255,244,222', .38 * br, .12);
  lamp(g, 760, 690, 330, '255,240,215', .35 * br, .3);
  lamp(g, 600, 380, 900, '120,124,120', .3);
  if (o.door) lamp(g, 150, 380, 360, '230,220,190', .5 * o.door);
  if (o.eyes > 0) { lamp(g, W1.x + 47, W1.y + 58, 55, '255,255,255', 1.6 * o.eyes, .7); lamp(g, W1.x + 47, W1.y + 58, 30, '255,255,255', o.eyes, .6); }
}
const Room = {
  bars: 40, t: 0, w1Open: 0, eyes: 0, fan: 0, fanA: 0, dim: .25, zoom: 0, zx: 375, zy: 216, hot: null, gift: null, mint: null, dust: [],
  reset(mode) {
    if (!ROOM_BG) buildRoom();
    Object.assign(this, { mode, w1Open: 0, eyes: 0, fan: 0, zoom: 0, hot: null, dim: mode === 'final' ? .4 : .04 });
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
    g.save(); g.translate(160, 70); g.rotate(this.fanA); g.fillStyle = 'rgba(120,116,104,.85)';
    for (let i = 0; i < 3; i++) { g.rotate(Math.PI * 2 / 3); g.beginPath(); g.ellipse(0, -15, 7, 15, 0, 0, 7); g.fill(); }
    g.fillStyle = '#4a4740'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.restore();
    const gf = this.gift;
    if (this.w1Open < .001 && !(this.eyes > 0)) {
      if (!W1C) { const [c, cg] = mk(W1.w + 40, W1.h + 30); cg.translate(20 - W1.x, 20 - W1.y); drawWardrobe(cg, W1.x, W1.y, W1.w, W1.h, {}); W1C = c; }
      g.drawImage(W1C, W1.x - 20, W1.y - 20);
    } else drawWardrobe(g, W1.x, W1.y, W1.w, W1.h, {
      open: this.w1Open, eyes: this.eyes, interior: gx => {
        if (!gf) return;
        if (gf.state === 'inside') drawStudent(gx, gf.x, gf.base, gf.s, { shade: .65, messy: true, alpha: gf.a, t });
        if (gf.state === 'curled') drawGiftCurled(gx, gf.x, gf.base, gf.s, t, { shade: .55, sweat: true, fast: true });
      }
    });
    if (this.mint) drawStudent(g, this.mint.x, this.mint.base, this.mint.s, { shade: .1, t, look: this.mintLook || 0, alpha: this.mint.a });
    if (gf && gf.state === 'stand') drawStudent(g, gf.x, gf.base, gf.s, { shade: .1, messy: true, t, alpha: gf.a, moving: gf.moving, walk: t * 9 });
    if (gf && gf.state === 'sit') drawGiftSit(g, gf.x, gf.base, gf.s, t, { shade: .1, jit: gf.jit, look: gf.look, cover: gf.cover, sweat: true });
    g.drawImage(ROOM_FG, 0, 0, W, H);
    lit(g, 'rgb(54,60,66)', lg => roomLights(lg, t, { eyes: this.eyes }));
    g.save(); g.globalCompositeOperation = 'screen';
    const sh = .07 + .02 * Math.sin(t * .4);
    for (let i = 0; i < 4; i++) {
      const x0 = 960 + i * 64, k = .7 + .3 * Math.sin(t * .23 + i * 1.7);
      beam(g, [[x0, 160], [x0 + 40, 160], [x0 - 360 + 30, 720], [x0 - 430, 720]], x0, 160, x0 - 300, 720, '230,232,215', sh * k, 0);
    }
    this.dust.forEach(d => { g.fillStyle = `rgba(240,236,215,${.2 + .18 * Math.sin(t + d.p)})`; g.beginPath(); g.arc(d.x, d.y, 1.1, 0, 7); g.fill(); });
    if (this.eyes > 0) [[304.1, 217.7], [350, 217.7]].forEach(([ex, ey]) => { const fl = .85 + .15 * Math.sin(t * 23); lamp(g, ex, ey, 7, '255,255,250', this.eyes * fl); lamp(g, ex, ey, 2.2, '255,255,255', this.eyes); });
    g.restore();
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
  const [c, g] = mk(W, H);
  dormWall(g, 0, 380, 592, 21);
  g.fillStyle = '#26241f'; g.fillRect(0, 0, W, 14);
  floorTex(g, 'wood', 592, H, { base: '#a57a52', far: .4, near: 1.35, u: 90 });
  vgrad(g, 0, 592, W, 60, [[0, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]);
  tex(g, 'wood', 0, 576, W, 16, { base: '#4e3c2a', sc: .35 });
  dormWindow(g, 652, 152, 306, 296, { seed: 8 });
  curtain(g, 606, 676, 128, 470, false, 7);
  curtain(g, 934, 1004, 128, 470, true, 9);
  bunk(g, 160, 376, 110, 720, { y1: 222, y2: 492, blanket: true });
  bunk(g, 1060, 280, 110, 720, { y1: 232, y2: 502 });
  tex(g, 'wood', 0, 0, 124, H, { base: '#5a4430', sc: .45, rot: 90 });
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(108, 0, 16, H);
  g.fillStyle = 'rgba(255,230,190,.1)'; g.fillRect(106, 0, 2, H);
  OUT_BG = c;
}
/* the wardrobe's inside wood and louvre slats, baked once (no per-frame texture blending) */
let WOOD_IN = null, WOOD_INC = null; const SLATC = [];
function bakeInside() {
  const [c, g] = mk(512, 512);
  g.translate(256, 256); g.rotate(Math.PI / 2); g.translate(-256, -256);
  tex(g, 'wood', 0, 0, 512, 512, { base: '#2c2219', ox: 0, oy: 0 });
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgba(8,6,4,.55)'; g.fillRect(0, 0, 512, 512);
  WOOD_INC = c; WOOD_IN = ctx.createPattern(c, 'repeat');
  if (WOOD_IN.setTransform && window.DOMMatrix) WOOD_IN.setTransform(new DOMMatrix().scaleSelf(.9, .9));
  for (let i = 0; i <= NGAP; i++) {
    const [sc, sg] = mk(R1.w, SLAT), y = R1.y + i * (SLAT + GAP);
    const gr = sg.createLinearGradient(0, 0, 0, SLAT); gr.addColorStop(0, '#5e4a36'); gr.addColorStop(.12, '#2a1f16'); gr.addColorStop(1, '#0f0b08');
    sg.fillStyle = gr; sg.fillRect(0, 0, R1.w, SLAT);
    tex(sg, 'wood', 0, 0, R1.w, SLAT, { sc: .55, a: .85, ox: 0, oy: y * 3.1 - y });
    SLATC[i] = sc;
  }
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
    { const tg = gh.tilt * 2.25, v = gh.hv || 0, h = gh.hth || 0; gh.hv = v + ((tg - h) * 70 - v * 7) * dt; gh.hth = h + gh.hv * dt; }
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
    /* the room is only ever seen through the slat gaps: clip all of its drawing (incl. the light pass) to them */
    g.save(); g.beginPath(); GAPS.forEach(r => g.rect(r.x - 2, r.y - 2, r.w + 4, r.h + 4)); g.clip();
    this.drawOutside0(g, t);
    g.restore();
  },
  drawOutside0(g, t) {
    const gh = this.gh;
    g.drawImage(OUT_BG, 0, 0);
    if (this.door > .001) {
      const d = this.door;
      g.fillStyle = `rgba(214,220,210,${.95 * d})`; g.fillRect(0, 0, 112 * d, H);
      tex(g, 'concrete', 0, 0, 112 * d, H, { sc: .6, a: .5 * d });
      g.fillStyle = '#1c140e'; g.beginPath(); g.moveTo(112 * d, 0); g.lineTo(112 * d + 26 * d, -20); g.lineTo(112 * d + 26 * d, H + 20); g.lineTo(112 * d, H); g.fill();
      g.save(); g.globalCompositeOperation = 'lighter';
      const lg = g.createLinearGradient(0, 0, 500, 0); lg.addColorStop(0, `rgba(160,150,120,${.22 * d})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.lineTo(130 * d, 0); g.lineTo(600 * d, H); g.lineTo(0, H); g.fill(); g.restore();
    }
    if (gh.on) {
      drawGhost(g, gh.x, gh.base, gh.s, { t, phase: gh.ph, tilt: gh.tilt, shade: .12, alpha: gh.alpha, hairTh: gh.hth });
    }
    lit(g, 'rgb(44,50,56)', lg => {
      lamp(lg, 805, 300, 300, '255,250,236', 1); lamp(lg, 805, 330, 720, '180,190,184', .5);
      lamp(lg, 760, 700, 380, '255,240,215', .35, .3);
      if (this.door > .001) { const d = this.door; beam(lg, [[0, 0], [130 * d, 0], [640 * d, H], [0, H]], 0, 360, 600 * d, 360, '215,225,215', .95 * d, 0); lamp(lg, 60, 360, 420, '215,225,215', .6 * d); }
    });
    if (gh.on) {
      if (gh.reveal > 0) {
        g.save(); g.globalAlpha = Math.min(1, gh.reveal * 1.4);
        g.fillStyle = '#030303'; g.fillRect(0, 0, W, H);
        const z = 1.6 + gh.push * .5, wob = Math.sin(t * 13) * .015 + Math.sin(t * 2.1) * .03;
        const ang = -2.25 + wob, cx = 640 + Math.sin(t * 31) * 2, cy = 330 + Math.cos(t * 27) * 2;
        g.translate(cx, cy); g.rotate(ang); g.scale(z, z);
        g.drawImage(TEX.face, -180, -240);
        g.restore();
        /* hair has fallen away under gravity: it hangs straight down from the scalp, which is now below-left of the face */
        g.save(); g.globalAlpha = Math.min(1, gh.reveal * 1.4); g.fillStyle = '#040404'; g.strokeStyle = '#040404'; g.lineCap = 'round';
        const hx = cx + 250 * z * Math.sin(ang), hy = cy + 250 * z * -Math.cos(ang);
        g.beginPath(); g.ellipse(hx, hy, 230 * z, 170 * z, ang, 0, 7); g.fill();
        GH.st.forEach((h, i) => {
          const r0 = 200 * z, a0 = ang - Math.PI / 2 + h.x * 1.1, x0 = cx + Math.cos(a0) * r0, y0 = cy + Math.sin(a0) * r0, sw = Math.sin(t * 1.2 + h.ph) * 10;
          g.lineWidth = h.w * 2.6; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + sw, y0 + 160, x0 + sw * 1.5 + h.x * 20, H + 20); g.stroke();
        });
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
    if (!WOOD_IN) bakeInside();
    g.fillStyle = WOOD_IN; g.fillRect(R1.x - 2600, R1.y - 1400, R1.w + 5200, R1.h + 4200);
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
      g.drawImage(SLATC[i], R1.x, y);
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
   PIXI SCENE GRAPH — a scene with a .px version is built from GPU sprites, meshes and graphics instead of
   being painted with Canvas 2D every frame. Static art is baked once into textures; only transforms and a few
   small shapes change per frame. The 2D draw() stays as the fallback when WebGL is off.
   ===================================================================== */
const hx = c => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
const colN = (c, sh) => hx([lerp(c[0], NIGHT[0], sh), lerp(c[1], NIGHT[1], sh), lerp(c[2], NIGHT[2], sh)]);
const rgbN = str => hx(str.split(',').map(Number));
/* draw fn in local box [x, y, w, h] into a canvas at k× and return a sprite placed back at (x, y) */
function bakeSprite(x, y, w, h, fn, k = 3) {
  const [c, g] = mk(Math.ceil(w * k), Math.ceil(h * k)); g.scale(k, k); g.translate(-x, -y); fn(g);
  const sp = new PIXI.Sprite(PIXI.Texture.from(c)); sp.position.set(x, y); sp.scale.set(1 / k); return sp;
}
/* ribbons for hair: n quadratic strands, seg samples each, rebuilt on the GPU buffer in place */
function strandMesh(n, seg = 7) {
  const vp = n * seg * 2, verts = new Float32Array(vp * 2), uvs = new Float32Array(vp * 2), idx = new Uint32Array(n * (seg - 1) * 6);
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < seg - 1; j++) { const a = (i * seg + j) * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; }
  const m = new PIXI.MeshSimple({ texture: PIXI.Texture.WHITE, vertices: verts, uvs, indices: idx });
  m.SEG = seg; m.V = m.geometry.getBuffer('aPosition').data; return m;
}
function strand(m, i, x0, y0, cx, cy, x1, y1, w0, w1) {
  const V = m.V, seg = m.SEG;
  for (let j = 0; j < seg; j++) {
    const u = j / (seg - 1), a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    const px = a * x0 + b * cx + c * x1, py = a * y0 + b * cy + c * y1;
    let tx = 2 * (1 - u) * (cx - x0) + 2 * u * (x1 - cx), ty = 2 * (1 - u) * (cy - y0) + 2 * u * (y1 - cy);
    const l = Math.hypot(tx, ty) || 1, hw = lerp(w0, w1, u) * .5, nx = -ty / l * hw, ny = tx / l * hw, o = (i * seg + j) * 4;
    V[o] = px + nx; V[o + 1] = py + ny; V[o + 2] = px - nx; V[o + 3] = py - ny;
  }
}
const PX = { built: {} };
/* ---------------- Canvas 2D → Pixi translator ----------------
   Scenes without a hand-built .px graph draw through PxCtx: the same draw(g, t) code, but every fill/stroke becomes
   Pixi Graphics, drawImage becomes sprites, lit()/lamp()/beam() become a GPU light map, drawGhost() a ghost rig and
   drawBack() a baked sprite. Gradients and patterns become texture fills (gradient textures cached by their stops).
   clip() opens a child container masked by the current path until the matching restore().
   Not supported (not needed by the scenes): fill rules, filters. */
const PXCOL = new Map();
function pxColor(s) {
  let v = PXCOL.get(s); if (v) return v;
  let r = 0, g = 0, b = 0, a = 1;
  if (s[0] === '#') { let h = s.slice(1); if (h.length <= 4) h = [...h].map(c => c + c).join(''); r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255; }
  else { const m = s.match(/[\d.]+/g) || []; r = +m[0] || 0; g = +m[1] || 0; b = +m[2] || 0; if (m[3] != null) a = +m[3]; }
  v = { color: (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b), alpha: a };
  if (PXCOL.size > 5000) PXCOL.clear(); PXCOL.set(s, v); return v;
}
class PxGrad { constructor(type, a) { this.type = type; this.a = a; this.stops = []; } addColorStop(o, c) { this.stops.push([o, c]); } }
const PXGT = new Map();
/* the texture for a gradient's colour stops: a 256×1 strip (linear) or a 64×64 disc (radial), clamped at the edges */
function pxGradFill(gr) {
  const rad = gr.type === 'r', k = gr.type + (rad ? (gr.a[2] / gr.a[5]).toFixed(3) : '') + gr.stops.map(([o, c]) => o + c).join('|');
  let fg = PXGT.get(k);
  if (!fg) {
    if (PXGT.size > 400) { PXGT.forEach(f => f.texture.destroy(true)); PXGT.clear(); }
    const n = rad ? 64 : 256, [c, g] = mk(n, rad ? 64 : 2);
    const cg = rad ? g.createRadialGradient(32, 32, 32 * gr.a[2] / gr.a[5], 32, 32, 32) : g.createLinearGradient(0, 0, 256, 0);
    gr.stops.forEach(([o, col]) => cg.addColorStop(o, col)); g.fillStyle = cg; g.fillRect(0, 0, n, rad ? 64 : 2);
    fg = new PIXI.FillGradient({ type: 'linear', textureSpace: 'global' });
    const src = new PIXI.CanvasSource({ resource: c }); src.style.addressMode = 'clamp-to-edge'; src.style.scaleMode = 'linear';
    fg.texture = new PIXI.Texture({ source: src }); fg.texW = n; fg.texH = rad ? 64 : 2;
    PXGT.set(k, fg);
  }
  return fg;
}
const PXTEX = new WeakMap();
function pxTexOf(img, repeat) {
  let t = PXTEX.get(img);
  if (!t) { t = PIXI.Texture.from(img); PXTEX.set(img, t); }
  if (repeat && t.source.style.addressMode !== 'repeat') { t.source.style.addressMode = 'repeat'; t.source.style.update(); }
  return t;
}
const BACKS = new Map();
function backBake(s, sh) {
  const k = s + ':' + sh; let b = BACKS.get(k);
  if (!b) { const kk = 2, w = 100 * s, h = 360 * s, [c, g] = mk(Math.ceil(w * kk), Math.ceil(h * kk)); g.scale(kk, kk); g.translate(w / 2, 350 * s); drawBack(g, 0, 0, s, sh, 0, 0); b = { c, ox: -w / 2, oy: -350 * s, w, h }; BACKS.set(k, b); }
  return b;
}
class PxCtx {
  constructor() { this.isPx = true; this.root = new PIXI.Container(); this.gs = []; this.sps = []; this.txs = []; this.ghs = []; this.rts = []; this.cps = []; this.canvas = { width: W, height: H }; this.begin(); }
  begin() {
    this.root.removeChildren(); this.par = this.root; this.gi = this.si = this.ti = this.hi = this.ri = this.ci = 0; this.cur = null; this.curB = null;
    this.m = [1, 0, 0, 1, 0, 0]; this.st = []; this.path = []; this.lx = this.ly = this.sx = this.sy = 0; this.has = false;
    this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.lineCap = 'butt'; this.lineJoin = 'miter'; this.globalAlpha = 1;
    this.globalCompositeOperation = 'source-over'; this.font = '10px sans-serif'; this.textAlign = 'start'; this.dash = null; this.filter = 'none';
  }
  _blend() { const o = this.globalCompositeOperation; return o === 'multiply' ? 'multiply' : o === 'screen' ? 'screen' : o === 'lighter' ? 'add' : 'normal'; }
  _gr() {
    const b = this._blend();
    if (!this.cur || this.curB !== b) { let g = this.gs[this.gi]; if (!g) g = this.gs[this.gi] = new PIXI.Graphics(); this.gi++; g.clear(); g.blendMode = b; this.par.addChild(g); this.cur = g; this.curB = b; }
    return this.cur;
  }
  _brk() { this.cur = null; }
  save() { this.st.push([this.m.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.lineCap, this.lineJoin, this.globalAlpha, this.globalCompositeOperation, this.font, this.textAlign, this.dash, this.par]); }
  restore() {
    const v = this.st.pop(); if (!v) return; const p = this.par;
    [this.m, this.fillStyle, this.strokeStyle, this.lineWidth, this.lineCap, this.lineJoin, this.globalAlpha, this.globalCompositeOperation, this.font, this.textAlign, this.dash, this.par] = v;
    if (p !== this.par) this._brk();
  }
  translate(x, y) { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
  scale(x, y) { const m = this.m; m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; }
  rotate(r) { const m = this.m, c = Math.cos(r), s = Math.sin(r), a = m[0], b = m[1], cc = m[2], d = m[3]; m[0] = a * c + cc * s; m[1] = b * c + d * s; m[2] = -a * s + cc * c; m[3] = -b * s + d * c; }
  setTransform(a, b, c, d, e, f) { if (typeof a === 'object') this.m = [a.a, a.b, a.c, a.d, a.e, a.f]; else this.m = [a, b, c, d, e, f]; }
  getTransform() { const m = this.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; }
  setLineDash(d) { this.dash = d && d.length ? d : null; }
  clip() {
    if (!this.path.length) return;
    let e = this.cps[this.ci]; if (!e) e = this.cps[this.ci] = { c: new PIXI.Container(), mk: new PIXI.Graphics() }; this.ci++;
    e.c.removeChildren(); e.mk.clear(); this._replay(e.mk, this.path); e.mk.fill(0xffffff);
    e.c.addChild(e.mk); e.c.mask = e.mk; this.par.addChild(e.c); this.par = e.c; this._brk();
  }
  _x(x, y) { const m = this.m; return m[0] * x + m[2] * y + m[4]; }
  _y(x, y) { const m = this.m; return m[1] * x + m[3] * y + m[5]; }
  _sc() { const m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }
  beginPath() { this.path = []; this.has = false; }
  moveTo(x, y) { this.path.push(['M', this._x(x, y), this._y(x, y)]); this.lx = this.sx = x; this.ly = this.sy = y; this.has = true; }
  lineTo(x, y) { if (!this.has) return this.moveTo(x, y); this.path.push(['L', this._x(x, y), this._y(x, y)]); this.lx = x; this.ly = y; }
  quadraticCurveTo(cx, cy, x, y) { if (!this.has) this.moveTo(cx, cy); this.path.push(['Q', this._x(cx, cy), this._y(cx, cy), this._x(x, y), this._y(x, y)]); this.lx = x; this.ly = y; }
  bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { if (!this.has) this.moveTo(c1x, c1y); this.path.push(['B', this._x(c1x, c1y), this._y(c1x, c1y), this._x(c2x, c2y), this._y(c2x, c2y), this._x(x, y), this._y(x, y)]); this.lx = x; this.ly = y; }
  closePath() { if (this.has) { this.path.push(['Z']); this.lx = this.sx; this.ly = this.sy; } }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(x, y, r, a0, a1, ccw) { this.ellipse(x, y, r, r, 0, a0, a1, ccw); }
  ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
    const T = Math.PI * 2; let sw = a1 - a0;
    if (!ccw) { if (sw >= T) sw = T; else { sw %= T; if (sw < 0) sw += T; } } else { if (-sw >= T) sw = -T; else { sw %= T; if (sw > 0) sw -= T; } }
    const rw = Math.max(rx, ry) * this._sc(), n = Math.max(3, Math.min(72, Math.ceil(Math.abs(sw) / T * (6 + Math.sqrt(rw) * 3.2))));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const th = a0 + sw * i / n, ex = rx * Math.cos(th), ey = ry * Math.sin(th), px = x + ex * cr - ey * sr, py = y + ex * sr + ey * cr;
      if (i === 0 && !this.has) this.moveTo(px, py); else this.lineTo(px, py);
    }
  }
  arcTo(x1, y1, x2, y2, r) {
    if (!this.has) return this.moveTo(x1, y1);
    let ax = this.lx - x1, ay = this.ly - y1, bx = x2 - x1, by = y2 - y1; const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (!la || !lb || !r) return this.lineTo(x1, y1);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const cos = Math.max(-1, Math.min(1, ax * bx + ay * by)), half = Math.acos(cos) / 2;
    if (half < 1e-4 || Math.abs(half - Math.PI / 2) < 1e-4) return this.lineTo(x1, y1);
    const d = r / Math.tan(half), t1x = x1 + ax * d, t1y = y1 + ay * d, t2x = x1 + bx * d, t2y = y1 + by * d;
    let mx = ax + bx, my = ay + by; const lm = Math.hypot(mx, my); mx /= lm; my /= lm;
    const cd = r / Math.sin(half), cx = x1 + mx * cd, cy = y1 + my * cd;
    const s0 = Math.atan2(t1y - cy, t1x - cx); let dd = Math.atan2(t2y - cy, t2x - cx) - s0;
    while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
    this.lineTo(t1x, t1y); this.ellipse(cx, cy, r, r, 0, s0, s0 + dd, dd < 0);
    this.lx = t2x; this.ly = t2y;
  }
  _style(st) {
    const ga = this.globalAlpha;
    if (typeof st === 'string') { const c = pxColor(st); return { color: c.color, alpha: c.alpha * ga }; }
    const m = this.m;
    if (st instanceof PxGrad) {
      const fg = pxGradFill(st), a = st.a; let M;
      if (st.type === 'l') { const dx = a[2] - a[0], dy = a[3] - a[1], ds = Math.hypot(dx, dy) || 1e-6; M = new PIXI.Matrix().scale(ds / 256, 1).rotate(Math.atan2(dy, dx)).translate(a[0], a[1]); }
      else { const r = a[5] || 1e-6; M = new PIXI.Matrix().scale(2 * r / 64, 2 * r / 64).translate(a[3] - r, a[4] - r); }
      fg.transform = new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]).append(M);
      return { fill: fg, alpha: ga };
    }
    if (st && st.img) {
      const t = pxTexOf(st.img, true), pm = st.mat;
      const M = new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]); if (pm) M.append(new PIXI.Matrix(pm.a, pm.b, pm.c, pm.d, pm.e, pm.f));
      return { texture: t, matrix: M, textureSpace: 'global', alpha: ga };
    }
    return { color: 0, alpha: ga };
  }
  _replay(g, path) {
    g.beginPath();
    for (const p of path) { const k = p[0]; if (k === 'M') g.moveTo(p[1], p[2]); else if (k === 'L') g.lineTo(p[1], p[2]); else if (k === 'Q') g.quadraticCurveTo(p[1], p[2], p[3], p[4]); else if (k === 'B') g.bezierCurveTo(p[1], p[2], p[3], p[4], p[5], p[6]); else g.closePath(); }
  }
  fill() { if (!this.path.length) return; const g = this._gr(); this._replay(g, this.path); g.fill(this._style(this.fillStyle)); }
  _dashed(path) {
    const out = [], d = this.dash, sc = this._sc(), on = d[0] * sc, off = (d[1] ?? d[0]) * sc; let px = 0, py = 0, sx = 0, sy = 0;
    const seg = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0); for (let u = 0; u < L; u += on + off) { const e = Math.min(L, u + on); out.push(['M', x0 + (x1 - x0) * u / L, y0 + (y1 - y0) * u / L], ['L', x0 + (x1 - x0) * e / L, y0 + (y1 - y0) * e / L]); } };
    for (const p of path) { if (p[0] === 'M') { px = sx = p[1]; py = sy = p[2]; } else if (p[0] === 'Z') { seg(px, py, sx, sy); px = sx; py = sy; } else { const x = p[p.length - 2], y = p[p.length - 1]; seg(px, py, x, y); px = x; py = y; } }
    return out;
  }
  stroke() {
    if (!this.path.length) return; const g = this._gr();
    this._replay(g, this.dash ? this._dashed(this.path) : this.path);
    g.stroke({ ...this._style(this.strokeStyle), width: this.lineWidth * this._sc(), cap: this.lineCap, join: this.lineJoin });
  }
  _quad(x, y, w, h) { return [this._x(x, y), this._y(x, y), this._x(x + w, y), this._y(x + w, y), this._x(x + w, y + h), this._y(x + w, y + h), this._x(x, y + h), this._y(x, y + h)]; }
  fillRect(x, y, w, h) { const g = this._gr(); g.beginPath(); g.poly(this._quad(x, y, w, h)).fill(this._style(this.fillStyle)); }
  strokeRect(x, y, w, h) { const p = this.path, hs = this.has; this.beginPath(); this.rect(x, y, w, h); this.stroke(); this.path = p; this.has = hs; }
  clearRect() { }
  createLinearGradient(x0, y0, x1, y1) { return new PxGrad('l', [x0, y0, x1, y1]); }
  createRadialGradient(x0, y0, r0, x1, y1, r1) { return new PxGrad('r', [x0, y0, r0, x1, y1, r1]); }
  createPattern(img) { return { img, mat: null, setTransform(m) { this.mat = m; } }; }
  /* sprites, text, rigs and light maps go between Graphics runs to keep the painter's order */
  _sprite(tex, M, alpha, blend) {
    let sp = this.sps[this.si]; if (!sp) sp = this.sps[this.si] = new PIXI.Sprite(); this.si++;
    sp.texture = tex; sp.setFromMatrix(M); sp.alpha = alpha; sp.blendMode = blend; sp.tint = 0xffffff; this.par.addChild(sp); this._brk(); return sp;
  }
  drawImage(img, a, b, c, d, e, f, g2, h2) {
    if (!img) return; const iw = img.width, ih = img.height, m = this.m;
    let tex = pxTexOf(img), x = a, y = b, w = c ?? iw, h = d ?? ih;
    if (e !== undefined) { const k = a + ',' + b + ',' + c + ',' + d; img.__sub = img.__sub || {}; tex = img.__sub[k] || (img.__sub[k] = new PIXI.Texture({ source: pxTexOf(img).source, frame: new PIXI.Rectangle(a, b, c, d) })); x = e; y = f; w = g2; h = h2; }
    const M = new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]).append(new PIXI.Matrix(w / tex.width, 0, 0, h / tex.height, x, y));
    this._sprite(tex, M, this.globalAlpha, this._blend());
  }
  fillText(str, x, y) {
    let t = this.txs[this.ti]; if (!t) t = this.txs[this.ti] = new PIXI.Text({ text: '', resolution: 2 }); this.ti++;
    const fm = this.font.match(/(\d{3})?\s*([\d.]+)px\s+(.+)/) || [], c = pxColor(typeof this.fillStyle === 'string' ? this.fillStyle : '#fff');
    const key = this.font + c.color;
    if (t.__k !== key) { t.__k = key; t.style = { fontFamily: (fm[3] || 'sans-serif').replace(/['"]/g, ''), fontSize: +fm[2] || 10, fontWeight: fm[1] || 'normal', fill: c.color }; }
    if (t.text !== str) t.text = str;
    t.anchor.set(this.textAlign === 'center' ? .5 : this.textAlign === 'right' || this.textAlign === 'end' ? 1 : 0, .78);
    t.position.set(this._x(x, y), this._y(x, y)); t.scale.set(this._sc()); t.alpha = c.alpha * this.globalAlpha; t.blendMode = this._blend();
    this.par.addChild(t); this._brk();
  }
  lamp(x, y, r, c, a = 1, sy = 1) {
    const m = this.m, M = new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]).append(new PIXI.Matrix(r * 2 / 256, 0, 0, r * 2 / 256 * sy, x - r, y - r * sy));
    this._sprite(pxLampTex(), M, a, this._blend()).tint = rgbN(c);
  }
  beam(pts, x0, y0, x1, y1, c, a0, a1 = 0) {
    if (a0 <= .001 && a1 <= .001) return;
    const top = Math.max(a0, a1), gr = new PxGrad('l', [x0, y0, x1, y1]);
    gr.addColorStop(0, 'rgba(' + c + ',' + (a0 / top).toFixed(2) + ')'); gr.addColorStop(1, 'rgba(' + c + ',' + (a1 / top).toFixed(2) + ')');
    const g = this._gr(), st = this._style(gr); st.alpha = top * this.globalAlpha;
    g.beginPath(); g.poly(pts.flatMap(([px, py]) => [this._x(px, py), this._y(px, py)])).fill(st);
  }
  ghost(x, base, s, o) {
    const sh = o.shade ?? .3; let e = this.ghs[this.hi];
    if (!e || e.sh !== sh) { e = this.ghs[this.hi] = { sh, wrap: new PIXI.Container(), rig: buildGhostPx(sh) }; e.wrap.addChild(e.rig.root); }
    this.hi++;
    const m = this.m; e.wrap.setFromMatrix(new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]));
    updateGhostPx(e.rig, x, base, s, o); e.rig.root.alpha *= this.globalAlpha; this.par.addChild(e.wrap); this._brk();
  }
  lit(amb, fn) {
    const L = this.lmCtx || (this.lmCtx = new PxCtx()), m = this.m;
    L.begin(); L.fillStyle = amb; L.fillRect(0, 0, W / LMS, H / LMS); L.globalCompositeOperation = 'lighter';
    L.m = m.map(v => v / LMS);
    fn(L);
    let rt = this.rts[this.ri]; if (!rt) rt = this.rts[this.ri] = PIXI.RenderTexture.create({ width: W / LMS, height: H / LMS }); this.ri++;
    GL.r.render({ container: L.root, target: rt });
    this._sprite(rt, new PIXI.Matrix(LMS, 0, 0, LMS, 0, 0), 1, 'multiply');
  }
}

/* soft round light (same falloff as lamp()) and a radial glow, white, tinted per use */
function pxLampTex() {
  if (PX.lampTex) return PX.lampTex;
  const [c, g] = mk(256, 256), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return PX.lampTex = PIXI.Texture.from(c);
}
function pxLamp(parent) { const sp = new PIXI.Sprite(pxLampTex()); sp.anchor.set(.5); sp.blendMode = 'add'; parent.addChild(sp); return sp; }
/* place a lamp in a light map drawn at 1/LMS scale */
function setLamp(sp, x, y, r, c, a = 1, sy = 1) { sp.visible = a > .001; sp.position.set(x / LMS, y / LMS); sp.scale.set(r * 2 / 256 / LMS, r * 2 / 256 / LMS * sy); sp.tint = rgbN(c); sp.alpha = a; }

/* ---- the ghost as a rig: baked shirt / face / hair cap, live legs, skirt, arms, bending neck and 64 hair ribbons ---- */
function buildGhostPx(SH) {
  const C = PIXI.Container, Gr = PIXI.Graphics;
  const P = { pale: colN([176, 182, 176], SH), foot: colN([40, 36, 32], SH), SH };
  P.root = new C(); P.legs = new Gr(); P.skirt = new Gr(); P.torso = new C(); P.arms = new Gr(); P.neck = new Gr(); P.head = new C();
  P.shirt = bakeSprite(-50, -160, 100, 170, g => {
    g.fillStyle = col([198, 194, 180], SH);
    g.beginPath(); g.moveTo(-34, 4); g.lineTo(-42, -118); g.quadraticCurveTo(-46, -150, -20, -154); g.quadraticCurveTo(0, -140, 20, -154); g.quadraticCurveTo(46, -150, 42, -118); g.lineTo(34, 4); g.closePath(); g.fill();
    g.clip();
    GH.sp.forEach(p => { const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.8); gr.addColorStop(0, `rgba(58,40,26,${p.a * 1.3})`); gr.addColorStop(.5, `rgba(70,52,34,${p.a * .6})`); gr.addColorStop(1, 'rgba(70,52,34,0)'); g.fillStyle = gr; g.fillRect(p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4); });
    const gr = g.createLinearGradient(-46, 0, 46, 0); gr.addColorStop(0, 'rgba(8,10,12,.55)'); gr.addColorStop(.45, 'rgba(8,10,12,0)'); gr.addColorStop(1, 'rgba(8,10,12,.4)'); g.fillStyle = gr; g.fillRect(-50, -160, 100, 170);
    const vg = g.createLinearGradient(0, -160, 0, 6); vg.addColorStop(0, 'rgba(8,10,12,.25)'); vg.addColorStop(.6, 'rgba(60,48,30,0)'); vg.addColorStop(1, 'rgba(60,48,30,.45)'); g.fillStyle = vg; g.fillRect(-50, -160, 100, 170);
  });
  P.headBase = new Gr().ellipse(0, -40, 30, 40).fill(P.pale);
  P.face = bakeSprite(-40, -90, 80, 107, g => { g.beginPath(); g.ellipse(0, -36, 28, 37, 0, 0, 7); g.clip(); if (TEX.face) g.drawImage(TEX.face, -40, -90, 80, 107); });
  P.cap = bakeSprite(-34, -84, 68, 84, g => { g.beginPath(); g.ellipse(0, -42, 33, 41, 0, 0, 7); g.clip(); g.fillStyle = '#050505'; g.beginPath(); g.rect(-60, -120, 120, 160); g.ellipse(0, -24, 24, 31, 0, 0, 7); g.fill('evenodd'); });
  P.hair = strandMesh(64); P.hair.tint = 0x050505;
  P.head.addChild(P.headBase, P.face, P.cap, P.hair);
  P.torso.addChild(P.shirt, P.arms, P.neck, P.head);
  P.root.addChild(P.legs, P.skirt, P.torso);
  const ng = (a, b) => new PIXI.FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, colorStops: [{ offset: 0, color: a }, { offset: .5, color: 'rgba(30,22,26,0)' }, { offset: 1, color: b }] });
  P.ngR = ng('rgba(30,22,26,.55)', 'rgba(255,255,250,.12)'); P.ngL = ng('rgba(255,255,250,.12)', 'rgba(30,22,26,.55)');
  return P;
}
function updateGhostPx(P, x, base, s, o) {
  const t = o.t || 0, tilt = o.tilt || 0, ph = o.phase || 0, pale = P.pale;
  const bob = -Math.abs(Math.sin(ph)) * 6;
  P.root.position.set(x, base + bob * s); P.root.scale.set(s); P.root.alpha = o.alpha ?? 1;
  const sw = Math.sin(ph) * 9;
  P.legs.clear().moveTo(-12, -130).lineTo(-12 + sw, -10).moveTo(12, -130).lineTo(12 - sw, -10).stroke({ width: 12, color: pale, cap: 'round' })
    .ellipse(-12 + sw, -6, 11, 6).ellipse(12 - sw, -6, 11, 6).fill(P.foot);
  const sk = [-30, -276, 30, -276, 44, -128];
  for (let i = 0; i <= 10; i++) sk.push(44 - i * 8.8, -122 + (i % 2 ? -7 : 3) + Math.sin(t * 2 + i) * 2);
  P.skirt.clear().poly(sk).fill(0x060606);
  P.torso.position.set(0, -275); P.torso.rotation = tilt * .05;
  const asw = Math.sin(ph) * 4, A_ = P.arms.clear();
  A_.moveTo(-42, -132).quadraticCurveTo(-52, -40, -48 + asw, 92).moveTo(42, -132).quadraticCurveTo(52, -40, 48 - asw, 92).stroke({ width: 10, color: pale, cap: 'round' });
  for (let i = -2; i <= 2; i++) A_.moveTo(-48 + asw, 90).lineTo(-48 + asw + i * 3, 116 + Math.abs(i) * -3).moveTo(48 - asw, 90).lineTo(48 - asw + i * 3, 116 + Math.abs(i) * -3);
  A_.stroke({ width: 3, color: pale, cap: 'round' });
  /* neck twist: shoulders stay square, the neck bends, the head rolls around the top vertebra */
  const twitch = tilt > .02 ? (Math.sin(t * 53) * .6 + Math.sin(t * 31.7) * .4) * .014 * Math.min(1, tilt * 2) : 0;
  const A = tilt * 2.25 + twitch, bend = A * .42, nl = 30;
  const N0y = -148, bx = -Math.sin(bend), by = -Math.cos(bend), px = -by, py = bx;
  const N1x = bx * nl, N1y = N0y + by * nl, nw0 = 10, nw1 = 7.5 + tilt * 1.5;
  const N = P.neck.clear(), neckPath = gg => gg.moveTo(-nw0, N0y + 6).quadraticCurveTo(-nw0 + bx * nl * .4, N0y + by * nl * .55, N1x - px * nw1, N1y - py * nw1)
    .lineTo(N1x + px * nw1, N1y + py * nw1).quadraticCurveTo(nw0 + bx * nl * .4, N0y + by * nl * .55, nw0, N0y + 6).closePath();
  neckPath(N).fill(pale);
  if (tilt > .05) {
    const k = Math.min(1, tilt * 1.3), side = Math.sign(A) || 1;
    neckPath(N).fill({ fill: side > 0 ? P.ngR : P.ngL, alpha: k });
    for (let i = 0; i < 4; i++) { const u = .25 + i * .18, cx = lerp(0, N1x, u) - px * nw0 * .55 * side, cy = lerp(N0y, N1y, u) - py * nw0 * .55 * side, r = 4 + i; N.moveTo(cx + r, cy).arc(cx, cy, r, 0, Math.PI * .9).stroke({ width: 1.3, color: 0x140e10, alpha: .55 * k }); }
    N.moveTo(nw0 * .5 * side, N0y + 4).quadraticCurveTo(px * 3 * side, N0y + by * nl * .5, N1x + px * nw1 * .55 * side, N1y + py * nw1 * .55 * side).stroke({ width: 2.2, color: 0xe6ece2, alpha: .35 * k });
    N.moveTo(nw0 * .5 * side + 2.5 * side, N0y + 4).quadraticCurveTo(px * 5 * side, N0y + by * nl * .5, N1x + px * nw1 * .85 * side, N1y + py * nw1 * .85 * side).stroke({ width: 1, color: 0x140e10, alpha: .4 * k });
    N.ellipse(N1x * .6 - px * 3, N0y + by * nl * .6, 5, 3).fill({ color: 0x46283a, alpha: .3 * k });
  }
  P.head.position.set(N1x, N1y); P.head.rotation = -A;
  P.face.alpha = Math.max(o.reveal || 0, clamp((tilt - .5) / .35));
  /* hair ribbons fall with the lagging gravity angle from the spring in Inside.update */
  const th = (o.hairTh ?? A) - tilt * .05, gx = -Math.sin(th), gy = Math.cos(th);
  for (let i = 0; i < 64; i++) {
    const u = i / 63, an = Math.PI * (1.02 + u * .96), h = GH.st[i % GH.st.length];
    const nx = Math.cos(an), ny = Math.sin(an), rx = nx * 32, ry = -42 + ny * 40;
    const len = 104 * h.l + 26, sw2 = Math.sin(t * 1.3 + h.ph) * 2.5, w = 2 + h.w * 1.3;
    strand(P.hair, i, rx, ry, rx + nx * 15 + gx * 20, ry + ny * 15 + gy * 20, rx + nx * 4 + gx * len + sw2 * gy, ry + ny * 4 + gy * len - sw2 * gx, w * 1.1, w * .8);
  }
}

/* ---- the wardrobe POV ---- */
Inside.px = {
  build() {
    const C = PIXI.Container, Gr = PIXI.Graphics, S = PIXI.Sprite, P = this;
    if (!OUT_BG) buildOutside(); if (!WOOD_IN) bakeInside();
    /* light map for the room seen through the slats */
    P.lmRT = PIXI.RenderTexture.create({ width: W / LMS, height: H / LMS });
    P.lm = new C(); P.amb = new Gr().rect(0, 0, W / LMS, H / LMS).fill(0x2c3238); P.lm.addChild(P.amb);
    P.lamps = [0, 1, 2, 3].map(() => pxLamp(P.lm));
    P.beamG = new PIXI.FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, colorStops: [{ offset: 0, color: 'rgba(215,225,215,1)' }, { offset: 1, color: 'rgba(215,225,215,0)' }] });
    P.beam = new Gr(); P.beam.blendMode = 'add'; P.lm.addChild(P.beam);
    /* the room (only the slat window region R1 is rendered) */
    P.outRT = PIXI.RenderTexture.create({ width: R1.w, height: R1.h, resolution: K });
    P.out = new C(); P.out.position.set(-R1.x, -R1.y);
    P.bg = new S(PIXI.Texture.from(OUT_BG));
    P.door = new C();
    P.doorPanel = bakeSprite(0, 0, 112, H, g => { g.fillStyle = 'rgba(214,220,210,.95)'; g.fillRect(0, 0, 112, H); tex(g, 'concrete', 0, 0, 112, H, { sc: .6, a: .5 }); }, 1);
    P.doorEdge = new Gr();
    P.doorGlowG = new PIXI.FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, colorStops: [{ offset: 0, color: 'rgba(160,150,120,1)' }, { offset: 1, color: 'rgba(160,150,120,0)' }] });
    P.doorGlow = new Gr(); P.doorGlow.blendMode = 'add';
    P.door.addChild(P.doorPanel, P.doorEdge, P.doorGlow);
    P.gh = buildGhostPx(.12);
    P.lit = new S(P.lmRT); P.lit.scale.set(LMS); P.lit.blendMode = 'multiply';
    P.rev = new C(); P.revBlack = new Gr().rect(0, 0, W, H).fill(0x030303);
    P.revFace = new S(PIXI.Texture.from(TEX.face)); P.revFace.pivot.set(180, 240);
    P.revBlob = new Gr().ellipse(0, 0, 230, 170).fill(0x040404);
    P.revHair = strandMesh(GH.st.length, 6); P.revHair.tint = 0x040404;
    P.rev.addChild(P.revBlack, P.revFace, P.revBlob, P.revHair);
    P.eyes = new C(); P.eyesBlack = new Gr().rect(0, 0, W, H).fill(0x060404); P.eyesImg = new S(PIXI.Texture.from(TEX.eyes)); P.eyesImg.anchor.set(.5); P.eyes.addChild(P.eyesBlack, P.eyesImg);
    P.block = new Gr().rect(0, 0, W, H).fill(0x000000);
    P.out.addChild(P.bg, P.door, P.gh.root, P.lit, P.rev, P.eyes, P.block);
    /* the wardrobe interior */
    P.root = new C();
    P.box = new C(); P.box.pivot.set(R1.x, R1.y);
    P.wood = new PIXI.TilingSprite({ texture: PIXI.Texture.from(WOOD_INC), width: R1.w + 5200, height: R1.h + 4200 });
    P.wood.position.set(R1.x - 2600, R1.y - 1400); P.wood.tileScale.set(.9); P.wood.tilePosition.set((2600 - R1.x) / .9 % 512 * .9, (1400 - R1.y) / .9 % 512 * .9);
    P.glow = bakeSprite(-256, -256, 512, 512, g => { const gr = g.createRadialGradient(0, 0, 256 * 120 / 1100, 0, 0, 256); gr.addColorStop(0, 'rgba(95,72,50,.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-256, -256, 512, 512); }, 1);
    P.glow.position.set(640 - 1100, 360 - 1100); P.glow.scale.set(1100 / 256);
    P.lines = new Gr(); for (let x = -1800; x < 3200; x += 150) P.lines.moveTo(x, -1400).lineTo(x, 4000); P.lines.stroke({ width: 6, color: 0x000000, alpha: .5 });
    P.lightLine = new Gr().moveTo(1240, -1400).lineTo(1240, 4000).stroke({ width: 3, color: 0xc8bea0 });
    P.frame = new Gr().rect(R1.x - 22, R1.y - 22, R1.w + 44, R1.h + 44).fill(0x060504);
    P.view = new S(P.outRT); P.view.position.set(R1.x, R1.y);
    P.viewDim = new Gr().rect(R1.x, R1.y, R1.w, R1.h).fill({ color: 0x000000, alpha: .18 });
    P.slats = new C(); for (let i = 0; i <= NGAP; i++) { const sp = new S(PIXI.Texture.from(SLATC[i])); sp.position.set(R1.x, R1.y + i * (SLAT + GAP)); P.slats.addChild(sp); }
    P.slatHi = new Gr(); for (let i = 0; i <= NGAP; i++) P.slatHi.rect(R1.x, R1.y + i * (SLAT + GAP), R1.w, 2); P.slatHi.fill(0xe6d2aa);
    P.box.addChild(P.wood, P.glow, P.lines, P.lightLine, P.frame, P.view, P.viewDim, P.slats, P.slatHi);
    P.shaftG = new PIXI.FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: [{ offset: 0, color: 'rgba(210,195,160,1)' }, { offset: 1, color: 'rgba(210,195,160,0)' }] });
    P.shafts = new Gr(); P.shafts.blendMode = 'add';
    P.shaftRects = new Gr(); P.shaftRects.blendMode = 'add';
    P.fg = new Gr();
    P.root.addChild(P.box, P.shafts, P.shaftRects, P.fg);
  },
  resize() { this.outRT.resize(R1.w, R1.h, K); },
  update(t) {
    const P = this, I = Inside, gh = I.gh, blk = I.block;
    /* --- room --- */
    const d = I.door;
    P.door.visible = d > .001;
    if (P.door.visible) {
      P.doorPanel.scale.set(d, 1); P.doorPanel.alpha = Math.min(1, d * 1.05);
      P.doorEdge.clear().poly([112 * d, 0, 112 * d + 26 * d, -20, 112 * d + 26 * d, H + 20, 112 * d, H]).fill(0x1c140e);
      P.doorGlow.clear().poly([0, 0, 130 * d, 0, 600 * d, H, 0, H]).fill({ fill: P.doorGlowG, alpha: .22 * d });
    }
    P.gh.root.visible = gh.on;
    if (gh.on) updateGhostPx(P.gh, gh.x, gh.base, gh.s, { t, phase: gh.ph, tilt: gh.tilt, alpha: gh.alpha, hairTh: gh.hth });
    setLamp(P.lamps[0], 805, 300, 300, '255,250,236', 1); setLamp(P.lamps[1], 805, 330, 720, '180,190,184', .5); setLamp(P.lamps[2], 760, 700, 380, '255,240,215', .35, .3);
    setLamp(P.lamps[3], 60, 360, 420, '215,225,215', .6 * d);
    P.beam.clear(); if (d > .001) P.beam.poly([0, 0, 130 * d / LMS, 0, 640 * d / LMS, H / LMS, 0, H / LMS]).fill({ fill: P.beamG, alpha: .95 * d });
    P.rev.visible = gh.on && gh.reveal > 0;
    if (P.rev.visible) {
      const ra = Math.min(1, gh.reveal * 1.4), z = 1.6 + gh.push * .5, wob = Math.sin(t * 13) * .015 + Math.sin(t * 2.1) * .03;
      const ang = -2.25 + wob, cx = 640 + Math.sin(t * 31) * 2, cy = 330 + Math.cos(t * 27) * 2;
      P.rev.alpha = ra;
      P.revFace.position.set(cx, cy); P.revFace.rotation = ang; P.revFace.scale.set(z);
      P.revBlob.position.set(cx + 250 * z * Math.sin(ang), cy + 250 * z * -Math.cos(ang)); P.revBlob.rotation = ang; P.revBlob.scale.set(z);
      GH.st.forEach((h, i) => {
        const r0 = 200 * z, a0 = ang - Math.PI / 2 + h.x * 1.1, x0 = cx + Math.cos(a0) * r0, y0 = cy + Math.sin(a0) * r0, sw = Math.sin(t * 1.2 + h.ph) * 10;
        strand(P.revHair, i, x0, y0, x0 + sw, y0 + 160, x0 + sw * 1.5 + h.x * 20, H + 20, h.w * 2.6, h.w * 2.6);
      });
    }
    P.eyes.visible = I.eyes > 0;
    if (P.eyes.visible) { const z = 1 + I.eyesPush * .25, w = 1150 * z; P.eyes.alpha = I.eyes; P.eyesImg.position.set(640 + Math.sin(t * 23) * 2.5, 330 + Math.cos(t * 19) * 2); P.eyesImg.width = w; P.eyesImg.height = w / 2.5; }
    P.block.visible = blk > .01; P.block.alpha = blk * .8;
    /* --- wardrobe --- */
    const p = ease(I.peek);
    const bob = Math.sin(t * 1.7) * 3 * (1 - p * .6) + (I.pray > .5 ? Math.sin(t * 30) * 1.2 : 0);
    const Rx = lerp(R0.x, R1.x, p), Ry = lerp(R0.y, R1.y, p) + bob, sc = lerp(R0.w, R1.w, p) / R1.w;
    P.box.position.set(Rx, Ry); P.box.scale.set(sc);
    P.glow.alpha = 1 - blk; P.lightLine.alpha = .12 + .05 * Math.sin(t * .7); P.slatHi.alpha = .18 * (1 - blk);
    P.shafts.clear(); P.shaftRects.clear();
    const on = p < .95; P.shafts.visible = P.shaftRects.visible = on;
    if (on) {
      const a = .055 * (1 - p) * (1 - blk);
      GAPS.forEach(r0 => {
        const y = Ry + (r0.y - R1.y) * sc, h = r0.h * sc, x0 = Rx, w0 = R1.w * sc;
        P.shafts.poly([x0, y, x0 + w0, y, x0 + w0 + 260, H, x0 - 260, H]).fill({ fill: P.shaftG, alpha: a });
        P.shaftRects.rect(x0, y, w0, h);
      });
      P.shaftRects.fill({ color: 0xdccdaa, alpha: a * 2 });
    }
    const F = P.fg.clear(), cy = p * 160, spread = p * 170;
    CLOTHES.forEach((c, i) => {
      const left = c.x < 640, x = c.x + (left ? -spread : spread) + Math.sin(t * .6 + i) * c.sw, y = -60 + cy;
      F.poly([x, y, x + c.w, y, x + c.w + 30, y + c.h, x - 30, y + c.h]).fill(hx([c.c, c.c * .9 | 0, c.c * .85 | 0]));
      F.moveTo(left ? x + c.w : x, y).lineTo(left ? x + c.w + 30 : x - 30, y + c.h).stroke({ width: 2, color: 0xa08c6e, alpha: .1 * (1 - blk) });
    });
    F.rect(0, -20 + cy * .6, W, 40).fill(0x050403);
    if (I.hand > .01) {
      const hy = lerp(H + 40, H - 150, ease(I.hand));
      for (let i = 0; i < 4; i++) { const x = 500 + i * 70, y = hy + Math.abs(i - 1.5) * 20, r = (i - 1.5) * .08, cs = Math.cos(r), sn = Math.sin(r), pt = (u, v) => [x + u * cs - v * sn, y + u * sn + v * cs];
        F.poly([...pt(-28, 26), ...pt(-28, 214), ...pt(-20, 236), ...pt(0, 240), ...pt(20, 236), ...pt(28, 214), ...pt(28, 26), ...pt(20, 4), ...pt(0, 0), ...pt(-20, 4)]).fill(0x16100d); }
      for (let i = 0; i < 4; i++) F.rect(482 + i * 70, hy + Math.abs(i - 1.5) * 20 + 6, 36, 3); F.fill({ color: 0x96785f, alpha: .15 });
    }
    if (I.pray > .01) {
      const hy = lerp(H + 60, H - 250, ease(I.pray)), px = 640 + Math.sin(t * 30) * 1.5;
      F.moveTo(px - 60, hy + 300).quadraticCurveTo(px - 70, hy + 80, px - 8, hy).lineTo(px + 8, hy).quadraticCurveTo(px + 70, hy + 80, px + 60, hy + 300).closePath().fill(0x18110e);
      F.moveTo(px, hy + 4).lineTo(px, hy + 260).stroke({ width: 3, color: 0xa08264, alpha: .18 });
    }
    I.drops.forEach(d0 => { F.ellipse(d0.x, d0.y, d0.r, d0.r * 1.5).fill({ color: 0xc8d7e6, alpha: .08 }); F.rect(d0.x - d0.r * .3, d0.y - d0.r * .6, 1.5, 2).fill({ color: 0xffffff, alpha: .18 }); });
    if (I.panic > .3) F.rect(0, 0, W, H).fill({ color: 0x3c0000, alpha: (I.panic - .3) * .5 * (.7 + .3 * Math.sin(t * 9)) });
  },
  render(r) {
    r.render({ container: this.lm, target: this.lmRT });
    r.render({ container: this.out, target: this.outRT });
  }
};

/* =====================================================================
   SCENE: FLAGPOLE (senior standing in line)
   ===================================================================== */
let FLAG_BG = null;
const FIG_PATH = { y: 330, x0: 852, x1: 1078 };
function buildFlag() {
  const [c, g] = mk(W, H); const r = rng(31);
  vgrad(g, 0, 0, W, 480, [[0, '#8c9496'], [.6, '#c3c5bd'], [1, '#d6d5cb']]);
  g.save(); g.filter = 'blur(18px)';
  for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(${110 + r() * 40},${116 + r() * 40},${118 + r() * 40},${.35 + r() * .3})`; g.beginPath(); g.ellipse(r() * W, 40 + r() * 160, 120 + r() * 200, 30 + r() * 40, 0, 0, 7); g.fill(); }
  g.filter = 'blur(3px)';
  for (let x = -20; x < W + 40; x += 18) { const h = 50 + r() * 70; g.fillStyle = `rgb(${46 + r() * 16},${58 + r() * 16},${46 + r() * 12})`; g.beginPath(); g.ellipse(x, 476 - h * .45, 30 + r() * 16, h, 0, 0, 7); g.fill(); }
  g.filter = 'none'; g.restore();
  // school building (left)
  tex(g, 'concrete', 0, 250, 760, 222, { base: '#d0c49f', sc: .7 });
  stains(g, 0, 250, 760, 222, 33, .9);
  g.save(); g.beginPath(); g.moveTo(-20, 252); g.lineTo(380, 190); g.lineTo(780, 252); g.closePath(); g.clip();
  vgrad(g, 0, 190, W, 62, [[0, '#6c3326'], [1, '#86453a']]);
  g.strokeStyle = 'rgba(40,16,10,.45)'; g.lineWidth = 1.5; for (let y = 194; y < 252; y += 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  tex(g, 'concrete', 0, 190, 780, 62, { sc: .5, a: .8 });
  g.restore();
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 252, 760, 10);
  for (let f = 0; f < 3; f++) {
    const y = 270 + f * 66;
    g.fillStyle = '#9a917a'; g.fillRect(0, y + 52, 760, 6);
    for (let x = 18; x < 750; x += 46) {
      vgrad(g, x, y + 8, 30, 38, [[0, '#4a5654'], [1, '#273130']]);
      g.fillStyle = 'rgba(220,228,222,.28)'; g.beginPath(); g.moveTo(x + 2, y + 10); g.lineTo(x + 16, y + 10); g.lineTo(x + 4, y + 44); g.lineTo(x + 2, y + 44); g.fill();
      g.strokeStyle = 'rgba(30,30,26,.6)'; g.lineWidth = 1.5; g.strokeRect(x, y + 8, 30, 38);
    }
  }
  // dorm building (right) — the ghost walks along its 3rd-floor corridor
  const dx0 = 820, dx1 = 1246;
  tex(g, 'concrete', dx0 - 40, 170, 40, 302, { base: '#8d877a', sc: .5 });
  for (let y = 190; y < 460; y += 36) { g.fillStyle = '#3a403e'; g.fillRect(dx0 - 28, y, 14, 24); }
  tex(g, 'concrete', dx0 - 6, 170, dx1 - dx0 + 12, 16, { base: '#a49d8b', sc: .5 });
  tex(g, 'concrete', dx0, 186, dx1 - dx0, 286, { base: '#8a8473', sc: .55 });
  [260, 330, 400, 470].forEach((fy, i) => {
    const top = fy - 62;
    tex(g, 'wall', dx0, top, dx1 - dx0, 62, { base: '#6a665a', sc: .4 });
    vgrad(g, dx0, top, dx1 - dx0, 62, [[0, 'rgba(0,0,0,.6)'], [.4, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,.05)']]);
    for (let x = dx0 + 40; x < dx1 - 20; x += 52) {
      tex(g, 'wood', x, fy - 42, 20, 42, { base: '#3c3a30', sc: .3, rot: 90 });
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x, fy - 42, 20, 3);
      g.fillStyle = '#596262'; g.fillRect(x + 26, fy - 36, 16, 14); g.fillStyle = 'rgba(200,210,205,.25)'; g.fillRect(x + 27, fy - 35, 6, 12);
    }
    tex(g, 'concrete', dx0, fy, dx1 - dx0, 8, { base: '#b7af9b', sc: .4 });
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(dx0, fy + 8, dx1 - dx0, 3);
    if (i !== 1) drawRail(g, dx0, dx1, fy);
    g.fillStyle = '#e0d8c4'; g.font = '600 9px Chakra Petch'; g.fillText('ชั้น ' + (4 - i), dx1 - 34, top + 14);
  });
  stains(g, dx0 - 40, 170, dx1 - dx0 + 46, 302, 35, .7);
  // ground
  floorTex(g, 'ground', 470, H, { base: '#a9a497', far: .35, near: 1.4, u: 40 });
  vgrad(g, 0, 470, W, 40, [[0, 'rgba(40,40,36,.45)'], [1, 'rgba(40,40,36,0)']]);
  g.fillStyle = 'rgba(70,64,56,.25)'; g.beginPath(); g.ellipse(560, 600, 380, 40, 0, 0, 7); g.fill();
  tex(g, 'concrete', 540, 478, 120, 16, { base: '#b0ab9d', sc: .4 }); tex(g, 'concrete', 560, 466, 80, 14, { base: '#8a867a', sc: .4 });
  hgrad(g, 596, 110, 8, 360, [[0, '#8f8f8a'], [.4, '#f2f2ec'], [1, '#77776f']]);
  g.fillStyle = '#efe9c8'; g.beginPath(); g.arc(600, 108, 6, 0, 7); g.fill();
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
  bars: 40, t: 0, look: 0, allow: false, susp: 0, raised: 0, fig: null, scold: 0, teacher: null, watching: false, calm: 0, listen: false, mode: 'look', phone: 0, scoldTxt: null,
  reset(o = {}) {
    if (!FLAG_BG) buildFlag();
    Object.assign(this, { look: 0, allow: false, susp: 0, scold: 0, raised: 0, calm: 0, listen: false, mode: 'look', phone: 0, scoldTxt: null }, o);
    this.fig = { on: false, x: FIG_PATH.x0, ph: 0, a: 0, door: 0 };
    this.teacher = { x: 1080, dir: -1, mode: 'walk', timer: 4, ph: 0 };
  },
  update(dt) {
    this.t += dt;
    const tgt = this.allow && this.scold <= 0 && input.hold ? 1 : 0;
    if (this.mode === 'phone') { this.phone = damp(this.phone, tgt, tgt ? 6 : 9, dt); this.look = damp(this.look, 0, 4, dt); }
    else this.look = damp(this.look, tgt, tgt ? 2.6 : 4, dt);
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
      if (this.watching && (this.mode === 'phone' ? this.phone : this.look) > .3) this.susp = clamp(this.susp + dt * 1.1);
      else this.susp = clamp(this.susp - dt * .25);
      if (this.susp >= 1) {
        this.susp = 0; this.scold = 2.6; AU.alert(); jolt(6);
        thought(this.scoldTxt || 'อาจารย์เวร: “เธอ! หันไปมองอะไร ยืนให้ตรง!”', 2.6, 'red');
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
    lit(g, 'rgb(128,134,138)', lg => { lamp(lg, 640, -260, 1300, '255,255,248', .75); lamp(lg, 380, 330, 520, '230,228,215', .25); });
  }
};

/* ---------------- the senior's phone: a chat with Gift, read and answered on the sly ---------------- */
const CH = {
  msgs: [], shown: 0, seenT: 0, typing: false, opts: null, sel: null, typed: 0, picked: null, lastUp: -1, lastClock: '', note: '',
  reset() {
    Object.assign(this, { msgs: [], shown: 0, seenT: 0, typing: false, opts: null, sel: null, typed: 0, picked: null, lastUp: -1, lastClock: '', note: '' });
    $('phMsgs').querySelectorAll('.bb:not(#phTyping)').forEach(e => e.remove()); $('phChips').innerHTML = ''; $('phText').textContent = ''; $('phNote').innerHTML = '';
  },
  show(on) { $('phone').classList.toggle('hidden', !on); document.body.classList.toggle('phoneMode', on); },
  buzz() { [0, .42].forEach(t => AU.osc('sawtooth', 120, { t, dur: .3, vol: .07, bus: 'dry', filt: ['lowpass', 260] })); },
  add(who, text, m = G.clock) { this.msgs.push({ who, text, m }); if (who === 'in') { this.typing = false; this.buzz(); } },
  bubble(k) {
    const d = document.createElement('div'); d.className = 'bb ' + k.who;
    d.innerHTML = '<span></span><i>' + fmt(k.m) + (k.who === 'out' ? ' · ส่งแล้ว' : '') + '</i>'; d.firstChild.textContent = k.text;
    $('phMsgs').insertBefore(d, $('phTyping')); $('phMsgs').scrollTop = 1e5;
  },
  ask(opts) {
    this.opts = opts; this.sel = null; this.typed = 0; this.picked = null;
    $('phChips').innerHTML = opts.map((o, i) => '<button class="chip" data-i="' + i + '"><b>' + (i + 1) + '</b>' + o + '</button>').join('');
    return until(() => this.picked != null).then(() => this.picked);
  },
  pick(i) { if (!this.opts || this.picked != null) return; this.sel = i; this.typed = 0; $('phChips').querySelectorAll('.chip').forEach((c, j) => c.classList.toggle('on', j === i)); },
  read() { return until(() => this.shown >= this.msgs.length); },
  update(dt) {
    const up = Flag.phone, el = $('phone');
    const u = Math.round(up * 200) / 200;
    if (u !== this.lastUp) { this.lastUp = u; el.style.setProperty('--up', u); }
    const c = fmt(G.clock); if (c !== this.lastClock) { this.lastClock = c; $('phClock').textContent = c; }
    if (input.pressed.Digit1) this.pick(0); if (input.pressed.Digit2) this.pick(1);
    if (up > .8) {
      this.seenT += dt;
      while (this.shown < this.msgs.length && (this.msgs[this.shown].who === 'out' || this.seenT > .6)) { if (this.msgs[this.shown].who === 'in') this.seenT = 0; this.bubble(this.msgs[this.shown++]); }
    } else this.seenT = Math.min(this.seenT, .3);
    const unread = this.msgs.slice(this.shown).filter(k => k.who === 'in');
    const note = unread.length ? '<b>กิ๊ฟ</b>' + (unread.length > 1 ? '<em>' + unread.length + '</em>' : '') + '<span></span>' : '';
    if (note + (unread.length ? unread[unread.length - 1].text : '') !== this.note) {
      this.note = note + (unread.length ? unread[unread.length - 1].text : '');
      $('phNote').innerHTML = note; if (unread.length) $('phNote').lastChild.textContent = unread[unread.length - 1].text;
    }
    $('phone').classList.toggle('unread', unread.length > 0);
    const ty = this.typing && this.shown >= this.msgs.length;
    $('phTyping').classList.toggle('on', ty); $('phStat').textContent = ty ? 'กำลังพิมพ์...' : 'ห้อง 304';
    if (this.opts && this.sel != null && this.picked == null) {
      if (up > .85 && input.hold) this.typed += dt * 15;
      const g = graphemes(this.opts[this.sel]), n = Math.min(g.length, Math.floor(this.typed));
      $('phText').textContent = g.slice(0, n).join('');
      if (n >= g.length) {
        this.picked = this.sel; this.add('out', this.opts[this.sel]); this.opts = null; this.sel = null;
        $('phChips').innerHTML = ''; $('phText').textContent = '';
        AU.nz({ dur: .14, vol: .05, type: 'bandpass', f: 2600, f2: 5000, bus: 'dry' });
      }
    }
  }
};
$('phone').addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation(); setHold('phone', true);
  const b = e.target.closest('.chip'); if (b) CH.pick(+b.dataset.i);
});
['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, () => setHold('phone', false)));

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
    tex(g, 'concrete', h.x - 30, y - 220, 60, 220, { base: '#8a877c', sc: .45, ox: h.x * 3 });
    hgrad(g, h.x - 30, y - 220, 60, 220, [[0, 'rgba(0,0,0,.55)'], [.35, 'rgba(0,0,0,.05)'], [.6, 'rgba(255,255,240,.06)'], [1, 'rgba(0,0,0,.6)']]);
    vgrad(g, h.x - 30, y - 60, 60, 60, [[0, 'rgba(30,26,18,0)'], [1, 'rgba(30,26,18,.5)']], 'multiply');
  } else {
    g.strokeStyle = '#5b5e60'; g.lineWidth = 3; g.beginPath(); g.moveTo(h.x - 48, y); g.lineTo(h.x - 48, y - 170); g.lineTo(h.x + 48, y - 170); g.lineTo(h.x + 48, y); g.stroke();
    g.strokeStyle = 'rgba(220,225,230,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(h.x - 49, y); g.lineTo(h.x - 49, y - 171); g.lineTo(h.x + 47, y - 171); g.stroke();
    for (let i = 0; i < 4; i++) {
      const cx = h.x - 36 + i * 24, c = i % 2 ? '#c9c4b6' : '#b4ae9f';
      g.fillStyle = c; g.beginPath(); g.moveTo(cx - 14, y - 166); g.lineTo(cx + 14, y - 166); g.quadraticCurveTo(cx + 18, y - 110, cx + 16, y - 70); g.lineTo(cx - 16, y - 70); g.quadraticCurveTo(cx - 18, y - 110, cx - 14, y - 166); g.fill();
      hgrad(g, cx - 16, y - 166, 32, 96, [[0, 'rgba(0,0,0,.35)'], [.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.25)']]);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(cx - 16, y - 90, 32, 20);
      g.strokeStyle = '#777'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, y - 170); g.lineTo(cx, y - 164); g.stroke();
    }
  }
}
function buildStealth() {
  const [c, g] = mk(SW, H);
  tex(g, 'concrete', 0, 0, SW, H, { base: '#3a3a36', sc: .8 });
  FLOORS.forEach((fy, f) => {
    const top = fy - 220, dado = fy - 84;
    tex(g, 'wall', 0, top, SW, dado - top, { base: '#c8c9b2', sc: .8, ox: f * 211 });
    tex(g, 'peel', 0, dado, SW, fy - dado, { base: '#7b917a', sc: .6, ox: f * 97 });
    g.fillStyle = '#3e4c3b'; g.fillRect(0, dado - 3, SW, 4);
    g.fillStyle = 'rgba(255,255,240,.25)'; g.fillRect(0, dado - 4, SW, 1);
    stains(g, 0, top, SW, 220, 50 + f, 2.4);
    vgrad(g, 0, top, SW, 60, [[0, 'rgba(30,28,22,.8)'], [1, 'rgba(30,28,22,0)']], 'multiply');
    vgrad(g, 0, fy - 40, SW, 40, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(20,18,12,.55)']], 'multiply');
    g.strokeStyle = '#6a6c66'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, top + 22); g.lineTo(SW, top + 22); g.stroke();
    for (let x = 200, k = 0; x < SW - 200; x += 260, k++) {
      tex(g, 'wood', x - 6, fy - 156, 82, 156, { base: '#3e4a40', sc: .4, rot: 90 });
      tex(g, 'wood', x + 4, fy - 146, 62, 146, { base: k === 0 ? '#5d6a63' : '#7a5c3e', sc: .32, rot: 90, ox: x * 1.3 });
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; g.strokeRect(x + 12, fy - 136, 46, 54); g.strokeRect(x + 12, fy - 72, 46, 60);
      g.strokeStyle = 'rgba(255,230,190,.1)'; g.strokeRect(x + 14, fy - 134, 42, 50);
      g.fillStyle = '#18191a'; g.fillRect(x + 4, fy - 146, 62, 12);
      g.strokeStyle = '#4a4c48'; g.lineWidth = 1.5; for (let j = 0; j < 7; j++) { g.beginPath(); g.moveTo(x + 8 + j * 9, fy - 146); g.lineTo(x + 8 + j * 9, fy - 134); g.stroke(); }
      g.fillStyle = '#b9a675'; g.beginPath(); g.arc(x + 58, fy - 74, 3.5, 0, 7); g.fill();
      vgrad(g, x + 4, fy - 40, 62, 40, [[0, 'rgba(20,14,8,0)'], [1, 'rgba(20,14,8,.5)']], 'multiply');
      g.fillStyle = '#d8d2bd'; g.fillRect(x + 18, fy - 178, 34, 15); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 18, fy - 164, 34, 2);
      g.fillStyle = '#2a2622'; g.font = '700 11px Chakra Petch'; g.textAlign = 'center'; g.fillText(k === 0 ? 'WC' : String((f + 1) * 100 + k - 1), x + 35, fy - 166.5);
      tex(g, 'paint', x + 96, fy - 144, 68, 48, { base: '#6c7466', sc: .3 });
      vgrad(g, x + 102, fy - 138, 56, 36, [[0, '#2f3a38'], [1, '#1b2221']]);
      g.strokeStyle = '#4b524c'; g.lineWidth = 2; for (let j = 1; j < 5; j++) { g.beginPath(); g.moveTo(x + 102, fy - 138 + j * 7.2); g.lineTo(x + 158, fy - 138 + j * 7.2); g.stroke(); }
    }
    tex(g, 'concrete', 0, fy, SW, 14, { base: '#7a776c', sc: .35 });
    tex(g, 'tile', 0, fy, SW, 4, { base: '#8e8a7c', sc: .2 });
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, fy + 11, SW, 3);
    tex(g, 'concrete', 0, top - 8, SW, 14, { base: '#5e5c55', sc: .35 });
    for (let x = 160; x < SW; x += 320) {
      g.fillStyle = '#2b2c2a'; g.fillRect(x - 4, top + 4, 98, 8);
      g.fillStyle = '#d8ddd2'; g.fillRect(x, top + 10, 90, 4);
    }
  });
  vgrad(g, 0, 470, 110, 220, [[0, '#e8ebe2'], [1, '#c9ccc2']]);
  g.strokeStyle = '#2a2d2a'; g.lineWidth = 3; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * 28, 470); g.lineTo(i * 28, 690); g.stroke(); }
  g.fillStyle = '#26282a'; g.fillRect(104, 470, 8, 220);
  STAIRS.forEach(s => {
    const y0 = FLOORS[s.from], y1 = FLOORS[s.from + 1], n = 11;
    g.fillStyle = '#121212'; const lx = Math.min(s.bx, s.tx) - 20, rx = Math.max(s.bx, s.tx) + 20; g.fillRect(lx, y1 - 2, rx - lx, 16);
    for (let i = 0; i < n; i++) {
      const u = i / n, x = lerp(s.bx, s.tx, u), y = lerp(y0, y1, u), w = (s.tx - s.bx) / n, sx = Math.min(x, x + w), sh = (y0 - y1) / n;
      tex(g, 'concrete', sx, y - sh, Math.abs(w) + 1, sh + 6, { base: '#6e6a5f', sc: .3, ox: i * 40 });
      g.fillStyle = '#9a9484'; g.fillRect(sx, y - sh, Math.abs(w) + 1, 3);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(sx, y + 3, Math.abs(w) + 1, 3);
    }
    g.strokeStyle = '#3b3d3e'; g.lineWidth = 4; g.beginPath(); g.moveTo(s.bx, y0 - 70); g.lineTo(s.tx, y1 - 70); g.stroke();
    g.strokeStyle = 'rgba(220,225,230,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(s.bx, y0 - 72); g.lineTo(s.tx, y1 - 72); g.stroke();
    for (let i = 0; i <= 6; i++) { const u = i / 6; g.strokeStyle = '#3b3d3e'; g.lineWidth = 2; g.beginPath(); g.moveTo(lerp(s.bx, s.tx, u), lerp(y0, y1, u) - 70); g.lineTo(lerp(s.bx, s.tx, u), lerp(y0, y1, u) - 4); g.stroke(); }
  });
  HIDES.forEach(h => drawHide(g, h));
  g.fillStyle = '#c9a463'; g.fillRect(DOOR304.x - 4, FLOORS[2] - 156, 78, 6);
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
    const tubeOn = (f, x) => { let on = f === 2 ? this.flick : 1; if (f === 2 && x > 1800) on *= .2; return on; };
    if (p.f === 2 && !this.ghostGone && this.ghostVis) drawGhost(g, 2360, FLOORS[2], .36, { t, tilt: .35, shade: .2, alpha: .85 });
    this.T.forEach(T => drawTeacher(g, T.x, FLOORS[T.f], .48, { face: T.face, busy: T.face === 0, moving: T.kind === 'patrol' && T.pause <= 0, walk: T.ph, t, shade: .12, glint: T.face !== 0 }));
    drawStudent(g, p.x, p.y, .42, { shade: p.hidden ? .6 : .08, moving: p.moving, walk: p.ph, t, alpha: p.hidden ? .5 : 1 });
    if (p.hidden) { const h = this.nearHide(); if (h) drawHide(g, h); }
    lit(g, 'rgb(34,38,44)', lg => {
      FLOORS.forEach((fy, f) => {
        const top = fy - 220;
        for (let x = 160; x < SW; x += 320) {
          const on = tubeOn(f, x); if (on < .02) continue;
          if (x + 400 < cam || x - 400 > cam + W) continue;
          lamp(lg, x + 45, top + 14, 250, '226,240,224', .95 * on, .85);
          beam(lg, [[x, top + 14], [x + 90, top + 14], [x + 200, fy], [x - 110, fy]], x + 45, top + 14, x + 45, fy, '220,236,220', .35 * on, .08 * on);
        }
      });
      lamp(lg, 30, 580, 330, '255,250,235', .9);
      lamp(lg, p.x, p.y - 80, 120, '200,190,170', .22);
      if (p.f === 2) lamp(lg, DOOR304.x + 35, FLOORS[2] - 80, 160, '255,215,150', .25 + .1 * Math.sin(t * 3));
    });
    g.save(); g.globalCompositeOperation = 'screen';
    FLOORS.forEach((fy, f) => {
      const top = fy - 220;
      for (let x = 160; x < SW; x += 320) { const on = tubeOn(f, x); if (on < .05) continue; g.fillStyle = `rgba(235,248,235,${on})`; g.fillRect(x, top + 10, 90, 4); lamp(g, x + 45, top + 12, 70, '220,240,225', .25 * on, .35); }
    });
    g.restore();
    this.T.forEach(T => {
      const y = FLOORS[T.f];
      if (T.face !== 0) {
        const ex = T.x + T.face * 14, ey = y - 200;
        const rg = this.range, fx = ex + T.face * rg;
        g.save(); g.globalCompositeOperation = 'screen';
        const gr = g.createLinearGradient(ex, 0, fx, 0); gr.addColorStop(0, 'rgba(255,205,120,.34)'); gr.addColorStop(1, 'rgba(255,205,120,.12)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(ex, ey); g.lineTo(fx, y - 210); g.lineTo(fx, y); g.lineTo(ex, y - 120); g.closePath(); g.fill();
        g.restore();
        g.strokeStyle = 'rgba(255,205,120,.6)'; g.lineWidth = 2; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(fx, y - 210); g.lineTo(fx, y); g.stroke(); g.setLineDash([]);
      }
      if (T.face === 0 && T.kind === 'turn') { g.fillStyle = T.timer < .8 ? 'rgba(255,120,90,.95)' : 'rgba(255,255,255,.8)'; g.font = '600 17px Sarabun'; g.textAlign = 'center'; g.fillText(T.timer < .8 ? '! กำลังจะหันมา' : '… ก้มจดงาน', T.x, y - 212); }
    });
    if (p.detect > .02) {
      g.fillStyle = `rgba(255,${120 - p.detect * 100},80,${.5 + p.detect * .5})`; g.font = `700 ${22 + p.detect * 18}px Sarabun`; g.textAlign = 'center';
      g.fillText('!', p.x, p.y - 170 - p.detect * 10);
    }
    if (p.f === 2) {
      const dx = DOOR304.x; g.fillStyle = `rgba(230,180,110,${.35 + .2 * Math.sin(t * 3)})`; g.fillRect(dx - 4, FLOORS[2] - 156, 78, 4);
    }
    g.restore();
    if (p.f === 2) { g.fillStyle = `rgba(3,4,8,${(1 - this.flick) * .4})`; g.fillRect(0, 0, W, H); }
  }
};

/* =====================================================================
   SCENES: TITLE / BLACK
   ===================================================================== */
let TITLE_BG = null;
function buildTitle() {
  const [c, g] = mk(W, H);
  tex(g, 'paint', 0, 0, W, H, { base: '#d2cebf', sc: 1.25 });
  stains(g, 0, 0, W, H, 77, 1.4);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(636, 0, 6, H);
  g.fillStyle = 'rgba(255,255,245,.18)'; g.fillRect(634, 0, 2, H);
  [[60, 40, 560, 640], [660, 40, 560, 640]].forEach(([x, y, w, h]) => {
    g.lineWidth = 3; g.strokeStyle = 'rgba(60,54,40,.55)'; g.strokeRect(x, y, w, h);
    g.strokeStyle = 'rgba(255,255,245,.22)'; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
  });
  const x0 = 290, w = 700, y0 = 470, n = 4, sl = 26, gp = 18;
  g.fillStyle = '#0a0806'; g.fillRect(x0 - 6, y0 - 6, w + 12, n * (sl + gp) + 6);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * (sl + gp);
    tex(g, 'paint', x0, y, w, sl, { base: '#bdb8a8', sc: .6, oy: i * 50 });
    vgrad(g, x0, y, w, sl, [[0, 'rgba(255,255,245,.25)'], [.2, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.5)']]);
  }
  vgrad(g, 0, H - 200, W, 200, [[0, 'rgba(50,40,24,0)'], [1, 'rgba(50,40,24,.55)']], 'multiply');
  TITLE_BG = c;
}
const TitleScene = {
  t: 0, eyeT: 4, eye: 0,
  update(dt) { this.t += dt; this.eyeT -= dt; if (this.eyeT <= 0) { this.eye = 1; this.eyeT = 6 + R() * 5; } this.eye = damp(this.eye, 0, 3.5, dt); },
  draw(g, t) {
    if (!TITLE_BG && IMG.t_paint) buildTitle();
    g.fillStyle = '#050403'; g.fillRect(0, 0, W, H);
    const x0 = 290, w = 700, y0 = 470, n = 4, sl = 26, gp = 18;
    if (TITLE_BG) g.drawImage(TITLE_BG, 0, 0);
    for (let i = 0; i < n; i++) {
      const y = y0 + i * (sl + gp);
      g.fillStyle = '#050403'; g.fillRect(x0, y + sl, w, gp);
      if (this.eye > .05 && i === 1 && TEX.eyes3) { const E = TEX.eyes3, k = E.height / 150; g.save(); g.globalAlpha = this.eye * .9; g.drawImage(E, 0, 38 * k, E.width, gp * k, 640 - 230, y + sl, 460, gp); g.restore(); }
      if (!TITLE_BG) { g.fillStyle = '#1a140f'; g.fillRect(x0, y, w, sl); }
    }
    const fl = .9 + .1 * Math.sin(t * 7.3) * Math.sin(t * 2.1) + (R() < .01 ? -.4 : 0);
    lit(g, 'rgb(30,32,34)', lg => {
      lamp(lg, 260, -120, 900, '235,240,225', .75 * fl);
      lamp(lg, 640, 560, 420, '200,190,170', .35);
      if (this.eye > .05) lamp(lg, 640, 530, 300, '255,255,255', this.eye);
    });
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
  await thought('ค่อยๆ หยิบมือถือ แอบพิมพ์บอกพี่...', 2.8);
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
  /* the twist: dead still, then the head ratchets round in jerks, one crack per snap; hair swings and falls away */
  await wait(covered ? .9 : .5);
  const steps = [.08, .17, .3, .37, .52, .6, .74, .86, 1];
  const holds = [.55, .3, .75, .22, .5, .28, .62, .3, .15].map(h => h * (covered ? 1 : .6));
  const total = holds.reduce((a, b) => a + b, 0) + steps.length * .07 + .75;
  AU.riser(Math.min(4.4, total));
  for (let i = 0; i < steps.length; i++) {
    AU.crack(.75 + i * .04); jolt(1.5 + i * .4);
    tween(gh, 'tilt', steps[i], .07, k => 1 - (1 - k) * (1 - k) * (1 - k));
    await wait(.07 + holds[i]);
  }
  await wait(.4);
  AU.crack(1.1);
  await Promise.all([tween(gh, 's', 1.9, .35, k => k * k), tween(gh, 'x', 600, .35, k => k * k), tween(gh, 'base', 1090, .35, k => k * k)]);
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
  thought('ส่งข้อความหาพี่ไปไม่รู้กี่ข้อความ... ยังไม่มีใครอ่านเลย', 3.2);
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
  await say('มิ้นท์', '(กระซิบ) พี่... จะเกือบชั่วโมงแล้วนะ กิ๊ฟจะไหวไหม ในตู้มันร้อนมากเลย');
  await say('พี่ (คุณ)', '(กระซิบ) อีกแป๊บเดียว ปล่อยแถวแล้วพี่จะรีบไปเปิดให้');
  hideDialog();
  CH.reset(); CH.show(true); Flag.mode = 'phone';
  [['พี่ มีคนเข้ามาในห้อง', 471], ['เดินวนอยู่หน้าตู้ ไม่ยอมออกไปเลย', 472], ['พี่... มันไม่ใช่อาจารย์', 475], ['หน้ามันเละไปครึ่งนึง ตาขาวไปหมด', 475],
   ['ประตูปิดแล้ว มันออกไปแล้วมั้ง', 478], ['มันยังอยู่!! มันมองเข้ามาในตู้', 485], ['ช่วยด้วย', 486], ['มันทุบตู้ พี่ช่วยหนูด้วย', 486], ['หายใจไม่ออกแล้ว', 488]]
    .forEach(([t, m]) => CH.msgs.push({ who: 'in', text: t, m }));
  CH.buzz();
  await thought('มือถือในกระเป๋ากระโปรงสั่น... สั่นไม่หยุด', 2.8);
  await thought('ตอนเคารพธงชาติ หยิบขึ้นมาดูไม่ได้เลย — ข้อความจากกิ๊ฟ 9 ข้อความ', 3.4);
  $('watch').classList.remove('hidden');
  const hk = () => { $('watch').classList.toggle('on', Flag.watching); $('watchTxt').textContent = Flag.watching ? 'อาจารย์เวรกำลังมองมา!' : 'อาจารย์เวรไม่ได้มอง'; meter('อาจารย์เวรสงสัย', Flag.susp); CH.update(DT); if (G.clock < 500) G.clock += DT / 5; };
  hooks.push(hk);
  Flag.scoldTxt = 'อาจารย์เวร: “เธอ! เล่นโทรศัพท์ตอนเข้าแถวเหรอ เก็บเดี๋ยวนี้!”';
  Flag.allow = true;
  const isT = document.body.classList.contains('touch');
  prompt(holdTxt('แอบหยิบมือถือขึ้นมาอ่าน · ซ่อนเมื่ออาจารย์เวรหันมา'));
  await CH.read();
  prompt(null);
  tlMark('senior', 'แชทจากกิ๊ฟ: “ช่วยด้วย”');
  await thought('ผู้หญิงที่พี่เห็นเดินเข้าห้อง... ไม่ใช่อาจารย์เวรเหรอ?', 3);
  const askTxt = (isT ? 'แตะข้อความค้างไว้' : 'กด <kbd>1</kbd>/<kbd>2</kbd> หรือคลิกเลือก แล้วกดค้าง <kbd>Space</kbd>') + ' — แอบพิมพ์ตอบกิ๊ฟ';
  prompt(askTxt);
  const r1 = await CH.ask(['นั่นอาจารย์เวรรึเปล่า พี่เห็นเดินเข้าห้องไป', 'ใจเย็นๆ นะ อยู่นิ่งๆ อย่าเพิ่งส่งเสียง']);
  prompt(holdTxt('รอกิ๊ฟตอบ · ซ่อนเมื่ออาจารย์เวรหันมา'));
  await wait(1.2); CH.typing = true; await wait(2.6);
  CH.add('in', r1 === 0 ? 'ไม่ใช่อาจารย์!! ไม่ใช่คนด้วย' : 'หนูนิ่งที่สุดแล้ว มันรู้ว่าหนูอยู่ในนี้');
  await wait(.8); CH.typing = true; await wait(2);
  CH.add('in', 'ตอนนี้เงียบไปแล้ว แต่หนูรู้ว่ามันยังอยู่ในห้อง');
  await CH.read();
  prompt(askTxt);
  await CH.ask(['อีกแป๊บเดียวปล่อยแถว พี่จะรีบขึ้นไป', 'ทนอีกนิดนะ พี่จะแอบขึ้นไปเปิดให้']);
  prompt(holdTxt('รอกิ๊ฟตอบ · ซ่อนเมื่ออาจารย์เวรหันมา'));
  await wait(1.4); CH.typing = true; await wait(2.2);
  CH.add('in', 'ค่ะ');
  await CH.read();
  CH.typing = true; await wait(2.4); CH.typing = false; await wait(1.6); CH.typing = true; await wait(3);
  AU.set('pa', .18, 1.5); AU.set('drone', .12, 2);
  CH.add('in', 'ไม่ต้องรีบนะพี่');
  await wait(1.1);
  CH.add('in', 'ตอนนี้กิ๊ฟไม่ได้อยู่คนเดียวแล้ว');
  await CH.read();
  prompt(null);
  AU.set('tens', .03, 1); jolt(2);
  tlMark('senior', 'ข้อความสุดท้ายจากเครื่องของกิ๊ฟ');
  await thought('...กิ๊ฟแทนตัวเองว่า “หนู” มาตลอด', 3);
  await thought('แล้วใครเป็นคนพิมพ์ข้อความนี้...', 3, 'red');
  Flag.allow = false;
  await wait(.6);
  CH.show(false); Flag.mode = 'look'; Flag.scoldTxt = null;
  AU.set('tens', 0, 3); AU.set('pa', .34, 2);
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
    'ส่วนข้อความสองข้อความสุดท้าย...<br>กิ๊ฟยืนยันว่า เธอไม่ได้เป็นคนพิมพ์',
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

/* build the heavy scene backgrounds one per idle slice while the title is up, so chapters start without a hitch */
function prebuild() {
  const jobs = [() => !ROOM_BG && buildRoom(), () => !OUT_BG && buildOutside(), () => !WOOD_IN && bakeInside(), () => !FLAG_BG && buildFlag(), () => !ST_BG && buildStealth()];
  const next = () => { const j = jobs.shift(); if (!j) return; j(); (window.requestIdleCallback || (f => setTimeout(f, 60)))(next, { timeout: 400 }); };
  setTimeout(next, 300);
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
  await Promise.all([loadImg('g1', 'assets/ghost1.png'), loadImg('g2', 'assets/ghost2.png'), loadImg('g3', 'assets/ghost3.png'), loadTextures()]);
  TEX.face = makeFace(); TEX.eyes = makeEyes(); TEX.eyes3 = makeEyes3(); TEX.face3 = makeFace3();
  prebuild();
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
  { id: 'senior2', name: 'ข้อความจากกิ๊ฟ', role: 'senior', time: 490, fn: seniorPart2 },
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
/* leaving the app (home button, call, lock): pause with the menu up, so nothing plays on unseen */
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('chapBtn').classList.contains('hidden')) setPaused(true); });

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
  if (CH.opts && CH.sel == null) CH.pick(0);
  if (/แตะข้อความ|เลือก/.test(pt)) setHold('bot', true);
  if (botT > .4) { botT = 0; input.advance = true; if (G.scene === Room && Room.hot) { const h = Room.hot; input.click = { x: h.x + h.w / 2, y: h.y + h.h / 2 }; } }
  if (G.scene === Stealth) { if (BOTPLAY) stealthBot(); else if (Stealth.t > 3) Stealth.done = true; document.body.dataset.catches = Stealth.catches; }
  if (!$('title').classList.contains('hidden') && TEX.face3) $('startBtn').click();
  document.body.dataset.clock = fmt(G.clock); document.body.dataset.sfx = AU.buf ? Object.keys(AU.buf).join(",") : "none";
}
let last = performance.now();
const PROBE = new URLSearchParams(location.search).get('perf') ? { n: -60, js: 0, iv: 0 } : null;
const PERF = { ema: 1 / 60, t: 0 };
function frame(now) {
  /* 120 Hz screens: render every other refresh (60 fps) to halve GPU work; 60/90 Hz run every refresh */
  if (!BOT && now - last < 9.5) { requestAnimationFrame(frame); return; }
  const rdt = (now - last) / 1000;
  if (!BOT && !G.paused && rdt < .25 && !document.hidden && !QS.get('q')) {
    Q.ema = lerp(Q.ema, rdt, .06); PERF.t += rdt;
    if (PERF.t > 2.5 && Q.ema > 1 / 44 && Q.tier > 0) {
      Q.slow += rdt;
      if (Q.slow > 1.5) { Q.tier--; Q.slow = 0; PERF.t = 0; Q.ema = 1 / 60; resize(); try { localStorage.setItem('qtier', Q.tier); } catch (e) { } }
    } else Q.slow = Math.max(0, Q.slow - rdt * .5);
  }
  const pt0 = performance.now();
  const dt = G.paused ? 0 : Math.min(.05, rdt) * (BOT || 1); last = now; DT = dt; G.time += dt; G.frame++;
  if (G.paused) { input.click = null; input.advance = false; input.pressed = {}; }
  else {
    if (BOT) botStep(dt);
    tickTweens(dt); tickWaiters(dt); hooks.slice().forEach(h => h(dt));
    if (G.scene && G.scene.update) G.scene.update(dt);
    AU.update(dt);
  }
  FX.shake *= Math.exp(-7 * dt); FX.flash *= Math.exp(-4 * dt); FX.glitch *= Math.exp(-2.6 * dt);
  FX.heat = G.scene === Inside ? clamp((Inside.heat - .25) / .7) : 0;
  FX.bars = damp(FX.bars, (G.scene && G.scene.bars) || 0, 2.5, Math.max(dt, 1 / 60));
  FX.weaveX = damp(FX.weaveX, (R() - .5) * 1.6, 6, 1 / 60); FX.weaveY = damp(FX.weaveY, (R() - .5) * 1.2, 6, 1 / 60);
  if ((!BOT || G.frame % 6 === 0) && GL.on && G.scene) GL.render();
  else if (!BOT || G.frame % 6 === 0) {
    ctx.setTransform(K, 0, 0, K, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(FX.weaveX, FX.weaveY);
    if (FX.shake > .2) ctx.translate((R() - .5) * FX.shake, (R() - .5) * FX.shake);
    if (G.scene) G.scene.draw(ctx, G.time);
    ctx.restore();
    postFX(ctx, GL.on);
    if (GL.on) GL.render();
  }
  updateHUD();
  if (PROBE) { PROBE.n++; if (PROBE.n <= 0) { PROBE.js = PROBE.iv = 0; } else PROBE.js += performance.now() - pt0; PROBE.iv += rdt; if (PROBE.n % 120 === 0 && PROBE.n > 0) console.log('PERF ' + (GL.on ? 'gl' : '2d') + ' q' + Q.tier + ' js ' + (PROBE.js / PROBE.n).toFixed(2) + 'ms frame ' + (PROBE.iv / PROBE.n * 1000).toFixed(2) + 'ms'); }
  input.click = null; input.advance = false; input.pressed = {};
  if (BOT) setTimeout(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* test hook: ?shot=<name> renders a fixed moment for screenshots */
async function shot(name) {
  await Promise.all([loadImg('g1', 'assets/ghost1.png'), loadImg('g2', 'assets/ghost2.png'), loadImg('g3', 'assets/ghost3.png'), loadTextures()]);
  TEX.face = makeFace(); TEX.eyes = makeEyes(); TEX.eyes3 = makeEyes3(); TEX.face3 = makeFace3();
  $('title').classList.add('hidden'); const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 0;
  showHUD(true); G.clock = 472;
  const S = {
    room: () => { setRole('senior', 'ห้อง 304'); setScene(Room); Room.reset('prologue'); },
    inside0: () => { setRole('gift', 'ในตู้'); setScene(Inside); Inside.reset({ heat: .5 }); },
    inside1: () => { setRole('gift', 'ในตู้'); setScene(Inside); Inside.reset({ heat: .5, door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 560, pacing: true }); },
    icon: () => { showHUD(false); $('vig').style.display = 'none'; FX.grain = .5; setScene({ draw(g, t) {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      tex(g, 'paint', 280, 0, 720, 720, { base: '#d6d2c2', sc: 1.4 });
      stains(g, 280, 0, 720, 720, 12, .8);
      const x0 = 320, w = 640, n = 3, sl = 120, gp = 72, y0 = 360 - (n * sl + (n - 1) * gp) / 2, gc = y0 + sl + gp / 2;
      g.fillStyle = '#070505'; g.fillRect(x0 - 10, y0 - 10, w + 20, n * sl + (n - 1) * gp + 20);
      for (let i = 0; i < n; i++) {
        const y = y0 + i * (sl + gp);
        if (i === 0) { g.save(); g.beginPath(); g.rect(x0, y + sl, w, gp); g.clip(); g.drawImage(TEX.face3, 640 - 330, gc - 182, 660, 360); g.restore(); }
        tex(g, 'paint', x0, y, w, sl, { base: '#c9c4b2', sc: .9, oy: i * 70 });
        vgrad(g, x0, y, w, sl, [[0, 'rgba(255,255,245,.35)'], [.15, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.55)']]);
      }
      lit(g, 'rgb(26,28,30)', lg => { lamp(lg, 470, 80, 700, '240,242,230', .85); lamp(lg, 640, gc, 330, '255,255,255', 1, .45); });
      g.save(); g.globalCompositeOperation = 'screen'; [[640 - 330 + 115, gc], [640 - 330 + 536, gc]].forEach(([ex, ey]) => { lamp(g, ex, ey, 18, '255,255,250', .28); lamp(g, ex, ey, 5, '255,255,255', .7); }); g.restore(); SCR.length = 0;
    } }); },
    neck: () => { showHUD(false); setScene({ draw(g, t) { g.fillStyle = '#5a6068'; g.fillRect(0, 0, W, H); [0, .3, .55, .8, 1].forEach((k, i) => drawGhost(g, 140 + i * 250, 690, .95, { t, tilt: k, shade: 0 })); } }); },
    neckpx: () => { showHUD(false); const ks = [0, .3, .55, .8, 1]; setScene({ draw() { }, px: { build() { this.root = new PIXI.Container(); this.root.addChild(new PIXI.Graphics().rect(0, 0, W, H).fill(0x5a6068)); this.rigs = ks.map(() => { const g = buildGhostPx(0); this.root.addChild(g.root); return g; }); }, update(t) { this.rigs.forEach((g, i) => updateGhostPx(g, 140 + i * 250, 690, .95, { t, tilt: ks[i] })); }, render() { }, resize() { } } }); },
    tilt: () => { setScene(Inside); Inside.reset({ door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 640, tilt: .8, s: 1.4, base: 942 }); },
    reveal: () => { setScene(Inside); Inside.reset({ door: 1 }); Inside.force = 1; Inside.peek = 1; Object.assign(Inside.gh, { on: true, x: 600, tilt: 1, s: 1.9, base: 1090, reveal: 1, push: .4 }); },
    scare: () => { S.reveal(); hooks.push(() => { FX.glitch = .85; }); },
    eyes: () => { setScene(Inside); Inside.reset({}); Inside.force = 1; Inside.peek = 1; Inside.eyes = 1; },
    pray: () => { setScene(Inside); Inside.reset({ heat: .9 }); Inside.banging = true; Inside.pray = 1; Inside.panic = .6; },
    flag: () => { setRole('senior', 'ลานเสาธง'); setScene(Flag); Flag.reset({}); },
    chat: () => { setRole('senior', 'ลานเสาธง'); setScene(Flag); Flag.reset({ raised: 1, allow: true, mode: 'phone', calm: 99 }); G.clock = 492; setHold('shot', true); CH.reset(); CH.show(true);
      [['พี่ มีคนเข้ามาในห้อง', 471], ['หน้ามันเละไปครึ่งนึง ตาขาวไปหมด', 475], ['มันยังอยู่!! มันมองเข้ามาในตู้', 485], ['ช่วยด้วย', 486], ['มันทุบตู้ พี่ช่วยหนูด้วย', 486]].forEach(([t, m]) => CH.msgs.push({ who: 'in', text: t, m }));
      CH.shown = 5; CH.msgs.forEach(k => CH.bubble(k)); CH.ask(['นั่นอาจารย์เวรรึเปล่า พี่เห็นเดินเข้าห้องไป', 'ใจเย็นๆ นะ อยู่นิ่งๆ อย่าเพิ่งส่งเสียง']); CH.pick(0); CH.typed = 14;
      hooks.push(() => CH.update(0)); document.body.classList.add('phoneMode'); prompt('แตะข้อความค้างไว้ — แอบพิมพ์ตอบกิ๊ฟ'); thought('ผู้หญิงที่พี่เห็นเดินเข้าห้อง... ไม่ใช่อาจารย์เวรเหรอ?', 30); },
    chatdown: () => { setRole('senior', 'ลานเสาธง'); setScene(Flag); Flag.reset({ raised: 1, mode: 'phone' }); G.clock = 490; CH.reset(); CH.show(true);
      [['พี่ มีคนเข้ามาในห้อง', 471], ['หายใจไม่ออกแล้ว', 488]].forEach(([t, m]) => CH.msgs.push({ who: 'in', text: t, m })); hooks.push(() => CH.update(0)); prompt('กดค้าง Space หรือคลิกค้าง — แอบหยิบมือถือขึ้นมาอ่าน · ซ่อนเมื่ออาจารย์เวรหันมา'); },
    flagzoom: () => { setScene(Flag); Flag.reset({}); Flag.look = 1; Flag.fig.on = true; Flag.fig.a = 1; Flag.fig.x = 1000; },
    stealth: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 900; Stealth.cam = 300; },
    stealth2: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 1700; Stealth.p.f = 1; Stealth.p.y = FLOORS[1]; Stealth.cam = 1100; },
    stealth3: () => { setScene(Stealth); Stealth.reset(); Stealth.p.x = 700; Stealth.p.f = 2; Stealth.p.y = FLOORS[2]; Stealth.cam = 1320; },
    rescue: () => { setScene(Room); Room.reset('rescue'); Room.w1Open = 1; },
    talk: () => { setRole('senior', 'ห้อง 304'); setScene(Room); Room.reset('prologue'); say('มิ้นท์', 'กิ๊ฟ… เข้าไปในตู้ก่อน เดี๋ยวพี่ล็อกให้ ไม่มีใครเห็นหรอก'); },
    rescue2: () => { setScene(Room); Room.reset('rescue'); Object.assign(Room.gift, { state: 'sit', x: 560, base: 660, s: 1.05 }); },
    final: () => { setScene(Room); Room.reset('final'); Room.zoom = 1; Room.zx = W1.x + 47; Room.zy = W1.y + 61; Room.eyes = 1; },
    card: () => { setScene(Black); $('card').classList.remove('hidden'); $('cKick').textContent = 'ขณะเดียวกัน'; $('cName').textContent = 'กิ๊ฟ'; $('cTag').textContent = ROLES.gift.tag; $('cLoc').textContent = 'ในตู้เสื้อผ้า'; $('cClock').textContent = '07:50'; $('cSub').textContent = 'ผ่านไปประมาณ 20 นาทีแล้ว'; $('card').style.setProperty('--acc', ROLES.gift.acc); }
  };
  (S[name] || S.room)();
  if (QS.get('bench')) setTimeout(() => { const n = 60, t0 = performance.now(); for (let i = 0; i < n; i++) { G.frame++; ctx.setTransform(K, 0, 0, K, 0, 0); G.scene.draw(ctx, G.time); postFX(ctx, GL.on); if (GL.on) GL.render(); } if (GL.on) GL.r.gl.readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); else ctx.getImageData(0, 0, 1, 1); document.body.dataset.ms = ((performance.now() - t0) / n).toFixed(2); console.log('BENCH ' + (GL.on ? 'gl ' : '2d ') + document.body.dataset.ms + ' canvas ' + cvs.width + 'x' + cvs.height); }, 1500);
}
const SHOT = QS.get('shot');
if (SHOT) shot(SHOT); else main();
