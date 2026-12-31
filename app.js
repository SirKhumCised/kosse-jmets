import { loadImage, cutout, measure, toBlob } from "./cut.js";
import { makeBackup, readBackup, blobToDataURL, dataURLToBlob } from "./backup.js";

/* Kossé j'mets? — deux roues, hauts en haut, bas en bas. Tout reste sur ce téléphone. */
const DEMO = [];
const DEMO_ID = new Set();
const $ = id => document.getElementById(id);
const mod = (a, n) => ((a % n) + n) % n;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const setText = (e, t) => { if (e.textContent !== t) e.textContent = t; };

/* ───────────── dates ───────────── */
const WD = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"], MO = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const pad = (v, k = 2) => String(v).padStart(k, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addDays = (d, k) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
const fmt = d => WD[d.getDay()] + " " + d.getDate() + " " + MO[d.getMonth()];
const ISO = /^\d{4}-\d\d-\d\d$/, HEX = /^#[0-9a-f]{6}$/i, UID = /^u-[a-z0-9]{4,12}$/;

/* ───────────── state: this browser first; a signed-in viewer who may write also gets a private copy that follows them ───────────── */
const KEY = "kosse-jmets-v1";
let S = { v: 2, log: {}, dirty: [], hidden: [], own: [], sound: true, ban: [], fav: [] };
const cleanPairs = a => Array.isArray(a) ? [...new Set(a.filter(c => typeof c === "string" && c.length <= 34 && c.split("|").length === 2))].slice(0, 3000) : [];
const pk = (t, b) => t + "|" + b;
const num = (v, a, b, d) => typeof v === "number" && isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
const str = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
function cleanOwn(a) {
  const out = [], seen = new Set(); if (!Array.isArray(a)) return out;
  for (const x of a.slice(0, 200)) {
    if (!x || typeof x !== "object" || !UID.test(x.id) || seen.has(x.id) || (x.k !== "top" && x.k !== "bot")) continue; seen.add(x.id);
    out.push({ id: x.id, k: x.k, c: str(x.c, 8) || "??", n: str(x.n, 60), w: num(x.w, 8, 4000, 600), h: num(x.h, 8, 4000, 600), bw: num(x.bw, .2, 1, .7), ww: num(x.ww, .2, 1, .7), ax: num(x.ax, 0, 1, .5), dy: num(x.dy, 0, .3, 0), tone: HEX.test(x.tone) ? x.tone : "#777777", L: num(x.L, 0, 100, 40), C: num(x.C, 0, 150, 5), earth: !!x.earth, photo: !!x.photo });
  }
  return out;
}
const cleanIds = a => Array.isArray(a) ? [...new Set(a.filter(c => typeof c === "string" && c.length <= 16))].slice(0, 400) : [];
const cleanLog = o => { const r = {}; if (o && typeof o === "object") for (const k of Object.keys(o).sort().slice(-400)) { const v = o[k]; if (ISO.test(k) && Array.isArray(v) && v.length === 2 && v.every(s => typeof s === "string" && s.length <= 16)) r[k] = [v[0], v[1]]; } return r; };
const localSave = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
try {
  const r = JSON.parse(localStorage.getItem(KEY) || "null");
  if (r && r.v === 2) { S.log = cleanLog(r.log); S.dirty = cleanIds(r.dirty); S.hidden = cleanIds(r.hidden).filter(c => DEMO_ID.has(c)); S.own = cleanOwn(r.own); S.sound = r.sound !== false; S.ban = cleanPairs(r.ban); S.fav = cleanPairs(r.fav); }
} catch (e) { }

/* photos of added pieces live in the browser's database, keyed by piece id */
const idb = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => { try { const r = indexedDB.open("kosse-jmets", 1); r.onupgradeneeded = () => r.result.createObjectStore("g"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction("g", mode), q = fn(t.objectStore("g")); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); }));
  const lim = q => Promise.race([q, new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 5000))]);      // a frame that may not use the database can leave a request unanswered
  return { get: k => lim(tx("readonly", s => s.get(k))), put: (k, v) => lim(tx("readwrite", s => s.put(v, k))), del: k => lim(tx("readwrite", s => s.delete(k))) };
})();
const urls = new Map(), blobs = new Map(), synced = new Set();
let keeps = true;                                           // false when the browser refuses to store photos
async function loadOwn() {
  await Promise.all(S.own.map(async x => { try { const r = await idb.get(x.id); if (r && r.blob) { blobs.set(x.id, r.blob); urls.set(x.id, URL.createObjectURL(r.blob)); if (r.synced) synced.add(x.id); } } catch (e) { keeps = false; } }));
}

function save() { localSave(); }
function storeNote() {
  $("store").textContent = keeps ? "Tout reste juste sur ce téléphone, rien n'est envoyé nulle part. Fais une copie de temps en temps, surtout avant de changer de téléphone." : "Ce navigateur ne garde pas les photos : ce que tu ajoutes va disparaître si tu fermes l'appli.";
}

/* ───────────── the closet and its two wheels ───────────── */
let TOPS = [], BOTS = [];
const BY = new Map();
const Wt = { kind: "top", pos: 0, vel: 0, tgt: 0, n: 0, last: 0, drag: false, spin: null, hold: false, els: [], items: [], ph: null };
const Wb = { kind: "bot", pos: 0, vel: 0, tgt: 0, n: 0, last: 0, drag: false, spin: null, hold: false, els: [], items: [], ph: null };
const curIdx = w => w.n ? mod(w.tgt, w.n) : -1, curItem = w => w.n ? w.items[mod(w.tgt, w.n)] : null;
const near = (d, n) => { d = mod(d, n); return d > n / 2 ? d - n : d; };
const nv = w => Math.max(w.n, 7);                          // a wheel is drawn with at least seven teeth, so a small closet still sits on a wide arc
const isDirty = it => !!it && S.dirty.includes(it.id);
const isBan = (T, B) => !!T && !!B && S.ban.includes(pk(T.id, B.id));
const isFav = (T, B) => !!T && !!B && S.fav.includes(pk(T.id, B.id));
let spinning = false;

const stage = $("stage"), rail = $("rail"), gT = $("gT"), gB = $("gB");
const HANGER = '<svg viewBox="0 0 200 120" aria-hidden="true"><path d="M100 34v-8a11 11 0 1 0-11-11"/><path d="M100 34 18 74a6 6 0 0 0 3 11h158a6 6 0 0 0 3-11Z"/></svg>';
function mkG(it, i, kind) {
  const e = el("div", "g " + kind + (it.photo ? " photo" : "")); e.dataset.k = kind; e.dataset.i = i;
  const im = new Image(); im.alt = ""; im.draggable = false; im.decoding = "async"; im.src = it.src;
  e.append(im, el("span", "tag", it.n || it.c), el("span", "stamp", "Au lavage")); return e;
}
function mkPh(kind) { const e = el("div", "g free " + kind); e.dataset.k = kind; e.dataset.i = -1; e.innerHTML = HANGER; e.append(el("span", "tag", kind === "top" ? "Pas encore de hauts · touche pour en ajouter" : "Pas encore de bas · touche pour en ajouter")); return e; }
function rebuild(focus) {
  const keep = [curItem(Wt), curItem(Wb)].map(x => x && x.id), was = [curIdx(Wt), curIdx(Wb)];
  const all = [...DEMO.filter(x => !S.hidden.includes(x.id)), ...S.own.filter(x => urls.has(x.id)).map(x => ({ ...x, src: urls.get(x.id) }))];
  TOPS = all.filter(x => x.k === "top"); BOTS = all.filter(x => x.k === "bot");
  BY.clear(); for (const x of DEMO) BY.set(x.id, x); for (const x of S.own) BY.set(x.id, x);
  rail.textContent = "";
  [Wt, Wb].forEach((w, j) => {
    w.items = j ? BOTS : TOPS; w.n = w.items.length; w.els = w.items.map((it, i) => mkG(it, i, w.kind)); w.ph = w.n ? null : mkPh(w.kind);
    rail.append(...w.els); if (w.ph) rail.append(w.ph);
    let i = w.items.findIndex(x => x.id === focus); if (i < 0) i = w.items.findIndex(x => x.id === keep[j]); if (i < 0) i = Math.max(0, Math.min(was[j], w.n - 1));
    w.tgt = w.pos = w.last = i; w.vel = 0; w.spin = null; w.drag = false; if (w.n < 2) w.hold = false;
  });
  spinning = false; buildMap(); buildParts(); layout(); renderAll();
}

const G = { W: 0, H: 0, cx: 0, cy: 0, p: 300, R1: 0, R2: 0, sep: 0, sepT: 0 };
const OV = .035, TOPMAX = .94, BOTMAX = 1.06;
function gearPath(R, N, phase) {
  const m = 2 * R / N, Ra = R + m * .9, Rr = R - m * 1.1, dl = 2 * Math.PI / N; let d = "";
  for (let k = 0; k < N; k++) { const a = phase + k * dl; for (const [r, o] of [[Rr, -.27], [Ra, -.13], [Ra, .13], [Rr, .27]]) { const an = a + o * dl; d += (d ? "L" : "M") + (r * Math.cos(an)).toFixed(1) + " " + (r * Math.sin(an)).toFixed(1); } }
  return d + "Z";
}
function spokes(R, N, r0, r1, phase) { let s = ""; for (let k = 0; k < N; k++) { const a = phase + (k + .5) * 2 * Math.PI / N, c = Math.cos(a), q = Math.sin(a); s += '<line x1="' + (r0 * c).toFixed(1) + '" y1="' + (r0 * q).toFixed(1) + '" x2="' + (r1 * c).toFixed(1) + '" y2="' + (r1 * q).toFixed(1) + '"/>'; } return s; }
const WIDE = 1280;
function layout() {
  const r = stage.getBoundingClientRect(); G.W = r.width; G.H = r.height; if (!G.W) return;
  const wide = G.W >= WIDE, plate = $("plate").getBoundingClientRect();
  const y0 = wide ? 18 : 64, y1 = Math.max(y0 + 200, plate.top - r.top - 10);
  const pW = wide ? Math.min(460, Math.max(250, G.W * .27)) : Math.min(330, G.W * .6);
  G.p = Math.min(pW, (y1 - y0) / (TOPMAX + BOTMAX - 2 * OV - .12));
  const used = (TOPMAX + BOTMAX - 2 * OV - .12) * G.p;
  G.cx = G.W / 2; G.cy = y0 + (y1 - y0 - used) / 2 + (TOPMAX - OV) * G.p;
  const n1 = nv(Wt), n2 = nv(Wb); G.R1 = n1 * G.p / (2 * Math.PI); G.R2 = n2 * G.p / (2 * Math.PI);
  const size = (e, w, h, ox, oy) => { e._w = w; e._h = h; e.style.width = w + "px"; e.style.height = h + "px"; e.style.transformOrigin = ox + "px " + oy + "px"; };
  /* every piece fits the same frame, whatever the shape or size of its photo: nothing is cropped, proportions are kept */
  const fit = (it, bw, bh) => { const k = Math.min(bw / it.w, bh / it.h); return [it.w * k, it.h * k]; };
  TOPS.forEach((it, i) => { const [w, h] = fit(it, .86 * G.p, .84 * G.p); size(Wt.els[i], w, h, it.ax * w, h); });
  BOTS.forEach((it, i) => { const [w, h] = fit(it, .74 * G.p, .98 * G.p); size(Wb.els[i], w, h, it.ax * w, 0); });
  if (Wt.ph) size(Wt.ph, .46 * G.p, .276 * G.p, .23 * G.p, .276 * G.p); if (Wb.ph) size(Wb.ph, .46 * G.p, .276 * G.p, .23 * G.p, 0);
  const m1 = 2 * G.R1 / (n1 * 5), m2 = 2 * G.R2 / (n2 * 5);
  gT.innerHTML = '<path class="body" d="' + gearPath(G.R1, n1 * 5, Math.PI / 2) + '"/><circle class="pitch" r="' + G.R1.toFixed(1) + '"/><circle r="' + (G.R1 - m1 * 2.6).toFixed(1) + '"/>' + spokes(G.R1, n1, G.R1 - m1 * 2.6, G.R1 - m1 * 2.6 - G.p * 1.25, Math.PI / 2);
  gB.innerHTML = '<path class="body" d="' + gearPath(G.R2, n2 * 5, -Math.PI / 2 + Math.PI / (n2 * 5)) + '"/><circle class="pitch" r="' + G.R2.toFixed(1) + '"/><circle r="' + (G.R2 - m2 * 2.6).toFixed(1) + '"/><circle r="' + (G.p * .2).toFixed(1) + '"/><circle r="' + (G.p * .05).toFixed(1) + '"/>' + spokes(G.R2, n2, G.R2 - m2 * 2.6, G.p * .2, -Math.PI / 2);
  const yT = G.cy - .42 * G.p, yB = G.cy + .5 * G.p, ax = Math.max(8, G.cx - Math.min(G.W / 2 - 8, .62 * G.p) );
  for (const [id, x, y] of [["aTL", ax, yT], ["aTR", G.W - ax, yT], ["aBL", ax, yB], ["aBR", G.W - ax, yB]]) { const b = $(id); b.style.left = x + "px"; b.style.top = y + "px"; }
  const pl = $("ptL"), pr = $("ptR"); pl.style.left = (G.cx - .44 * G.p) + "px"; pr.style.left = (G.cx + .44 * G.p) + "px"; pl.style.top = pr.style.top = G.cy + "px";
  draw();
}
function place(w, R, up) {
  const N = nv(w);
  if (w.ph) { const e = w.ph; e.style.visibility = "visible"; e.style.opacity = 1; e.style.transform = "translate(" + (G.cx - e._w / 2).toFixed(1) + "px," + (up ? G.cy - .2 * G.p - e._h : G.cy + .2 * G.p).toFixed(1) + "px)"; return; }
  for (let i = 0; i < w.n; i++) {
    const e = w.els[i]; let d = i - w.pos; d -= w.n * Math.round(d / w.n); const ad = Math.abs(d);
    if (ad > 2.25) { if (e._v !== 0) { e.style.visibility = "hidden"; e._v = 0; } continue; }
    if (e._v !== 1) { e.style.visibility = "visible"; e._v = 1; }
    const th = d * 2 * Math.PI / N, it = w.items[i];
    const x = G.cx + R * Math.sin(th), lift = R * (1 - Math.cos(th));
    const s = 1 - .24 * Math.min(ad, 1) - .08 * Math.min(Math.max(ad - 1, 0), 1);
    let o = ad < 1 ? 1 - .5 * ad : Math.max(0, .5 * (1.9 - ad) / .9);
    if (w.n < 5) o *= Math.max(0, Math.min(1, (w.n / 2 - ad) / .4));       // a piece leaving one side of a small wheel fades before it returns on the other
    const tx = x - it.ax * e._w, ty = up ? G.cy - G.sep - lift + OV * G.p - e._h * (1 - (it.dy || 0)) : G.cy + G.sep + lift - OV * G.p;
    e.style.transform = "translate(" + tx.toFixed(2) + "px," + ty.toFixed(2) + "px) rotate(" + ((up ? -.5 : .4) * th).toFixed(4) + "rad) scale(" + s.toFixed(4) + ")";
    e.style.opacity = o.toFixed(3); e.style.zIndex = (up ? 30 : 20) - Math.round(ad * 4);
    e.style.setProperty("--f", Math.min(1, ad * 3).toFixed(2));
  }
}
function draw() {
  place(Wt, G.R1, true); place(Wb, G.R2, false);
  gT.setAttribute("transform", "translate(" + G.cx.toFixed(1) + " " + (G.cy - G.sep - G.R1).toFixed(1) + ") rotate(" + (Wt.pos * 360 / nv(Wt)).toFixed(3) + ")");
  gB.setAttribute("transform", "translate(" + G.cx.toFixed(1) + " " + (G.cy + G.sep + G.R2).toFixed(1) + ") rotate(" + (-Wb.pos * 360 / nv(Wb)).toFixed(3) + ")");
}

/* ───────────── motion: a spring per wheel, a run-down when spun, a click per tooth ───────────── */
const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
let running = false, lastTs = 0, AC = null, lastTick = 0, handled = false;
function unlock() { handled = true; $("hint").classList.add("off"); if (AC || !S.sound) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch (e) { AC = null; } }
function tick(w, land) {
  if (!AC || !S.sound || AC.state !== "running") return; const t = AC.currentTime, hi = w === Wt;
  if (!land) { if (t - lastTick < .026) return; lastTick = t; }
  const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(), len = land ? .16 : .05;
  o.type = "square"; o.frequency.setValueAtTime(land ? (hi ? 520 : 390) : (hi ? 1900 : 1250), t); o.frequency.exponentialRampToValueAtTime(land ? (hi ? 180 : 130) : (hi ? 700 : 460), t + len * .6);
  f.type = "bandpass"; f.frequency.value = land ? 600 : (hi ? 2400 : 1500); f.Q.value = land ? 1.2 : 3;
  g.gain.setValueAtTime(land ? .11 : .05, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  o.connect(f); f.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + len + .01);
}
function frame(ts) {
  const dt = Math.min(.034, (ts - lastTs) / 1000 || .016); lastTs = ts; let live = false, landed = false;
  for (const w of [Wt, Wb]) {
    if (w.drag) live = true;
    else if (w.spin) {
      const u = Math.min(1, (ts - w.spin.t0) / w.spin.dur), e = 1 - Math.pow(1 - u, 4);
      w.pos = w.spin.from + (w.spin.to - w.spin.from) * e; w.vel = 0;
      if (u >= 1) { w.pos = w.tgt; w.spin = null; tick(w, true); landed = true; } live = true;
    }
    else if (still) { w.pos = w.tgt; w.vel = 0; }
    else { const a = 150 * (w.tgt - w.pos) - 20 * w.vel; w.vel += a * dt; w.pos += w.vel * dt; if (Math.abs(w.tgt - w.pos) < .0006 && Math.abs(w.vel) < .004) { w.pos = w.tgt; w.vel = 0; } else live = true; }
    const r = Math.round(w.pos); if (r !== w.last) { w.last = r; tick(w); if (spinning) liveCodes(); }
  }
  const ds = G.sepT - G.sep; if (Math.abs(ds) > .05) { G.sep += ds * Math.min(1, dt * 14); live = true; } else G.sep = G.sepT;
  draw();
  if (spinning && !Wt.spin && !Wb.spin) { spinning = false; G.sepT = 0; renderAll(); live = true; } else if (landed) liveCodes();
  if (live) requestAnimationFrame(frame); else { running = false; rail.classList.remove("moving"); }
}
function kick() { if (!running) { running = true; rail.classList.add("moving"); lastTs = performance.now(); requestAnimationFrame(frame); } }
function changed() { renderAll(); kick(); }
function turn(w, d) { if (w.n > 1 && !spinning) { w.tgt += d; changed(); } }
function gotoTB(t, b) { if (spinning) return; if (t >= 0 && Wt.n) Wt.tgt += near(t - curIdx(Wt), Wt.n); if (b >= 0 && Wb.n) Wb.tgt += near(b - curIdx(Wb), Wb.n); changed(); }
function gotoIds(t, b) { gotoTB(TOPS.findIndex(x => x.id === t), BOTS.findIndex(x => x.id === b)); }

/* Spin: each free wheel runs on and stops on a clean piece picked at random. Nothing is matched. */
function spin() {
  unlock(); if (spinning) return;
  if (!Wt.n || !Wb.n) { toast("Ajoute un haut pis un bas avant"); return; }
  if (Wt.hold && Wb.hold) { toast("Les deux roues sont bloquées. Libère-en une pour tourner."); return; }
  const now = performance.now(); let moved = false; const notes = [];
  /* each free wheel may land on any clean piece; a pair she crossed out with ✕ is never proposed */
  const pools = [Wt, Wb].map(w => {
    const cur = curIdx(w), name = w === Wt ? "haut" : "bas";
    if (w.hold) return [cur];
    if (w.n < 2) notes.push("Juste un " + name + " dans le garde-robe");
    let p = []; for (let i = 0; i < w.n; i++) if (!isDirty(w.items[i])) p.push(i);
    if (!p.length) { notes.push("Tous les " + (w === Wt ? "hauts" : "bas") + " sont au lavage"); for (let i = 0; i < w.n; i++) p.push(i); }
    return p;
  });
  const cT = curIdx(Wt), cB = curIdx(Wb), all = [];
  for (const t of pools[0]) for (const b of pools[1]) if (!S.ban.includes(pk(TOPS[t].id, BOTS[b].id))) all.push([t, b]);
  if (!all.length) { toast("Tous les combos possibles sont bannis. Ramène-en un dans Favoris, ou lave du linge."); return; }
  let pick = all.filter(([t, b]) => (Wt.hold || t !== cT || Wt.n < 2) && (Wb.hold || b !== cB || Wb.n < 2));
  if (!pick.length) pick = all.filter(([t, b]) => t !== cT || b !== cB);
  if (!pick.length) pick = all;
  const [tT, tB] = pick[Math.floor(Math.random() * pick.length)];
  [[Wt, tT], [Wb, tB]].forEach(([w, target]) => {
    if (w.hold) return;
    let k = mod(target - curIdx(w), w.n); const least = w === Wt ? 13 : 17; while (k < least) k += w.n;
    w.tgt += k; moved = true;
    if (still) { w.pos = w.tgt; w.last = Math.round(w.pos); } else w.spin = { from: w.pos, to: w.tgt, t0: now, dur: (w === Wt ? 1500 : 2150) + Math.min(700, k * 9) };
  });
  if (notes.length) toast(notes.join(" · "));
  if (!moved) return;
  if (still) { renderAll(); draw(); return; }
  spinning = true; G.sepT = Math.max(5, G.p * .022); renderAll(); kick();
}

/* drag a wheel on its own; press a neighbour to bring it to the centre */
let dg = null;
stage.addEventListener("pointerdown", e => {
  if (e.button || spinning || e.target.closest(".arw")) return; const r = stage.getBoundingClientRect();
  dg = { x0: e.clientX, w: e.clientY - r.top < G.cy ? Wt : Wb, moved: false, p0: 0, lx: e.clientX, lt: performance.now(), v: 0, tgt: e.target };
  try { stage.setPointerCapture(e.pointerId); } catch (_) { }
});
stage.addEventListener("pointermove", e => {
  if (!dg || dg.w.n < 2) return; let dx = e.clientX - dg.x0;
  if (!dg.moved) { if (Math.abs(dx) < 6) return; dg.moved = true; dg.p0 = dg.w.pos; dg.x0 = e.clientX; dx = 0; dg.w.drag = true; dg.w.vel = 0; G.sepT = Math.max(6, G.p * .028); stage.classList.add("drag"); unlock(); }
  const now = performance.now(), k = 1 / (G.p * .9);
  if (now > dg.lt) dg.v = .7 * dg.v + .3 * (-(e.clientX - dg.lx) * k / ((now - dg.lt) / 1000));
  dg.lx = e.clientX; dg.lt = now; dg.w.pos = dg.p0 - dx * k; kick();
});
function endDrag(e) {
  if (!dg) return; const d = dg; dg = null; stage.classList.remove("drag");
  if (d.moved) { const w = d.w; w.drag = false; G.sepT = 0; const fl = performance.now() - d.lt < 90 ? Math.max(-2.5, Math.min(2.5, d.v * .16)) : 0; w.tgt = Math.round(w.pos + fl); w.vel = 0; changed(); }
  else if (e.type === "pointerup") {
    unlock(); const g = d.tgt.closest && d.tgt.closest(".g"); if (!g) return;
    const i = +g.dataset.i, w = g.dataset.k === "top" ? Wt : Wb; if (i < 0) { openDlg(w.kind); return; }
    const dl = near(i - curIdx(w), w.n); if (dl) turn(w, dl);
  }
}
stage.addEventListener("pointerup", endDrag); stage.addEventListener("pointercancel", endDrag);
let acc = 0, lastStep = 0, lastWheel = 0;
stage.addEventListener("wheel", e => {
  e.preventDefault(); const now = performance.now(); if (now - lastWheel > 220) acc = 0; lastWheel = now;
  acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(acc) > 46 && now - lastStep > 115) { unlock(); turn(e.clientY - stage.getBoundingClientRect().top < G.cy ? Wt : Wb, acc > 0 ? 1 : -1); acc = 0; lastStep = now; }
}, { passive: false });
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key;
  if (k === "Escape") { if (!$("dlg").hidden) closeDlg(); else sheet(""); return; }
  if (!$("dlg").hidden) return;
  const tag = e.target && e.target.tagName;
  if (k === "ArrowRight" || k === "ArrowLeft") { unlock(); turn(e.shiftKey ? Wb : Wt, k === "ArrowRight" ? 1 : -1); e.preventDefault(); }
  else if ((k === " " || k === "Spacebar") && tag !== "BUTTON" && tag !== "INPUT") { e.preventDefault(); spin(); }
});

/* ───────────── reading a fit: a description of the two colours, never a verdict ───────────── */
function read(T, B) {
  const r = [], d = T.L - B.L;
  if (T.L < 22 && B.L < 22 && T.C < 9 && B.C < 9) r.push("Tout foncé");
  else if (d > 26) r.push("Pâle sur foncé"); else if (d < -26) r.push("Foncé sur pâle");
  else if (Math.abs(d) < 9) r.push("Ton sur ton"); else r.push("Contraste doux");
  if (T.earth && B.earth) r.push("tons de terre"); else if (T.C > 40) r.push("la couleur en vedette"); else if (B.C > 40) r.push("le bas en vedette");
  if (T.pat && B.pat) r.push(T.pat + " sur " + B.pat); else if (T.pat || B.pat) r.push(T.pat || B.pat);
  return r.join(" · ");
}
const counts = () => { const per = {}, pair = {}; for (const k in S.log) { const [t, b] = S.log[k]; per[t] = (per[t] || 0) + 1; per[b] = (per[b] || 0) + 1; pair[t + "|" + b] = (pair[t + "|" + b] || 0) + 1; } return { per, pair }; };
const codeOf = id => { const x = BY.get(id); return x ? (x.n || x.c) : "retiré"; };
const full = it => it.n ? it.n + (it.m ? " · " + it.m : "") : (it.k === "top" ? "Haut" : "Bas");

/* ───────────── panels ───────────── */
const mapEl = $("map"); let cells = [], rowLabels = [], headEls = [];
function buildMap() {
  mapEl.textContent = ""; cells = []; rowLabels = []; headEls = [];
  const NT = TOPS.length, NB = BOTS.length;
  mapEl.classList.toggle("dense", NB > 7); mapEl.classList.toggle("tall", NT > 16);
  if (!NT || !NB) { mapEl.style.gridTemplateColumns = "1fr"; mapEl.append(el("p", "legend", "Ajoute au moins un haut pis un bas, pis la carte se remplit.")); return; }
  mapEl.style.gridTemplateColumns = "44px repeat(" + NB + ",minmax(" + (NB > 7 ? 14 : 20) + "px,1fr))";
  mapEl.append(el("span"));
  BOTS.forEach(b => { const h = el("span", "h"); h.append(el("b", null, b.c), el("i")); h.style.setProperty("--b", b.tone); h.title = b.c + " · " + full(b); mapEl.append(h); headEls.push(h); });
  TOPS.forEach((t, ti) => {
    const r = el("span", "r", t.c); r.title = t.c + " · " + full(t); mapEl.append(r); rowLabels.push(r); cells.push([]);
    BOTS.forEach((b, bi) => { const c = el("button", "c"); c.type = "button"; c.dataset.t = ti; c.dataset.b = bi; c.style.setProperty("--a", t.tone); c.style.setProperty("--b", b.tone); c.title = t.c + " × " + b.c; c.setAttribute("aria-label", c.title); mapEl.append(c); cells[ti].push(c); });
  });
}
mapEl.addEventListener("click", e => { const c = e.target.closest(".c"); if (c) { unlock(); gotoTB(+c.dataset.t, +c.dataset.b); } });

const partsEl = $("parts"); let partRows = {};
function buildParts() {
  partsEl.textContent = ""; partRows = {};
  const sec = (title, items, kind) => {
    partsEl.append(el("h3", null, title));
    items.forEach((it, i) => {
      const li = el("li"), b = el("button", "pr"); b.type = "button"; b.dataset.k = kind; b.dataset.i = i;
      const im = new Image(); im.alt = ""; im.loading = "lazy"; im.src = it.src;
      const pw = el("span", "pw"); b.append(im, el("span", "pc", it.c), el("span", "pn", full(it)), pw);
      const w = el("button", "tg dty", "Lavage"); w.type = "button"; w.dataset.id = it.id;
      const x = el("button", "rm", "×"); x.type = "button"; x.dataset.id = it.id; x.setAttribute("aria-label", "Retirer " + (it.n || it.c) + " du garde-robe"); x.title = "Retirer du garde-robe";
      li.append(b, w, x); partsEl.append(li); partRows[it.id] = { li, pw, w };
    });
  };
  sec("Roue du haut · " + TOPS.length + (TOPS.length === 1 ? " haut" : " hauts"), TOPS, "top"); sec("Roue du bas · " + BOTS.length + (BOTS.length === 1 ? " bas" : " bas"), BOTS, "bot");
  setText($("tParts"), "Garde-robe · " + (TOPS.length + BOTS.length));
  storeNote();
}
let askT = 0;
partsEl.addEventListener("click", e => {
  const x = e.target.closest(".rm");
  if (x) {
    if (!x.classList.contains("ask")) { partsEl.querySelectorAll(".rm.ask").forEach(o => { o.classList.remove("ask"); o.textContent = "×"; }); x.classList.add("ask"); x.textContent = "Retirer?"; clearTimeout(askT); askT = setTimeout(() => { x.classList.remove("ask"); x.textContent = "×"; }, 3500); return; }
    clearTimeout(askT); removePiece(x.dataset.id); return;
  }
  const w = e.target.closest(".tg"); if (w) { toggleDirty(w.dataset.id); return; }
  const b = e.target.closest(".pr"); if (b) { unlock(); const wh = b.dataset.k === "top" ? Wt : Wb, dl = near(+b.dataset.i - curIdx(wh), wh.n); if (dl) turn(wh, dl); }
});
const weekEl = $("week");
/* historique : un mois à la fois, touche une journée pour voir ce qui a été porté */
const MOL = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
let histM = new Date(new Date().getFullYear(), new Date().getMonth(), 1), histSel = ymd(new Date());
const histEl = $("hist");
function renderHist() {
  const now = new Date(), tk = ymd(now), y = histM.getFullYear(), m = histM.getMonth(), first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
  histEl.textContent = "";
  const hm = el("div", "hm"), pv = el("button", null, "‹"), nx = el("button", null, "›"); pv.type = nx.type = "button"; pv.dataset.mv = "-1"; nx.dataset.mv = "1";
  pv.setAttribute("aria-label", "Mois précédent"); nx.setAttribute("aria-label", "Mois suivant"); nx.disabled = y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth());
  hm.append(pv, el("b", null, MOL[m] + " " + y), nx); histEl.append(hm);
  const g = el("div", "hg"); for (const d of ["D", "L", "M", "M", "J", "V", "S"]) g.append(el("span", "wdh", d));
  for (let i = 0; i < first.getDay(); i++) g.append(el("span"));
  for (let d = 1; d <= days; d++) {
    const k = y + "-" + pad(m + 1) + "-" + pad(d), v = S.log[k], b = el("button", (k === tk ? "td " : "") + (k === histSel ? "sel" : "")); b.type = "button"; b.dataset.k = k;
    b.append(el("span", null, String(d)));
    if (v) { const a = BY.get(v[0]), c = BY.get(v[1]), ch = el("i"); ch.style.setProperty("--a", a ? a.tone : "#999"); ch.style.setProperty("--b", c ? c.tone : "#999"); b.append(ch); b.setAttribute("aria-label", d + " " + MOL[m] + " : " + codeOf(v[0]) + " + " + codeOf(v[1])); }
    if (k > tk) b.disabled = true;
    g.append(b);
  }
  histEl.append(g);
  const hd = el("div", "hd"), v = S.log[histSel], [yy, mm, dd] = histSel.split("-").map(Number), dt = new Date(yy, mm - 1, dd);
  hd.append(el("b", null, fmt(dt) + " : "));
  if (v) { hd.append(codeOf(v[0]) + " + " + codeOf(v[1])); if (BY.has(v[0]) && BY.has(v[1])) { const go = el("button", null, "Mettre sur les roues"); go.type = "button"; go.dataset.t = v[0]; go.dataset.b = v[1]; hd.append(go); } }
  else hd.append("rien de noté");
  histEl.append(hd);
}
histEl.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  if (b.dataset.mv) { histM = new Date(histM.getFullYear(), histM.getMonth() + +b.dataset.mv, 1); renderHist(); return; }
  if (b.dataset.t) { unlock(); sheet(""); Wt.hold = Wb.hold = false; gotoIds(b.dataset.t, b.dataset.b); toast("C'est sur les roues"); return; }
  if (b.dataset.k) { histSel = b.dataset.k; renderHist(); }
});
weekEl.addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.t) { unlock(); gotoIds(b.dataset.t, b.dataset.b); } });

function codesInto(node, a, b) { node.textContent = ""; node.append(a, el("i", null, "×"), b); }
function liveCodes() { const a = Wt.n ? Wt.items[mod(Math.round(Wt.pos), Wt.n)] : null, b = Wb.n ? Wb.items[mod(Math.round(Wb.pos), Wb.n)] : null; codesInto($("pCodes"), a ? a.c : "—", b ? b.c : "—"); }
function renderAll() {
  const now = new Date(), key = ymd(now), T = curItem(Wt), B = curItem(Wb), { per, pair } = counts(), today = S.log[key], NT = TOPS.length, NB = BOTS.length;
  const wornNow = !!(today && T && B && today[0] === T.id && today[1] === B.id);
  // plate
  if (spinning) liveCodes(); else codesInto($("pCodes"), T ? T.c : "—", B ? B.c : "—");
  setText($("pRead"), spinning ? "Ça tourne…" : T && B ? (isBan(T, B) ? "Combo banni · " : isFav(T, B) ? "♥ Favori · " : "") + read(T, B) : "Ajoute un haut pis un bas pour commencer");
  const bf = $("bFav"), bx = $("bBan"), on = !!(T && B) && !spinning, fv = isFav(T, B), bn = isBan(T, B);
  bf.disabled = bx.disabled = !on; bf.setAttribute("aria-pressed", fv); bx.setAttribute("aria-pressed", bn);
  setText(bf, fv ? "♥" : "♡"); bf.setAttribute("aria-label", fv ? "Enlever des favoris" : "Ajouter aux favoris"); bx.setAttribute("aria-label", bn ? "Ramener ce combo" : "Ne plus jamais proposer ce combo");
  const nm = (node, it, empty) => { node.textContent = ""; if (!it) { node.textContent = empty; return; } node.append(el("b", null, it.c), full(it)); };
  nm($("pTop"), spinning && !Wt.hold ? null : T, spinning ? "…" : "Pas encore de hauts"); nm($("pBot"), spinning && !Wb.hold ? null : B, spinning ? "…" : "Pas encore de bas");
  const tg = (b, on, a, z, off) => { b.setAttribute("aria-pressed", on); setText(b, on ? z : a); b.disabled = off; };
  tg($("hTop"), Wt.hold, "Bloquer ce haut", "Haut bloqué ✓", Wt.n < 2 || spinning); tg($("hBot"), Wb.hold, "Bloquer ce bas", "Bas bloqué ✓", Wb.n < 2 || spinning);
  tg($("wTop"), isDirty(T), "Au lavage", "Au lavage ✓", !T || spinning); tg($("wBot"), isDirty(B), "Au lavage", "Au lavage ✓", !B || spinning);
  const bw = $("bWear"); bw.disabled = !T || !B || spinning; bw.setAttribute("aria-pressed", wornNow); setText(bw, wornNow ? "Porté ✓" : "Je porte ça");
  $("bSpin").disabled = spinning;
  for (const [id, w] of [["aTL", Wt], ["aTR", Wt], ["aBL", Wb], ["aBR", Wb]]) $(id).hidden = w.n < 2 || spinning;
  // log
  const cleanT = TOPS.filter(x => !isDirty(x)).length, cleanB = BOTS.filter(x => !isDirty(x)).length, nd = NT + NB - cleanT - cleanB;
  let wornFits = 0; for (const t of TOPS) for (const b of BOTS) if (pair[t.id + "|" + b.id]) wornFits++;
  setText($("cDate"), fmt(now) + " " + now.getFullYear()); setText($("cNum"), String(cleanT * cleanB)); setText($("cOf"), "/" + NT * NB); setText($("mNum"), String(cleanT * cleanB));
  const rel = $("cRel"); rel.textContent = ""; if (nd) rel.append(el("b", null, nd + (nd === 1 ? " morceau au lavage" : " morceaux au lavage")), " · "); rel.append(wornFits + (wornFits === 1 ? " agencement porté jusqu'ici" : " agencements portés jusqu'ici"));
  const ct = $("cToday"); ct.textContent = "";
  if (today) {
    const a = BY.get(today[0]), b = BY.get(today[1]), ch = el("i", "chip"); ch.style.setProperty("--a", a ? a.tone : "#999"); ch.style.setProperty("--b", b ? b.tone : "#999");
    const go = el("button", null, codeOf(today[0]) + " + " + codeOf(today[1])); go.type = "button"; go.style.fontWeight = 600; go.onclick = () => { unlock(); gotoIds(today[0], today[1]); };
    const un = el("button", "lnk", "Enlever"); un.type = "button"; un.onclick = () => { delete S.log[key]; save(); renderAll(); toast("Enlevé d'aujourd'hui"); };
    ct.append(ch, go, un);
  } else ct.append(el("span", "none", "Rien de noté encore. Fais tourner, pis touche « Je porte ça »."));
  weekEl.textContent = "";
  for (let j = 0; j < 7; j++) {
    const d = addDays(now, -j), v = S.log[ymd(d)], li = el("li"), bt = el("button"); bt.type = "button";
    bt.append(el("span", "wd", j === 0 ? "Aujourd'hui" : WD[d.getDay()] + " " + d.getDate()));
    if (v) {
      const a = BY.get(v[0]), b = BY.get(v[1]), ch = el("i", "chip"); ch.style.setProperty("--a", a ? a.tone : "#999"); ch.style.setProperty("--b", b ? b.tone : "#999");
      bt.append(ch, el("span", "cd", codeOf(v[0]) + " + " + codeOf(v[1]))); bt.dataset.t = v[0]; bt.dataset.b = v[1];
      li.className = (j === 0 ? "now " : "") + (T && B && v[0] === T.id && v[1] === B.id ? "on" : "");
    } else { bt.append(el("span", "cd", "—")); bt.disabled = true; li.className = (j === 0 ? "now " : "") + "none"; }
    li.append(bt); weekEl.append(li);
  }
  // map
  const ti = curIdx(Wt), bi = curIdx(Wb);
  for (let t = 0; t < cells.length; t++) for (let b = 0; b < cells[t].length; b++) {
    const c = cells[t][b], tt = TOPS[t], bb = BOTS[b], cnt = pair[tt.id + "|" + bb.id] || 0, cls = "c" + (t === ti && b === bi && !spinning ? " cur" : "") + (today && today[0] === tt.id && today[1] === bb.id ? " today" : "") + (cnt ? " worn" : "") + (isDirty(tt) || isDirty(bb) ? " dirty" : "") + (S.ban.includes(pk(tt.id, bb.id)) ? " ban" : "") + (S.fav.includes(pk(tt.id, bb.id)) ? " fav" : "");
    if (c.className !== cls) c.className = cls;
    const tip = tt.c + " × " + bb.c + (cnt ? " · porté " + cnt + " fois" : "") + (isDirty(tt) || isDirty(bb) ? " · au lavage" : ""); if (c.title !== tip) { c.title = tip; c.setAttribute("aria-label", tip); }
  }
  rowLabels.forEach((r, i) => r.classList.toggle("on", i === ti && !spinning)); headEls.forEach((h, i) => h.classList.toggle("on", i === bi && !spinning));
  const ms = $("mStat"); ms.textContent = ""; ms.append(el("b", null, String(wornFits)), " agencements portés sur " + NT * NB);
  // closet list, wheel tags, header
  for (const it of [...TOPS, ...BOTS]) { const r = partRows[it.id]; if (!r) continue; const w = isDirty(it); r.li.className = (w ? "dirty " : "") + (it === T || it === B ? "on" : ""); setText(r.pw, (per[it.id] || 0) ? "porté " + per[it.id] + " fois" : ""); r.w.setAttribute("aria-pressed", w); }
  for (const w of [Wt, Wb]) w.els.forEach((e, i) => { e.classList.toggle("dirty", isDirty(w.items[i])); e.classList.toggle("held", w.hold && i === curIdx(w) && !spinning); });
  renderFavs(); renderHist();
  const lb = $("laundry"), dn = S.dirty.filter(c => BY.has(c)).length; setText(lb, "Lavage fait (" + dn + ")"); lb.disabled = !dn;
  const f = $("formula"); f.textContent = ""; f.append(NT + (NT === 1 ? " haut × " : " hauts × ") + NB + " bas = " + NT * NB + (NT * NB === 1 ? " agencement · " : " agencements · "), el("em", null, "fais tourner"));
}

/* ───────────── actions ───────────── */
let toastT = 0;
function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2800); }
function toggleDirty(id) { if (!id) return; const i = S.dirty.indexOf(id); if (i < 0) S.dirty.push(id); else S.dirty.splice(i, 1); save(); renderAll(); }
function removePiece(id) {
  const it = BY.get(id); if (!it) return;
  if (it.demo) S.hidden.push(id);
  else {
    S.own = S.own.filter(x => x.id !== id); idb.del(id).catch(() => { }); const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id); blobs.delete(id);
    synced.delete(id);
  }
  S.dirty = S.dirty.filter(c => c !== id); S.ban = S.ban.filter(k => !k.split("|").includes(id)); S.fav = S.fav.filter(k => !k.split("|").includes(id)); save(); rebuild(); toast((it.n || it.c) + " retiré du garde-robe");
}
$("hTop").onclick = () => { Wt.hold = !Wt.hold; renderAll(); }; $("hBot").onclick = () => { Wb.hold = !Wb.hold; renderAll(); };
$("wTop").onclick = () => { const T = curItem(Wt); if (T) toggleDirty(T.id); }; $("wBot").onclick = () => { const B = curItem(Wb); if (B) toggleDirty(B.id); };
$("laundry").onclick = () => { const k = S.dirty.filter(c => BY.has(c)).length; S.dirty = []; save(); renderAll(); toast(k + (k === 1 ? " morceau propre, de retour dans les roues" : " morceaux propres, de retour dans les roues")); };
$("bSpin").onclick = spin;
for (const [id, w, d] of [["aTL", Wt, -1], ["aTR", Wt, 1], ["aBL", Wb, -1], ["aBR", Wb, 1]]) $(id).onclick = () => { unlock(); turn(w, d); };
function togglePair(list, T, B) { const k = pk(T.id, B.id), i = list.indexOf(k); if (i < 0) list.push(k); else list.splice(i, 1); return i < 0; }
$("bFav").onclick = () => { unlock(); const T = curItem(Wt), B = curItem(Wb); if (!T || !B || spinning) return; const added = togglePair(S.fav, T, B); if (added) S.ban = S.ban.filter(k => k !== pk(T.id, B.id)); save(); renderAll(); toast(added ? "Ajouté à tes favoris ♥" : "Enlevé des favoris"); };
$("bBan").onclick = () => { unlock(); const T = curItem(Wt), B = curItem(Wb); if (!T || !B || spinning) return; const added = togglePair(S.ban, T, B); if (added) S.fav = S.fav.filter(k => k !== pk(T.id, B.id)); save(); renderAll(); toast(added ? "Ce combo-là ne reviendra plus. Tu peux le ramener dans Favoris." : "Combo ramené dans les roues"); };
const favEl = $("favs"), banEl = $("bans");
function pairRow(k, kind) {
  const [t, b] = k.split("|"), T = BY.get(t), B = BY.get(b); if (!T || !B) return null;
  const li = el("li"), go = el("button", "pr"); go.type = "button"; go.dataset.t = t; go.dataset.b = b;
  const th = el("span", "duo"); for (const it of [T, B]) { const src = urls.get(it.id); if (src) { const im = new Image(); im.alt = ""; im.src = src; th.append(im); } }
  go.append(th, el("span", "pn", (T.n || T.c) + " + " + (B.n || B.c)));
  const x = el("button", kind === "fav" ? "rm" : "tg", kind === "fav" ? "×" : "Ramener"); x.type = "button"; x.dataset.k = k; x.dataset.kind = kind;
  x.setAttribute("aria-label", kind === "fav" ? "Enlever des favoris" : "Ramener ce combo dans les roues");
  li.append(go, x); return li;
}
let favSig = "";
function renderFavs() {
  const sig = S.fav.join() + "#" + S.ban.join() + "#" + [...BY.keys()].join() + "#" + urls.size; if (sig === favSig) return; favSig = sig;
  favEl.textContent = ""; banEl.textContent = "";
  const fv = S.fav.map(k => pairRow(k, "fav")).filter(Boolean), bn = S.ban.map(k => pairRow(k, "ban")).filter(Boolean);
  if (fv.length) favEl.append(...fv); else favEl.append(el("li", "empty", "Pas encore de favoris. Quand un combo te plaît, touche ♡ sous les roues."));
  if (bn.length) banEl.append(...bn); else banEl.append(el("li", "empty", "Aucun combo banni. Touche ✕ sous les roues pour qu'un combo ne revienne plus."));
  setText($("tFav"), "Favoris · " + fv.length); setText($("hBan"), "Combos bannis · " + bn.length);
}
for (const box of [favEl, banEl]) box.addEventListener("click", e => {
  const x = e.target.closest("[data-kind]");
  if (x) { const list = x.dataset.kind === "fav" ? S.fav : S.ban, i = list.indexOf(x.dataset.k); if (i >= 0) list.splice(i, 1); save(); renderAll(); toast(x.dataset.kind === "fav" ? "Enlevé des favoris" : "Combo ramené dans les roues"); return; }
  const g = e.target.closest(".pr"); if (g) { unlock(); sheet(""); Wt.hold = Wb.hold = false; gotoIds(g.dataset.t, g.dataset.b); toast("C'est sur les roues"); }
});
$("bWear").onclick = () => {
  unlock(); const T = curItem(Wt), B = curItem(Wb); if (!T || !B || spinning) return; const key = ymd(new Date()), v = S.log[key];
  if (v && v[0] === T.id && v[1] === B.id) { delete S.log[key]; save(); renderAll(); toast("Enlevé d'aujourd'hui"); return; }
  S.log[key] = [T.id, B.id]; save(); renderAll(); toast("Noté pour " + fmt(new Date()) + " : " + (T.n || T.c) + " + " + (B.n || B.c));
};
const sndShow = () => { for (const b of [$("snd"), $("snd2")]) { b.setAttribute("aria-pressed", S.sound); b.textContent = S.sound ? "Son : oui" : "Son : non"; } };
$("snd").onclick = $("snd2").onclick = () => { S.sound = !S.sound; localSave(); sndShow(); if (S.sound) { unlock(); tick(Wt); } };
sndShow();
function tab(which) { for (const [t, p, n] of [["tMap", "pMap", "map"], ["tParts", "pParts", "parts"], ["tFav", "pFav", "fav"]]) { $(t).setAttribute("aria-selected", which === n); $(p).hidden = which !== n; } }
$("tMap").onclick = () => tab("map"); $("tParts").onclick = () => tab("parts"); $("tFav").onclick = () => tab("fav");
function sheet(name) {
  if (name) document.body.dataset.sheet = name; else delete document.body.dataset.sheet;
  document.querySelectorAll("#nav button").forEach(b => b.setAttribute("aria-pressed", b.dataset.sheet === name));
  if (name === "map" || name === "parts" || name === "fav") tab(name);
}
$("nav").addEventListener("click", e => { const b = e.target.closest("button"); if (b) sheet(document.body.dataset.sheet === b.dataset.sheet ? "" : b.dataset.sheet); });
$("scrim").onclick = () => sheet("");
if (matchMedia("(pointer:coarse)").matches) $("hint").textContent = "Glisse une roue avec ton doigt, ou touche les flèches";

/* ───────────── adding a piece from a photo ───────────── */
const D = { queue: [], src: null, res: null, raf: 0, added: 0, busy: false };
const kindOf = () => document.querySelector('#dlgF input[name=kind]:checked').value, keepOf = () => document.querySelector('#dlgF input[name=cut]:checked').value === "keep";
function nextCode(kind) { const used = new Set([...BY.values()].map(x => x.c)), pre = kind === "top" ? "H-" : "B-"; let n = (kind === "top" ? TOPS : BOTS).length + 1; while (used.has(pre + pad(n))) n++; return pre + pad(n); }
function dMsg(t, warn) { const m = $("dMsg"); m.textContent = t || ""; m.classList.toggle("warn", !!warn); }
function clearPhoto(msg) {
  D.src = D.res = null; $("drop").classList.add("empty"); $("prev").hidden = true; $("dropT").textContent = "Touche ici pour prendre ou choisir une photo";
  $("dAdd").disabled = true; $("dSkip").hidden = true; $("nm").value = ""; $("cd").value = ""; $("tol").value = 50; $("tolRow").hidden = false;
  document.querySelector('#dlgF input[name=cut][value=cut]').checked = true; dMsg(msg || "");
}
function openDlg(kind) { sheet(""); D.queue = []; D.added = 0; clearPhoto(); if (kind) document.querySelector('#dlgF input[name=kind][value=' + kind + ']').checked = true; $("dlg").hidden = false; }
function closeDlg() { $("dlg").hidden = true; D.queue = []; D.src = D.res = null; }
function compute(first) {
  if (!D.src) return; const keep = keepOf(); D.res = cutout(D.src, { tol: +$("tol").value, keep });
  const c = D.res.canvas, pv = $("prev"); pv.width = c.width; pv.height = c.height; pv.getContext("2d").drawImage(c, 0, 0); pv.hidden = false;
  if (first) { const k = c.height / c.width > 1.22 ? "bot" : "top"; document.querySelector('#dlgF input[name=kind][value=' + k + ']').checked = true; $("cd").value = nextCode(k); }
  $("tolRow").hidden = keep || D.res.mode === "alpha";
  dMsg(D.res.note || (D.res.mode === "alpha" ? "Déjà découpée, elle rentre telle quelle." : D.queue.length ? D.queue.length + (D.queue.length === 1 ? " autre photo attend après celle-ci." : " autres photos attendent après celle-ci.") : ""), !!D.res.note);
  $("drop").classList.remove("empty"); $("dropT").textContent = "Touche pour changer la photo"; $("dAdd").disabled = false; $("dSkip").hidden = !D.queue.length;
}
async function nextPhoto() {
  const f = D.queue.shift();
  if (!f) { clearPhoto(D.added ? D.added + (D.added === 1 ? " morceau ajouté." : " morceaux ajoutés.") + " Ajoutes-en d'autres, ou ferme." : ""); return; }
  clearPhoto("Je lis la photo…");
  try { D.src = await loadImage(f); } catch (e) { clearPhoto(); dMsg("Ce fichier-là ne se lit pas comme une photo. Essaie une photo JPG ou PNG.", true); if (D.queue.length) setTimeout(nextPhoto, 900); return; }
  compute(true);
}
function takeFiles(list) { const fs = [...list].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name)); if (!fs.length) { dMsg("Ce ne sont pas des photos.", true); return; } D.queue.push(...fs); nextPhoto(); }
$("file").addEventListener("change", e => { takeFiles(e.target.files); e.target.value = ""; });
const drop = $("drop");
drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); }); drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer && e.dataTransfer.files) takeFiles(e.dataTransfer.files); });
$("tol").addEventListener("input", () => { cancelAnimationFrame(D.raf); D.raf = requestAnimationFrame(() => compute(false)); });
$("dlgF").addEventListener("change", e => { if (e.target.name === "cut") compute(false); if (e.target.name === "kind" && /^(H|B)-\d+$/.test($("cd").value)) $("cd").value = nextCode(kindOf()); });
$("dlgF").addEventListener("submit", async e => {
  e.preventDefault(); if (!D.res || D.busy) return; D.busy = true; $("dAdd").disabled = true;
  try {
    const kind = kindOf(), m = measure(D.res.canvas, kind, D.res.mode), id = "u-" + (Math.random().toString(36) + "00000000").slice(2, 10);
    const code = $("cd").value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 8) || nextCode(kind), name = $("nm").value.trim().slice(0, 60);
    const blob = await toBlob(D.res.canvas);
    blobs.set(id, blob); urls.set(id, URL.createObjectURL(blob)); S.own.push({ id, k: kind, c: code, n: name, ...m });
    try { await idb.put(id, { blob, synced: false }); } catch (err) { keeps = false; }
    save(); rebuild(id); D.added++; toast((name || code) + " ajouté à la roue du " + (kind === "top" ? "haut" : "bas"));
    await nextPhoto();
  } catch (err) { dMsg("Ce morceau-là n'a pas pu être gardé. Essaie une plus petite photo.", true); $("dAdd").disabled = false; }
  D.busy = false;
});
$("dSkip").onclick = nextPhoto; $("dClose").onclick = closeDlg;
$("dlg").addEventListener("pointerdown", e => { if (e.target === $("dlg")) closeDlg(); });
/* ───────────── copie de sauvegarde : tout dans un seul fichier, photos comprises ───────────── */
async function exportBackup() {
  const btn = $("bkOut"); btn.disabled = true;
  try {
    const photos = {};
    for (const x of S.own) { let b = blobs.get(x.id); if (!b) { try { const r = await idb.get(x.id); b = r && r.blob; } catch (e) { } } if (b) photos[x.id] = await blobToDataURL(b); }
    const blob = new Blob([JSON.stringify(makeBackup(S, photos))], { type: "application/json" }), name = "kosse-jmets-sauvegarde-" + ymd(new Date()) + ".json";
    const n = Object.keys(photos).length, mb = Math.max(.1, blob.size / 1048576).toFixed(1).replace(".", ",");
    let file = null; try { file = new File([blob], name, { type: "application/json" }); } catch (e) { }
    if (file && navigator.canShare && matchMedia("(pointer:coarse)").matches && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Kossé j'mets : copie de sauvegarde" }); toast("Copie faite : " + n + " morceaux (" + mb + " Mo)"); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Copie prête : " + n + " morceaux (" + mb + " Mo). Garde le fichier en lieu sûr.");
  } catch (e) { toast("La copie n'a pas pu être faite. Réessaie."); }
  finally { btn.disabled = false; }
}
async function importBackup(file) {
  try {
    if (!file || file.size > 150 * 1048576) throw new Error("taille");
    const { state, photos } = readBackup(JSON.parse(await file.text())), own = cleanOwn(state.own).filter(x => photos[x.id]);
    if (!confirm("Remplacer tout ce qui est dans l'appli par cette copie (" + own.length + " morceaux) ?")) return;
    for (const x of S.own) { idb.del(x.id).catch(() => { }); const u = urls.get(x.id); if (u) URL.revokeObjectURL(u); }
    urls.clear(); blobs.clear(); synced.clear();
    S.log = cleanLog(state.log); S.dirty = cleanIds(state.dirty); S.hidden = []; S.own = own; S.sound = state.sound !== false; S.ban = cleanPairs(state.ban); S.fav = cleanPairs(state.fav);
    for (const x of S.own) { const b = dataURLToBlob(photos[x.id]); blobs.set(x.id, b); urls.set(x.id, URL.createObjectURL(b)); try { await idb.put(x.id, { blob: b, synced: false }); } catch (e) { keeps = false; } }
    save(); favSig = ""; rebuild(); sndShow(); toast("Copie récupérée : " + S.own.length + " morceaux, journal pis favoris compris");
  } catch (e) { toast("Ce fichier-là n'est pas une copie de Kossé j'mets."); }
}
$("bkOut").onclick = exportBackup;
$("bkIn").onclick = () => $("bkFile").click();
$("bkFile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) importBackup(f); });
$("add").onclick = () => openDlg(); $("addRow").onclick = () => openDlg();

/* ───────────── start ───────────── */
rebuild();
if (!still) { Wt.pos -= 2.4; Wb.pos -= 2.4; }
kick();
new ResizeObserver(() => layout()).observe(stage);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
let dayKey = ymd(new Date());
setInterval(() => { const k = ymd(new Date()); if (k !== dayKey) { dayKey = k; renderAll(); } }, 60000);
loadOwn().then(() => { if (S.own.some(x => urls.has(x.id))) rebuild(); storeNote(); });
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => { });