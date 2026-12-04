{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-GB', { maximumFractionDigits: d });
const fx = (v, d = 2) => Number(v).toFixed(d);
const fmtT = min => { const sec = Math.round(min * 60); if (sec < 60) return sec + ' s'; const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), r = sec % 60; return h ? `${h} h ${m} min` : `${m} min${r ? ' ' + r + ' s' : ''}`; };
const clock = min => { const sec = Math.round(min * 60); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

/* ================= reference data ================= */
const MATERIALS = [
  { id: 'wood', name: 'Wood', sub: 'Solid timber, plywood, MDF', c3: 0.035, c6: 0.07, doc: 1.0, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, leave: 0.2, sw: 'linear-gradient(135deg,#e3c48f,#c99d5e)', stock: ['#efe0c2', '#5e4422'],
    vc: { hss: 300, carbide: 600 }, mill: { c3: 0.05, c6: 0.1, doc: 2, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300 },
    note: 'MDF and some hardwoods produce fine, harmful dust: run extraction for every cut.' },
  { id: 'alu', name: 'Aluminium', sub: '6061 / 6082 sheet and plate', c3: 0.012, c6: 0.025, doc: 0.3, depth: 0.1, so: 0.2, ramp: 2, maxF: 600, maxP: 100, leave: 0.15, sw: 'linear-gradient(135deg,#eef1f5,#a9b1bd)', stock: ['#e4e8ee', '#4c5563'],
    vc: { hss: 90, carbide: 250 }, mill: { c3: 0.02, c6: 0.04, doc: 1.5, depth: 0.25, so: 0.3, ramp: 3, maxF: 800, maxP: 120 },
    note: 'Use a sharp carbide 1-flute (best) or 2-flute bit, take light passes, use an air blast or mist coolant and keep chips clear. Feed is capped at 600 mm/min.',
    millNote: 'Use a sharp 2- or 3-flute cutter, coolant or an air blast, and keep chips clear of the cut. Feed is capped at 800 mm/min.' },
  { id: 'hdpe', name: 'HDPE', sub: 'Polyethylene, polypropylene', c3: 0.05, c6: 0.1, doc: 1.0, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, leave: 0.2, sw: 'linear-gradient(135deg,#ffffff,#dfe3e8)', stock: ['#fbfbfc', '#5b6270'],
    vc: { hss: 300, carbide: 500 }, mill: { c3: 0.06, c6: 0.12, doc: 2, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300 },
    note: 'Soft and stringy. Clear swarf between passes so it does not wrap the bit.' },
  { id: 'acrylic', name: 'Acrylic', sub: 'PMMA / Perspex, cast preferred', c3: 0.035, c6: 0.07, doc: 0.5, depth: 0.3, so: 0.4, ramp: 5, maxF: 1200, maxP: 250, leave: 0.2, sw: 'linear-gradient(135deg,#dcefff,#9cc8ef)', stock: ['#e3f1fd', '#3f6c93'],
    vc: { hss: 200, carbide: 400 }, mill: { c3: 0.04, c6: 0.08, doc: 1, depth: 0.3, so: 0.4, ramp: 5, maxF: 1200, maxP: 250 },
    note: 'Leave the protective film on. A single-flute bit gives the cleanest edge. Melted edges mean the feed is too slow or the speed too high.' },
  // metals for the milling machine only
  { id: 'brass', name: 'Brass', sub: 'CZ121 free-machining brass', millOnly: true, c3: 0.015, c6: 0.03, doc: 1.0, depth: 0.2, so: 0.3, ramp: 3, maxF: 600, maxP: 80, leave: 0.15, vc: { hss: 60, carbide: 150 },
    sw: 'linear-gradient(135deg,#f3dc8e,#b8923a)', stock: ['#efd98f', '#6b5418'],
    note: 'Brass can grab a sharp cutter: take light passes and keep the work held firmly. Chips are hot and sharp, so brush them away only with the spindle stopped.' },
  { id: 'steel', name: 'Mild steel', sub: 'EN1A / EN3 bright mild steel', millOnly: true, c3: 0.01, c6: 0.02, doc: 0.5, depth: 0.1, so: 0.25, ramp: 2, maxF: 300, maxP: 40, leave: 0.1, vc: { hss: 25, carbide: 90 },
    sw: 'linear-gradient(135deg,#dfe2e6,#7b828c)', stock: ['#d9dce0', '#3a3f46'],
    note: 'Use cutting fluid or coolant and light passes. Slow feeds are normal for steel on a small mill. Keep chips clear and never clear them by hand while the spindle runs.' }
];
const MATKEYS = ['c3', 'c6', 'doc', 'depth', 'so', 'ramp', 'maxF', 'maxP'];
const TOOLTYPES = [
  { id: 'flat', name: 'Flat end mill', tip: 'General purpose. Profiles, pockets and line engraving.', ops: ['outside', 'inside', 'pocket', 'engrave'] },
  { id: 'bull', name: 'Bull nose', tip: 'Flat end with rounded corners. Profiles and pockets; leaves a fillet on pocket floors.', ops: ['outside', 'inside', 'pocket', 'engrave'] },
  { id: 'vbit', name: 'V-bit', tip: 'Pointed. For engraving lines and lettering; it cannot cut parts out.', ops: ['engrave'] },
  { id: 'chamfer', name: 'Chamfer bit', tip: 'Angled cutter for bevelling edges. Its file runs before the cut-out file.', ops: ['chamfer', 'engrave'] }
];
const OPINFO = {
  outside: ['Cut out (outside)', 'Cut around the outside of the line, through the material. The part comes free.'],
  inside: ['Cut hole (inside)', 'Cut inside the line, through the material: holes and windows.'],
  pocket: ['Pocket', 'Clear the area inside the shape to a set depth.'],
  chamfer: ['Chamfer edge', 'Bevel the top edge of the shape.'],
  engrave: ['Engrave', 'Follow the line exactly, at a set depth.'],
  none: ['Ignore', 'Do not machine this geometry.']
};
const OPORDER = ['outside', 'inside', 'pocket', 'chamfer', 'engrave', 'none'];
const OPC = { outside: '--c-out', inside: '--c-in', pocket: '--c-pock', chamfer: '--c-cham', engrave: '--c-eng', none: '--c-none' };
const DEFAULT_SETTINGS = {
  machine: 'Genmitsu 4040-PRO MAX', bedX: 400, bedY: 400, bedZ: 78, maxFeed: 2000, maxPlunge: 400, rapid: 2000, accel: 20, jd: 0.01,
  spindleControl: false, minRpm: 6500, maxRpm: 30000, dial: '6500, 10000, 14000, 18000, 26000, 30000', spinup: 4, safeZ: 5, through: 0.5, margin: 15, originMode: 'bl', clampMode: 'auto', clampClear: 15, clampPad: 10,
  conventional: true, tabsOn: true, tabCount: 4, tabHeight: 2, tabWidth: 6, joinTol: 0.1, signoff: true, adv: false,
  materials: MATERIALS.filter(m => !m.millOnly).map(m => Object.fromEntries([['id', m.id], ...MATKEYS.map(k => [k, m[k]])])), mid: 'genmitsu'
};
// the machines CoreCAM can set up jobs for. Each keeps its own settings.
const MACHINES = {
  genmitsu: { label: 'Genmitsu 4040-PRO MAX', ctl: 'GRBL', kind: 'router', ctrl: 'grbl', over: {} },
  dnc18: { label: 'Warco DNC18', ctl: 'DDCS Expert', kind: 'mill', ctrl: 'ddcs',
    over: { machine: 'Warco DNC18', bedX: 520, bedY: 200, bedZ: 260, maxFeed: 2000, maxPlunge: 300, rapid: 3000, accel: 150, jd: 0.01,
      spindleControl: true, minRpm: 100, maxRpm: 4500, dial: '', spinup: 3, safeZ: 5, through: 0.5, margin: 10 } }
};
const millMat = m => Object.assign({}, m, m.mill || {});
function defaultsFor(mid) {
  const M = MACHINES[mid] || MACHINES.genmitsu, mill = M.kind === 'mill';
  const o = JSON.parse(JSON.stringify(Object.assign({}, DEFAULT_SETTINGS, M.over, { mid: MACHINES[mid] ? mid : 'genmitsu' })));
  o.materials = MATERIALS.filter(m => mill || !m.millOnly).map(m => { const v = mill ? millMat(m) : m; return Object.fromEntries([['id', m.id], ...MATKEYS.map(k => [k, v[k]])]); });
  return o;
}
// Windows app: the launcher serves this page from 127.0.0.1 and stops once no window has checked in for a while
try { if (new URLSearchParams(location.search).has('rrwin')) { const ping = () => fetch('/rr-ping', { cache: 'no-store' }).catch(() => {}); setInterval(ping, 20000); } } catch (e) {}
const nativeBridge = () => { try { return window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.rr ? window.webkit.messageHandlers.rr : null; } catch (e) { return null; } };
const nativeCall = msg => { const b = nativeBridge(); return b ? Promise.resolve(b.postMessage(msg)) : Promise.reject(new Error('no bridge')); };
const KEY = 'routerReady.v5';
// sensible ranges for machine settings: values outside them would break toolpaths or time estimates
const SET_LIMITS = {
  bedX: [50, 3000], bedY: [50, 3000], bedZ: [10, 500], maxFeed: [50, 20000], maxPlunge: [10, 5000], rapid: [100, 30000], accel: [1, 2000], jd: [0.001, 1],
  minRpm: [50, 60000], maxRpm: [100, 60000], spinup: [0, 60], safeZ: [1, 50], through: [0, 5], margin: [0, 200], clampClear: [0, 100], clampPad: [0, 60],
  joinTol: [0, 2], tabCount: [0, 20], tabHeight: [0.2, 20], tabWidth: [1, 50]
};
function sanitizeSetting(k, v) {
  const L = SET_LIMITS[k]; if (!L) return v;
  v = typeof v === 'string' ? parseFloat(v) : v;
  if (!Number.isFinite(v)) return null;
  v = Math.min(L[1], Math.max(L[0], v));
  return k === 'tabCount' ? Math.round(v) : v;
}
// stored as { v: 6, active, machines: { genmitsu: {...}, dnc18: {...} } }. Version 5 held the Genmitsu's settings alone.
function normSettings(mid, s) {
  const d = defaultsFor(mid), o = Object.assign({}, d, s || {}, { mid: d.mid });
  if (mid === 'genmitsu' && s && s.minRpm === 10000 && s.maxRpm === 24000) { o.minRpm = d.minRpm; o.maxRpm = d.maxRpm; }
  o.materials = d.materials.map(x => Object.assign({}, x, ((s && s.materials) || []).find(y => y.id === x.id) || {}));
  for (const k in SET_LIMITS) { const v = sanitizeSetting(k, o[k]); o[k] = v === null ? d[k] : v; }
  return o;
}
function loadSettings() {
  let st = null;
  try {
    let raw = null;
    try { if (window.__rrNative && window.__rrNative.settings) raw = window.__rrNative.settings; } catch (e) {}
    if (!raw) raw = localStorage.getItem(KEY);
    const s = JSON.parse(raw || 'null');
    if (s && s.v === 6 && s.machines) st = { active: MACHINES[s.active] ? s.active : 'genmitsu', machines: s.machines };
    else if (s && s.v === 5) st = { active: 'genmitsu', machines: { genmitsu: s } };
  } catch (e) {}
  st = st || { active: 'genmitsu', machines: {} };
  for (const id in MACHINES) st.machines[id] = normSettings(id, st.machines[id]);
  MSTORE = st;
  return st.machines[st.active];
}
function saveSettings() {
  MSTORE.machines[MSTORE.active] = settings;
  const j = JSON.stringify({ v: 6, active: MSTORE.active, machines: MSTORE.machines });
  try { localStorage.setItem(KEY, j); } catch (e) {}
  if (nativeBridge()) nativeCall({ action: 'storeSettings', data: j }).catch(() => {});
}
const prof = () => MACHINES[settings.mid] || MACHINES.genmitsu;
const isMill = () => prof().kind === 'mill';
const isDDCS = () => prof().ctrl === 'ddcs';
const matsAvail = () => MATERIALS.filter(m => !m.millOnly || isMill());

// loaded here, after everything loadSettings uses (SET_LIMITS, MACHINES) has been defined
let MSTORE = null;
let settings = loadSettings();

/* ================= state ================= */
let toolSeq = 1;
function mkTool(type) {
  const mill = isMill();
  return { id: 't' + toolSeq++, type, dia: type === 'chamfer' ? 12 : type === 'vbit' ? 6 : mill ? 6 : 3.175, flutes: type === 'vbit' || type === 'chamfer' ? 2 : 2, len: mill ? 13 : 12, cr: 0.5, angle: type === 'vbit' ? 60 : 90, tipD: 0, ov: {}, doc: 0, ramp: true, cm: 'hss' };
}
const S = {
  step: 0, maxStep: 0, fileName: '', doc: null, unit: 'mm', unitFromFile: false, shapes: [], notes: [], skipped: {}, size: [0, 0],
  material: 'wood', thickness: 6, tools: [mkTool('flat')], cur: 0,
  ops: {}, sel: null, open: {}, finish: { on: false, leave: 0.2 }, results: [], simSel: 'all', checks: {}, sim: 1, stale: true, outName: '', v3: false
};
const STEPS = ['Drawing', 'Material', 'Tools', 'Cuts', 'Preview'];
const UNITS = { mm: 1, cm: 10, in: 25.4 };
const UNIT_FROM_INS = { 1: 'in', 4: 'mm', 5: 'cm' };
const mat = () => { const b = MATERIALS.find(x => x.id === S.material) || MATERIALS[0]; return Object.assign({}, isMill() ? millMat(b) : b, isMill() && b.millNote ? { note: b.millNote } : {}, settings.materials.find(x => x.id === S.material)); };
const ttype = t => TOOLTYPES.find(x => x.id === t.type);
const isCone = t => t.type === 'vbit' || t.type === 'chamfer';
const Rt = t => isCone(t) ? 0 : t.dia / 2;
const tIndex = t => S.tools.indexOf(t);
const tLabel = t => 'T' + (tIndex(t) + 1);
const toolById = id => S.tools.find(t => t.id === id);
const curTool = () => S.tools[Math.min(S.cur, S.tools.length - 1)];
const cutDepth = () => S.thickness + settings.through;
const usedTools = () => S.tools.filter(t => Object.values(S.ops).some(o => o.type !== 'none' && o.tool === t.id));
// job origin (X0 Y0): bottom-left corner of the drawing, or its centre
const originMode = () => settings.originMode === 'center' ? 'center' : 'bl';
const partOff = () => originMode() === 'center' ? [-S.size[0] / 2, -S.size[1] / 2] : [0, 0];
const border = () => Math.max(settings.margin, Math.max(0, ...S.tools.map(Rt)) + 2);
// How the material is held. Clamps need room: the clamp's own grip (clampPad) plus a clear gap to the
// cutter (clampClear), because the router's collet nut passes close beside the bit.
const CLAMP_MODES = { auto: 'Best fit', lr: 'Left and right', fb: 'Front and back', all: 'All four sides', none: 'Tape or screws' };
function clampPlan() {
  const base = border(), need = Math.max(base, Math.max(0, ...S.tools.map(Rt)) + settings.clampClear + settings.clampPad);
  const [W, H] = S.size;
  let mode = CLAMP_MODES[settings.clampMode] ? settings.clampMode : 'auto';
  if (mode === 'auto') mode = (W + 2 * need) * (H + 2 * base) <= (W + 2 * base) * (H + 2 * need) ? 'lr' : 'fb';
  const bx = mode === 'lr' || mode === 'all' ? need : base, by = mode === 'fb' || mode === 'all' ? need : base;
  const [ox, oy] = partOff(), r = [ox - bx, oy - by, ox + W + bx, oy + H + by];
  // clamp pads: 20 mm wide, clampPad deep, spread along each clamping side
  const pads = [], wPad = 20, d = settings.clampPad;
  const along = (a0, a1) => { const L = a1 - a0; return (L >= 140 ? [0.2, 0.8] : L >= 70 ? [0.25, 0.75] : [0.5]).map(f => a0 + L * f); };
  if (mode === 'lr' || mode === 'all') for (const y of along(r[1], r[3])) { pads.push({ rect: [r[0], y - wPad / 2, r[0] + d, y + wPad / 2], side: 'left' }); pads.push({ rect: [r[2] - d, y - wPad / 2, r[2], y + wPad / 2], side: 'right' }); }
  if (mode === 'fb' || mode === 'all') for (const x of along(r[0], r[2])) { pads.push({ rect: [x - wPad / 2, r[1], x + wPad / 2, r[1] + d], side: 'front' }); pads.push({ rect: [x - wPad / 2, r[3] - d, x + wPad / 2, r[3]], side: 'back' }); }
  return { mode, bx, by, rect: r, pads, auto: settings.clampMode === 'auto' || !CLAMP_MODES[settings.clampMode] };
}
const clampText = c => c.mode === 'none' ? (isMill() ? 'the machine vice or a fixture plate' : 'double-sided tape or screws in the waste area') : `${c.pads.length} clamps, ${({ lr: 'on the left and right ends', fb: 'on the front and back edges', all: 'on all four sides' })[c.mode]}`;
function stockRect() { return clampPlan().rect; }
const originText = () => originMode() === 'center' ? 'the <b>centre</b> of the part' : 'the <b>bottom-left (front-left) corner</b> of the part';
const originPlain = () => originMode() === 'center' ? 'centre of the part' : 'bottom-left corner of the part';
function toolDesc(t) {
  if (t.type === 'vbit') return `${fmt(t.angle, 0)}° V-bit Ø${fmt(t.dia, 3)} mm, ${t.flutes} flute`;
  if (t.type === 'chamfer') return `${fmt(t.angle, 0)}° chamfer Ø${fmt(t.dia, 3)} mm, tip Ø${fmt(t.tipD, 3)}, ${t.flutes} flute`;
  return `${ttype(t).name} Ø${fmt(t.dia, 3)} mm, ${t.flutes} flute${t.type === 'bull' ? ', R' + fmt(t.cr, 2) : ''}`;
}
const toolShort = t => t.type === 'vbit' ? `V ${fmt(t.angle, 0)}° Ø${fmt(t.dia, 2)}` : t.type === 'chamfer' ? `Chamfer ${fmt(t.angle, 0)}°` : `${t.type === 'bull' ? 'Bull' : 'Flat'} Ø${fmt(t.dia, 2)}`;

/* ================= feeds and speeds ================= */
function autoFeeds(t) {
  const m = mat(), fl = Math.max(1, t.flutes);
  const D = isCone(t) ? Math.max(1, Math.min(t.dia, 6) / 2) : t.dia;
  let chip = D <= 3 ? m.c3 * D / 3 : D >= 6 ? m.c6 * Math.min(D / 6, 1.3) : m.c3 + (m.c6 - m.c3) * (D - 3) / 3;
  chip = Math.max(chip, 0.004);
  const cap = Math.min(settings.maxFeed, m.maxF || settings.maxFeed);
  let rpm, feed;
  const dials = dialList();
  if (!settings.spindleControl && dials.length) {
    // A hand-set router only has a few dial positions. For each one the feed is the lower of the
    // target chip load and the material's feed limit. Choose the fastest feed whose chip is at least
    // 75% of the target (thinner chips rub and overheat); on a tie keep the slower dial.
    const opts = dials.map(r => { const f = Math.min(cap, r * fl * chip); return { r, f, c: f / (r * fl) }; });
    const ok = opts.filter(o => o.c >= chip * 0.75);
    const best = ok.length ? ok.reduce((a, b) => b.f > a.f + 1e-6 ? b : a) : opts[0];
    rpm = best.r; feed = Math.floor(best.f / 10) * 10;
  } else if (isMill()) {
    // a mill's spindle is slow enough that the cutter's surface speed sets the rpm (HSS or carbide), up to the spindle's maximum
    const vc = (m.vc || {})[t.cm === 'carbide' ? 'carbide' : 'hss'] || 100, Dv = isCone(t) ? Math.max(1, t.dia * 0.6) : t.dia;
    rpm = Math.min(settings.maxRpm, Math.max(settings.minRpm, vc * 1000 / (Math.PI * Dv)));
    feed = rpm * fl * chip;
    if (feed > cap) { feed = cap; rpm = Math.max(settings.minRpm, feed / (fl * chip)); }
    rpm = Math.max(settings.minRpm, Math.round(rpm / 50) * 50);
    feed = Math.round(feed / 10) * 10;
  } else {
    rpm = settings.maxRpm; feed = rpm * fl * chip;
    if (feed > cap) { feed = cap; rpm = Math.max(settings.minRpm, Math.min(settings.maxRpm, feed / (fl * chip))); }
    rpm = Math.round(rpm / 500) * 500;
    feed = Math.round(feed / 10) * 10;
  }
  feed = Math.max(60, feed);
  const plunge = Math.round(Math.max(30, Math.min(settings.maxPlunge, m.maxP || settings.maxPlunge, feed * 0.35)) / 10) * 10;
  let stepdown = isCone(t) ? Math.min(m.doc, 1) : Math.min(m.doc, t.dia * Math.max(0.05, m.depth), t.len * 0.9);
  stepdown = Math.max(0.05, Math.round(stepdown * 100) / 100);
  const stepover = Math.round(t.dia * m.so * 100) / 100;
  return { rpm, feed, plunge, stepdown, stepover, ramp: m.ramp, chip };
}
// the router's own dial positions (they do not depend on GRBL's spindle settings)
function dialList() { return String(settings.dial || '').split(/[,;\s]+/).map(Number).filter(v => v >= 1000 && v <= 100000).sort((a, b) => a - b); }
// how to set a speed on the router: "dial 5 (about 26,000 rpm)"
function rpmTxt(rpm, html = true) {
  const n = Math.round(rpm).toLocaleString('en-GB'), d = dialList();
  if (settings.spindleControl || !d.length) return html ? `<b>${n} rpm</b>` : `${n} rpm`;
  const i = d.reduce((b, v, k) => Math.abs(v - rpm) < Math.abs(d[b] - rpm) ? k : b, 0), exact = Math.abs(d[i] - rpm) < 1;
  const t = exact ? `dial ${i + 1} (about ${n} rpm)` : `about ${n} rpm (nearest dial setting ${i + 1})`;
  return html ? `<b>${t}</b>` : t;
}
const FEEDKEYS = [['rpm', 'Spindle speed', 'rpm', 0], ['feed', 'Feed rate', 'mm/min', 0], ['plunge', 'Plunge rate', 'mm/min', 0], ['stepover', 'Pocket stepover', 'mm', 2], ['ramp', 'Ramp angle', '°', 1]];
function feeds(t) {
  const a = autoFeeds(t), o = Object.assign({}, a);
  if (t.doc > 0) o.stepdown = t.doc;
  if (settings.adv) for (const [k] of FEEDKEYS) if (t.ov[k] > 0) o[k] = t.ov[k];
  return o;
}
const custom = t => settings.adv && FEEDKEYS.some(([k]) => t.ov[k] > 0);

/* ================= import ================= */
function loadText(text, name) {
  try {
    S.doc = CNC.parseDXF(text);
    S.fileName = name.replace(/\.dxf$/i, '');
    S.unitFromFile = !!UNIT_FROM_INS[S.doc.insunits];
    S.unit = UNIT_FROM_INS[S.doc.insunits] || 'mm';
    rebuildShapes();
    if (!S.unitFromFile && S.shapes.length && Math.max(...S.size) < 25) { S.unit = 'in'; rebuildShapes(); }
    S.loadError = null;
  } catch (e) { S.doc = null; S.shapes = []; S.loadError = e.message || 'This file could not be read.'; }
  S.maxStep = 0; S.checks = {}; S.outName = ''; S.v3 = false; invalidate(); fitView(); render();
}
function rebuildShapes(keepOps) {
  const fl = CNC.flatten(S.doc, UNITS[S.unit], 0.01);
  S.skipped = fl.skipped;
  const res = CNC.buildShapes(fl.paths, settings.joinTol, 1);
  const shapes = res.shapes; S.notes = res.notes;
  if (!shapes.length) { S.shapes = []; S.size = [0, 0]; return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) { x0 = Math.min(x0, s.bb[0]); y0 = Math.min(y0, s.bb[1]); x1 = Math.max(x1, s.bb[2]); y1 = Math.max(y1, s.bb[3]); }
  for (const s of shapes) { s.pts = s.pts.map(p => [p[0] - x0, p[1] - y0]); s.bb = CNC.bbox(s.pts); s.fit = {}; }
  const old = S.ops;
  S.shapes = shapes; S.size = [x1 - x0, y1 - y0]; S.sel = null; S.ops = {};
  if (keepOps) for (const s of shapes) if (old[s.id]) S.ops[s.id] = old[s.id];
  ensureOps();
}

/* ================= operations and tool assignment ================= */
const canDo = (t, type) => type === 'none' || ttype(t).ops.includes(type);
function fits(s, t) { // can a flat tool get inside this closed shape?
  const k = t.dia.toFixed(3);
  if (!(k in s.fit)) s.fit[k] = CNC.offsetRegion([s.pts], -t.dia / 2).length > 0;
  return s.fit[k];
}
function autoTool(s, type) {
  const c = S.tools.filter(t => canDo(t, type));
  if (!c.length || type === 'none') return null;
  if (type === 'engrave') return (c.find(t => t.type === 'vbit') || c.slice().sort((a, b) => a.dia - b.dia)[0]).id;
  if (type === 'chamfer') return c[0].id;
  const flat = c.slice().sort((a, b) => b.dia - a.dia);
  const ok = flat.filter(t => type === 'outside' || fits(s, t));
  const long = ok.filter(t => type === 'pocket' || t.len >= cutDepth());
  return (long[0] || ok[0] || flat[flat.length - 1]).id;
}
function defaultType(s) {
  const any = type => S.tools.some(t => canDo(t, type));
  if (!s.closed) return any('engrave') ? 'engrave' : 'none';
  if (any('outside')) return s.depth % 2 ? 'inside' : 'outside';
  if (any('chamfer')) return 'chamfer';
  return any('engrave') ? 'engrave' : 'none';
}
function ensureOps() {
  for (const s of S.shapes) {
    let o = S.ops[s.id];
    if (!o) o = S.ops[s.id] = { type: defaultType(s), depth: Math.round(Math.min(1, S.thickness / 2) * 10) / 10, width: 1, tool: null, auto: true };
    if (o.type !== 'none' && (!S.tools.some(t => canDo(t, o.type)) || (!s.closed && o.type !== 'engrave'))) { o.type = defaultType(s); o.auto = true; }
    if (o.type === 'pocket' && !(o.depth < S.thickness)) o.depth = Math.round(S.thickness / 2 * 10) / 10;
    const t = toolById(o.tool);
    if (o.auto || !t || !canDo(t, o.type)) { o.tool = autoTool(s, o.type); o.auto = true; }
  }
}

/* ================= checks ================= */
function problems() {
  const p = [];
  if (!S.shapes.length) return p;
  const sr = stockRect(), sw = sr[2] - sr[0], sh = sr[3] - sr[1];
  if (S.step >= 1) {
    if (!(S.thickness > 0)) p.push(['error', 'Enter the material thickness.', 'thick']);
    if (sw > settings.bedX || sh > settings.bedY) p.push(['error', `The part needs ${fmt(sw)} × ${fmt(sh)} mm of travel, but the ${settings.machine} reaches ${settings.bedX} × ${settings.bedY} mm.`, 'bed']);
    if (cutDepth() > settings.bedZ * 0.6) p.push(['warn', 'This is very thick stock for the machine. Check clearance with a technician.', 'z']);
    if (S.step >= 3 && isMill() && throughCuts()) p.push(['warn', `Cuts go ${fmt(settings.through, 2)} mm below the stock. Raise it on parallels or a sacrificial plate so the cutter cannot reach the table or vice.`, 'under']);
  }
  if (S.step >= 2) for (const t of S.tools) {
    const L = tLabel(t) + ': ', id = t.id;
    if (!(t.dia > 0)) p.push(['error', L + 'enter the tool diameter.', id]);
    if (!(t.flutes >= 1 && t.flutes <= 4)) p.push(['error', L + 'flutes must be between 1 and 4.', id]);
    if (t.type === 'bull' && !(t.cr >= 0 && t.cr <= t.dia / 2)) p.push(['error', L + 'corner radius must be between 0 and half the diameter.', id]);
    if (isCone(t) && !(t.angle >= 20 && t.angle <= 150)) p.push(['error', L + 'enter an included angle between 20° and 150°.', id]);
    if (t.type === 'chamfer' && !(t.tipD >= 0 && t.tipD < t.dia)) p.push(['error', L + 'tip diameter must be smaller than the cutter diameter.', id]);
    const throughOps = Object.values(S.ops).some(o => (o.type === 'outside' || o.type === 'inside') && o.tool === id);
    if (!isCone(t) && t.len < cutDepth()) p.push([S.step >= 3 && throughOps ? 'error' : 'warn', `${L}cutting length ${fmt(t.len)} mm is shorter than the ${fmt(cutDepth())} mm cut-through depth${S.step >= 3 && throughOps ? '. Assign its profiles to a longer tool' : '. It can still pocket and engrave'}.`, id]);
    if (!isCone(t) && t.dia <= 2 && S.thickness > t.dia * 3) p.push(['warn', `${L}a Ø${t.dia} mm tool is fragile in ${S.thickness} mm stock.`, id]);
    if (S.material === 'alu' && !isCone(t) && t.flutes > 2) p.push(['warn', `${L}tools with 3 or more flutes clog in aluminium on a router. Use 1 or 2 flutes.`, id]);
    const f = feeds(t);
    if (t.doc > 0 && t.doc > autoFeeds(t).stepdown * 2) p.push(['warn', `${L}depth per pass ${fmt(t.doc, 2)} mm is more than twice the recommended ${fmt(autoFeeds(t).stepdown, 2)} mm. Risk of breaking the tool.`, id]);
    if (!(f.stepdown > 0)) p.push(['error', L + 'enter a depth per pass.', id]);
  }
  if (S.step >= 3) {
    const unassigned = S.shapes.filter(s => S.ops[s.id].type !== 'none' && !toolById(S.ops[s.id].tool));
    if (unassigned.length) p.push(['error', `${unassigned.length} shape${unassigned.length > 1 ? 's have' : ' has'} no suitable tool. Add a tool or change the operation.`, 'ops']);
  }
  return p;
}
function canNext() {
  if (S.step === 0) return S.shapes.length > 0;
  if (problems().some(x => x[0] === 'error')) return false;
  if (S.step === 3) return Object.values(S.ops).some(o => o.type !== 'none');
  if (S.step === 4) return S.results.length > 0;
  return true;
}

/* ================= toolpaths ================= */
function jobFor(t) {
  const f = feeds(t);
  return {
    bitType: t.type, toolD: t.dia, tipD: t.type === 'chamfer' ? t.tipD : 0, angle: t.angle,
    thickness: S.thickness, through: settings.through, stepdown: f.stepdown, stepover: f.stepover,
    tabs: { on: settings.tabsOn, count: settings.tabCount, height: Math.min(settings.tabHeight, S.thickness / 2), width: settings.tabWidth },
    feed: f.feed, plungeFeed: f.plunge, rpm: f.rpm, rampAngle: f.ramp, ramp: t.ramp,
    finish: { on: S.finish.on && !isCone(t), leave: S.finish.leave },
    offsetX: partOff()[0], offsetY: partOff()[1], conventional: settings.conventional
  };
}
const RANK = { engrave: 0, chamfer: 0, pocket: 1, inside: 2, outside: 3 };
let computeQ = null; // callbacks waiting on the one scheduled calculation (several quick edits share a run)
function compute(cb) {
  if (!S.stale && S.results.length && !computeQ) { cb && cb(); return; }
  if (computeQ) { if (cb && !computeQ.includes(cb)) computeQ.push(cb); return; }
  computeQ = cb ? [cb] : [];
  $('#busy').classList.add('on');
  setTimeout(() => {
    try {
      ensureOps();
      const res = [];
      for (const t of S.tools) {
        const ops = {};
        let any = false;
        for (const s of S.shapes) { const o = S.ops[s.id]; if (o.type !== 'none' && o.tool === t.id) { ops[s.id] = o; any = true; } }
        if (!any) continue;
        const j = jobFor(t), plan = CNC.planToolpaths(S.shapes, ops, j);
        if (!plan.groups.length) { res.push({ tool: t, plan, out: null, job: j }); continue; }
        res.push({ tool: t, plan, job: j, rank: Math.max(...plan.groups.map(g => RANK[g.type])) });
      }
      const ready = res.filter(r => r.plan.groups.length).sort((a, b) => a.rank - b.rank || a.tool.dia - b.tool.dia);
      const m = mat();
      ready.forEach((r, i) => {
        const j = r.job;
        const meta = [`File ${i + 1} of ${ready.length}: ${tLabel(r.tool)} ${toolDesc(r.tool)}`, `Part: ${S.fileName}`, `Material: ${m.name}, ${S.thickness} mm thick, cut-through depth ${fmt(cutDepth(), 2)} mm`,
          `Spindle ${j.rpm} rpm${settings.spindleControl ? '' : ' = ' + rpmTxt(j.rpm, false).replace(/\(|\)/g, '')}, feed ${j.feed} mm/min, plunge ${j.plungeFeed} mm/min, depth per pass ${j.stepdown} mm`, `Entry: ${j.ramp ? 'ramp ' + j.rampAngle + ' deg' : 'plunge'}${j.finish.on ? ', finishing pass, ' + j.finish.leave + ' mm stock left by roughing' : ''}`,
          `Work zero: X0 Y0 = ${originPlain()}. Z0 = top of stock. Material at least ${fmt(stockRect()[2] - stockRect()[0], 0)} x ${fmt(stockRect()[3] - stockRect()[1], 0)} mm`,
          `Hold-down: ${clampText(clampPlan())}${clampPlan().mode === 'none' ? '' : `, at least ${settings.clampClear} mm from any cut`}`];
        if (ready.length > 1) meta.push(i === 0 ? 'Keep the X/Y zero for all files of this job' : 'Fit this tool, re-zero Z on the top of the stock. Do NOT change X/Y zero');
        r.out = CNC.generate(r.plan, j, { post: prof().ctrl, safeZ: settings.safeZ, spindleControl: settings.spindleControl, spinupSec: settings.spinup, rapid: settings.rapid, accel: settings.accel, jd: settings.jd }, meta);
      });
      S.results = ready;
      S.skippedTools = res.filter(r => !r.plan.groups.length).map(r => r.tool);
      S.warnings = res.flatMap(r => r.plan.warnings.map(w => Object.assign({}, w, { text: (S.tools.length > 1 ? tLabel(r.tool) + ': ' : '') + w.text })));
      if (S.simSel !== 'all' && !ready.some(r => r.tool.id === S.simSel)) S.simSel = 'all';
      S.stale = false; S.sim = 1; S.err = null; $('#simr').value = 1000; buildSim();
    } catch (e) { S.err = 'Toolpath calculation failed: ' + e.message; S.results = []; console.error(e); }
    $('#busy').classList.remove('on');
    const q = computeQ; computeQ = null;
    q.forEach(f => f());
  }, 30);
}
function invalidate() { S.stale = true; }
const totals = () => S.results.reduce((a, r) => ({ minutes: a.minutes + r.out.minutes, cut: a.cut + r.out.cutMinutes, rapid: a.rapid + r.out.rapidMinutes, dwell: a.dwell + r.out.dwell, len: a.len + r.out.cutLen }), { minutes: 0, cut: 0, rapid: 0, dwell: 0, len: 0 });
let SIM = null;
function buildSim() {
  const list = S.simSel === 'all' ? S.results : S.results.filter(r => r.tool.id === S.simSel);
  const moves = [], cum = [], tool = [];
  let off = 0;
  for (const r of list) { for (let i = 0; i < r.out.moves.length; i++) { moves.push(r.out.moves[i]); cum.push(off + r.out.cum[i]); tool.push(r.tool); } off += r.out.cum[r.out.cum.length - 1] || 0; }
  SIM = { moves, cum, tool, total: off || 1, dwell: list.reduce((a, r) => a + r.out.dwell, 0) };
  stockReset();
}

/* ================= tool drawings ================= */
function toolSVG(type, p, big) {
  const D = Math.max(0.1, p.dia), N = Math.max(1, Math.min(4, Math.round(p.flutes) || 1));
  const cx = big ? 95 : 40, top = big ? 14 : 4;
  const cw = big ? Math.max(26, Math.min(70, 18 + D * 4.5)) : 30;
  const sw = big ? Math.max(30, Math.min(cw, 52)) : 24;
  const shankH = big ? 90 : 46;
  const y0 = top + shankH;
  const cid = 'c' + type + (big ? 'B' : 's');
  let body = '', clip = '', dims = '', tipY;
  const steel = `fill="var(--steel)" stroke="var(--steel3)" stroke-width="1"`;
  const shank = `<rect x="${cx - sw / 2}" y="${top}" width="${sw}" height="${shankH + 2}" rx="${big ? 3 : 2}" ${steel}/>`;
  const neck = `<path d="M${cx - sw / 2} ${y0} L${cx - cw / 2} ${y0 + (big ? 10 : 6)} L${cx + cw / 2} ${y0 + (big ? 10 : 6)} L${cx + sw / 2} ${y0}Z" fill="var(--steel2)"/>`;
  const yc = y0 + (big ? 10 : 6);
  const helix = (yA, yB, xL, xR) => { let h = ''; const pitch = big ? 26 : 14; const n = Math.ceil((yB - yA) / pitch) + 4; for (let k = -2; k < n * N / 2 + 2; k++) { const y = yA + k * pitch * 2 / N; h += `<path d="M${xL - 4} ${y} L${xR + 4} ${y + pitch * .55} L${xR + 4} ${y + pitch * .55 + (big ? 5 : 3)} L${xL - 4} ${y + (big ? 5 : 3)}Z" fill="var(--steel3)" opacity=".55"/>`; } return h; };
  if (type === 'flat' || type === 'bull') {
    const H = big ? Math.max(60, Math.min(140, (p.len || 20) * 4)) : 42;
    const rr = type === 'bull' ? (big ? Math.min(cw / 2, Math.max(4, (p.cr / D) * cw)) : 7) : 1.5;
    tipY = yc + H;
    const outline = `M${cx - cw / 2} ${yc} L${cx + cw / 2} ${yc} L${cx + cw / 2} ${tipY - rr} Q${cx + cw / 2} ${tipY} ${cx + cw / 2 - rr} ${tipY} L${cx - cw / 2 + rr} ${tipY} Q${cx - cw / 2} ${tipY} ${cx - cw / 2} ${tipY - rr}Z`;
    clip = `<clipPath id="${cid}"><path d="${outline}"/></clipPath>`;
    body = `<path d="${outline}" fill="var(--steel2)"/><g clip-path="url(#${cid})">${helix(yc, tipY, cx - cw / 2, cx + cw / 2)}</g><path d="${outline}" fill="none" stroke="var(--steel3)"/>`;
    if (big) dims += vdim(cx + cw / 2 + 16, yc, tipY, `${fmt(p.len, 1)} mm`) + (type === 'bull' ? `<text x="${cx - cw / 2 - 8}" y="${tipY + 2}" text-anchor="end" class="dt">R${fmt(p.cr, 2)}</text>` : '');
  } else {
    const ang = Math.max(20, Math.min(150, p.angle || 90)) * Math.PI / 360;
    const bodyH = big ? 16 : 8;
    const tw = type === 'chamfer' ? (big ? Math.max(2, (p.tipD / D) * cw) : 5) : 0;
    const coneH = Math.min(big ? 110 : 44, ((cw - tw) / 2) / Math.tan(ang));
    const yb = yc + bodyH; tipY = yb + coneH;
    const outline = `M${cx - cw / 2} ${yc} L${cx + cw / 2} ${yc} L${cx + cw / 2} ${yb} L${cx + tw / 2} ${tipY} L${cx - tw / 2} ${tipY} L${cx - cw / 2} ${yb}Z`;
    body = `<path d="${outline}" fill="var(--steel2)" stroke="var(--steel3)"/><path d="M${cx} ${yc} L${cx} ${tipY}" stroke="var(--steel3)" opacity=".6"/><path d="M${cx - cw / 4} ${yb} L${cx - tw / 2 - 1} ${tipY}" stroke="var(--steel)" stroke-width="${big ? 3 : 2}" opacity=".8"/>`;
    if (big) {
      const ay = tipY, rA = Math.min(46, coneH * 0.75), a1 = -Math.PI / 2 - ang, a2 = -Math.PI / 2 + ang, lx = cx - tw / 2, ax = cx + tw / 2;
      dims += `<path d="M${lx + rA * Math.cos(a1)} ${ay + rA * Math.sin(a1)} A${rA} ${rA} 0 0 1 ${ax + rA * Math.cos(a2)} ${ay + rA * Math.sin(a2)}" fill="none" stroke="var(--cobt)" stroke-width="1.2"/><text x="${cx}" y="${ay - rA - 6}" text-anchor="middle" class="dt">${fmt(p.angle, 0)}°</text>`;
      if (type === 'chamfer') dims += `<text x="${cx + tw / 2 + 10}" y="${tipY + 4}" class="dt">tip Ø${fx(p.tipD)}</text>`;
    }
  }
  if (big) {
    const yd = tipY + 26;
    dims += `<path d="M${cx - cw / 2} ${tipY - 4}V${yd + 5}M${cx + cw / 2} ${tipY - 4}V${yd + 5}" stroke="var(--cobt)" stroke-width=".8" opacity=".6"/>` + hdim(cx - cw / 2, cx + cw / 2, yd, `Ø${fx(D)} mm`);
    const ex = 238, ey = 84, er = 44;
    let fl = '';
    for (let k = 0; k < N; k++) {
      const a = k * 2 * Math.PI / N - Math.PI / 2, b = a + 0.9, c = a + Math.PI / N * 1.15;
      fl += `<path d="M${ex} ${ey} Q${ex + er * 0.7 * Math.cos(b)} ${ey + er * 0.7 * Math.sin(b)} ${ex + er * Math.cos(c)} ${ey + er * Math.sin(c)} A${er} ${er} 0 0 0 ${ex + er * Math.cos(a + 0.25)} ${ey + er * Math.sin(a + 0.25)}Z" fill="var(--steel3)" opacity=".6"/>`;
    }
    const endShape = (type === 'vbit' || type === 'chamfer') ? `<circle cx="${ex}" cy="${ey}" r="3" fill="var(--steel3)"/>` : '';
    dims += `<circle cx="${ex}" cy="${ey}" r="${er}" fill="var(--steel)" stroke="var(--steel3)"/>${fl}<circle cx="${ex}" cy="${ey}" r="${er}" fill="none" stroke="var(--steel3)"/>${endShape}<text x="${ex}" y="${ey + er + 22}" text-anchor="middle" class="dt">${N} flute${N > 1 ? 's' : ''}</text><text x="${ex}" y="${ey + er + 40}" text-anchor="middle" class="dl">end view</text>`;
    const H = Math.max(tipY + 46, 200);
    return `<svg viewBox="0 0 300 ${H}" role="img" aria-label="Drawing of the selected tool"><style>.dt{font:600 12.5px Inter,system-ui,sans-serif;fill:var(--cobt)}.dl{font:12px Inter,system-ui,sans-serif;fill:var(--mute)}</style><defs>${clip}</defs>${shank}${neck}${body}${dims}</svg>`;
  }
  return `<svg viewBox="0 0 80 ${tipY + 6}" aria-hidden="true"><defs>${clip}</defs>${shank}${neck}${body}</svg>`;
  function hdim(x1, x2, y, t) { return `<path d="M${x1} ${y}H${x2}" stroke="var(--cobt)" stroke-width="1.2"/><path d="M${x1} ${y}l6 -3.5v7zM${x2} ${y}l-6 -3.5v7z" fill="var(--cobt)"/><text x="${(x1 + x2) / 2}" y="${y + 18}" text-anchor="middle" class="dt">${t}</text>`; }
  function vdim(x, y1, y2, t) { return `<path d="M${x} ${y1}V${y2}" stroke="var(--cobt)" stroke-width="1.2"/><path d="M${x} ${y1}l-3.5 6h7zM${x} ${y2}l-3.5 -6h7z" fill="var(--cobt)"/><path d="M${x - 14} ${y1}h18M${x - 14} ${y2}h18" stroke="var(--cobt)" stroke-width=".8" opacity=".6"/><text x="${x + 8}" y="${(y1 + y2) / 2 + 4}" class="dt">${t}</text>`; }
}
const THUMB = { flat: { dia: 6, flutes: 2, len: 20 }, bull: { dia: 6, flutes: 2, len: 20, cr: 1.5 }, vbit: { dia: 6, flutes: 2, angle: 60 }, chamfer: { dia: 12, flutes: 2, angle: 90, tipD: 2 } };

/* ================= inspector panels ================= */
const ICON = {
  info: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#1240e0"/><path d="M10 9v5M10 6v.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  warn: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5 19 18H1z" fill="#d98a00"/><path d="M10 7v5M10 14.5v.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  error: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#d42020"/><path d="m6.5 6.5 7 7m0-7-7 7" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#17914a"/><path d="m6 10 3 3 5-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>'
};
const note = (lvl, html) => `<div class="note ${lvl}">${ICON[lvl] || ICON.info}<div>${html}</div></div>`;
const numIn = (id, val, unit, attrs = '') => `<div class="num"><input id="${id}" type="number" inputmode="decimal" step="any" value="${val}" ${attrs}><span>${unit}</span></div>`;
const field = (id, label, hint, val, unit, attrs) => `<div class="field"><label for="${id}">${label}${hint ? `<small>${hint}</small>` : ''}</label>${numIn(id, val, unit, attrs)}</div>`;
const probNotes = keys => problems().filter(x => !keys || keys.includes(x[2])).map(([l, t]) => note(l, esc(t))).join('');
const sw = k => `<i class="sw" style="background:var(${OPC[k]})"></i>`;

const originIcon = c => `<svg width="52" height="38" viewBox="0 0 52 38" aria-hidden="true"><rect x="6" y="5" width="40" height="26" rx="3" fill="var(--vp)" stroke="var(--steel2)" stroke-width="1.5"/><path d="M14 13h12v10H14z" fill="none" stroke="var(--c-out)" stroke-width="1.5"/>${c ? '<path d="M26 12v12M20 18h12" stroke="#1240e0" stroke-width="1.6"/><circle cx="26" cy="18" r="3.2" fill="#1240e0"/>' : '<path d="M6 25v12M0 31h12" stroke="#1240e0" stroke-width="1.6"/><circle cx="6" cy="31" r="3.2" fill="#1240e0"/>'}</svg>`;
// shapes with the same kind and size are shown as one row
let GC = { shapes: null, unit: null, g: [] };
function cutGroups() {
  if (GC.shapes === S.shapes) return GC.g;
  const m = new Map();
  for (const s of S.shapes) {
    const w = s.bb[2] - s.bb[0], h = s.bb[3] - s.bb[1];
    let a = 0; for (let i = 0, n = s.pts.length; i < n; i++) { const p = s.pts[i], q = s.pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
    const k = [s.closed ? 1 : 0, s.closed ? s.depth % 2 : 0, w.toFixed(2), h.toFixed(2), s.closed ? Math.abs(a / 2).toFixed(0) : 0].join('|');
    if (!m.has(k)) m.set(k, { ids: [], s, w, h });
    m.get(k).ids.push(s.id);
  }
  GC = { shapes: S.shapes, g: [...m.values()] };
  return GC.g;
}
const groupOf = id => cutGroups().find(g => g.ids.includes(id));
const selIds = () => { const g = S.sel === null ? null : groupOf(S.sel); return new Set(g ? g.ids : []); };
const kindOf = s => !s.closed ? 'Open line' : s.depth % 2 ? 'Inner shape' : 'Outer shape';
const PANELS = [
  function drawingP() {
    let h = `<div class="kick">Step 1 of 5</div><h2>Drawing</h2><p class="lead">Open the DXF file of your part, then choose where X0 Y0 will be.</p>`;
    if (S.loadError) h += note('error', esc(S.loadError));
    if (!S.shapes.length) {
      h += `<div class="drop" id="drop"><svg width="40" height="40" viewBox="0 0 44 44" aria-hidden="true"><path d="M10 4h17l9 9v27H10z" fill="var(--panel)" stroke="var(--mute)" stroke-width="2"/><path d="M27 4v9h9" fill="none" stroke="var(--mute)" stroke-width="2"/><path d="M23 19v13m-6-6 6 6 6-6" fill="none" stroke="var(--cob)" stroke-width="2.5" stroke-linecap="round"/></svg>
      <p>Drop a .dxf file here, or</p><button class="btn" type="button" id="pick">Choose file</button><br><button class="link" type="button" id="sample">Load a sample part</button></div>`;
      if (S.doc) {
        const sk = Object.entries(S.skipped || {}), txt = sk.some(([k]) => /TEXT/.test(k));
        h += `<div style="height:14px"></div>` + note('error', txt ? 'This drawing only has text in it. Convert the text to outlines (curves) in your CAD program, then export the DXF again.' : 'No machinable geometry was found. Check that the drawing is 2D and text has been converted to outlines.');
        if (sk.length) h += note('info', `Found but not used: ${esc(sk.map(([k, v]) => v + ' × ' + k).join(', '))}.`);
      }
      return h;
    }
    const [w, hh] = S.size, nc = S.shapes.filter(s => s.closed).length, no = S.shapes.length - nc;
    h += `<div class="filecard"><svg width="30" height="34" viewBox="0 0 44 44" aria-hidden="true"><path d="M10 4h17l9 9v27H10z" fill="var(--zone)" stroke="var(--cobt)" stroke-width="2"/><path d="M27 4v9h9" fill="none" stroke="var(--cobt)" stroke-width="2"/></svg><div><b>${esc(S.fileName)}.dxf</b><small>${fmt(w, 2)} × ${fmt(hh, 2)} mm · ${nc} closed shape${nc === 1 ? '' : 's'}${no ? ` · ${no} open line${no === 1 ? '' : 's'}` : ''}</small></div><button class="btn ghost sm" type="button" id="pick">Change</button></div>`;
    h += `<div class="sec"><span class="lab">Is the size right?</span><div class="hint">${S.unitFromFile ? 'Units were read from the file.' : 'The file does not say which units it uses. If the size above looks wrong, pick the units it was drawn in.'}</div><div class="pills">${Object.keys(UNITS).map(u => `<button type="button" class="pill ${S.unit === u ? 'on' : ''}" data-unit="${u}">${({ mm: 'Millimetres', cm: 'Centimetres', in: 'Inches' })[u]}</button>`).join('')}</div></div>`;
    h += `<div class="sec origin"><span class="lab">Origin (X0 Y0)</span><div class="hint">The point on the part you will zero the machine on.</div><div class="cards">
      <button type="button" class="cardb ${originMode() === 'bl' ? 'on' : ''}" data-origin="bl">${originIcon(false)}<span><b>Bottom-left corner</b><small>Front-left corner of the part. Easiest to find.</small></span></button>
      <button type="button" class="cardb ${originMode() === 'center' ? 'on' : ''}" data-origin="center">${originIcon(true)}<span><b>Centre</b><small>Middle of the part. Good for centring on a blank.</small></span></button></div></div>`;
    for (const n of S.notes) h += note(n.level, esc(n.text));
    const sk = Object.entries(S.skipped);
    if (sk.length) h += note('warn', `Ignored entities: ${esc(sk.map(([k, v]) => v + ' × ' + k).join(', '))}.` + (sk.some(([k]) => /TEXT/.test(k)) ? ' <b>Convert text to outlines before exporting.</b>' : ''));
    return h;
  },
  function materialP() {
    let h = `<div class="kick">Step 2 of 5</div><h2>Material</h2><p class="lead">What are you cutting, and how thick is it?</p>`;
    h += `<div class="sec"><div class="cards">${matsAvail().map(m => `<button type="button" class="cardb ${S.material === m.id ? 'on' : ''}" data-mat="${m.id}"><i class="mat" style="background:${m.sw}"></i><span><b>${m.name}</b><small>${m.sub}</small></span></button>`).join('')}</div></div>`;
    h += note(S.material === 'alu' ? 'warn' : 'info', esc(mat().note));
    h += `<div class="sec"><label class="lab" for="thick">Thickness</label><div class="hint">Measure the actual sheet with callipers.</div>${numIn('thick', S.thickness, 'mm', 'min="0.1"').replace('class="num"', 'class="num big"')}</div>`;
    const c = clampPlan(), r = c.rect;
    h += `<div class="sec hold"><span class="lab">Holding it down</span><div class="pills">${Object.entries(CLAMP_MODES).map(([k, l]) => `<button type="button" class="pill ${(settings.clampMode || 'auto') === k ? 'on' : ''}" data-clamp="${k}">${k === 'none' && isMill() ? 'Vice or fixture' : l}</button>`).join('')}</div>
      <div class="clampnote">${c.mode === 'none' && isMill() ? `Hold the stock in the machine vice, on parallels, with the part clear of the jaws: the cutter must never reach the vice. Or screw it to a fixture plate through the waste area, at least ${settings.clampClear} mm from any cut.` : c.mode === 'none' ? `Use strong double-sided tape over the whole underside, or screw through the waste area at least ${settings.clampClear} mm from any cut. Best for thin or small parts.` : `<b>${c.pads.length} clamps</b>, ${({ lr: 'on the left and right ends', fb: 'on the front and back edges', all: 'on all four sides' })[c.mode]}${c.auto ? ' (the layout that needs the least material)' : ''}. They are shown in orange on the drawing. Keep each clamp at least <b>${settings.clampClear} mm</b> from any cut: the ${isMill() ? 'spindle nose and collet pass' : "router's collet nut passes"} close beside the ${isMill() ? 'cutter' : 'bit'}.`}</div></div>`;
    h += `<table class="kv"><tr><td>Cut-through depth<small class="kvs">Thickness + ${fmt(settings.through, 2)} mm so parts come free</small></td><td>${fmt(cutDepth(), 2)} mm</td></tr><tr><td>Material needed<small class="kvs">${c.bx === c.by ? `Part plus ${fmt(c.bx, 0)} mm all round` : `Part plus ${fmt(c.bx, 0)} mm left and right, ${fmt(c.by, 0)} mm front and back`}</small></td><td>${fmt(r[2] - r[0], 0)} × ${fmt(r[3] - r[1], 0)} mm</td></tr></table>`;
    h += probNotes(['thick', 'bed', 'z']);
    return h;
  },
  function toolsP() {
    const t = curTool(), f = feeds(t), a = autoFeeds(t);
    let h = `<div class="kick">Step 3 of 5</div><h2>Tools</h2><p class="lead">Which bit will you fit? Add a second tool only if some features need a smaller or different bit.</p>`;
    h += `<div class="ttabs" role="tablist">${S.tools.map((x, i) => `<button type="button" role="tab" class="ttab ${i === S.cur ? 'on' : ''}" data-tsel="${i}" aria-selected="${i === S.cur}"><b>T${i + 1}</b> ${esc(toolShort(x))}</button>`).join('')}<button type="button" class="ttab add" id="addTool">+ Add tool</button></div>`;
    h += `<div class="sec"><div class="cards">${TOOLTYPES.map(x => `<button type="button" class="cardb tool ${t.type === x.id ? 'on' : ''}" data-ttype="${x.id}">${toolSVG(x.id, THUMB[x.id], false)}<b>${x.name}</b></button>`).join('')}</div></div>`;
    h += `<div class="hint" style="margin:-8px 0 14px">${esc(ttype(t).tip)}</div>`;
    h += `<div class="spec"><div class="draw">${toolSVG(t.type, t, true)}</div><div class="flds">`;
    h += field('dia', isCone(t) ? 'Maximum diameter' : 'Cutting diameter', /4040/.test(settings.machine) && !isCone(t) ? 'Collets: 3.175 mm (1/8") or 4 mm shank' : isMill() && !isCone(t) ? 'Held in an R8 collet or cutter holder' : '', t.dia, 'mm', 'min="0.1"');
    if (isMill() && !isCone(t)) h += `<div class="field"><label>Cutter material<small>Sets the spindle speed</small></label><div class="pills seg" role="group" aria-label="Cutter material">${[['hss', 'HSS'], ['carbide', 'Carbide']].map(([v, l]) => `<button type="button" class="pill ${(t.cm || 'hss') === v ? 'on' : ''}" data-cm="${v}" aria-pressed="${(t.cm || 'hss') === v}">${l}</button>`).join('')}</div></div>`;
    h += field('flutes', 'Flutes', 'Cutting edges at the tip', t.flutes, '', 'min="1" max="4" step="1"');
    if (!isCone(t)) h += field('len', 'Cutting length', 'Length of the fluted part', t.len, 'mm', 'min="0.5"');
    if (t.type === 'bull') h += field('cr', 'Corner radius', '', t.cr, 'mm', 'min="0"');
    if (isCone(t)) h += field('angle', 'Included angle', 'Full angle of the V, e.g. 60° or 90°', t.angle, '°', 'min="20" max="150"');
    if (t.type === 'chamfer') h += field('tipD', 'Tip diameter', 'Flat at the tip; 0 if pointed', t.tipD, 'mm', 'min="0"');
    h += `</div></div>`;
    h += `<div class="doc"><div><label for="doc"><b>Depth per pass</b></label><small>${t.doc > 0 ? `Custom · recommended ${fmt(a.stepdown, 2)} mm` : `Recommended for ${esc(mat().name.toLowerCase())}`}</small></div>
      <div class="stepper"><button type="button" data-docstep="-1" aria-label="Decrease depth per pass">−</button>${numIn('doc', f.stepdown, 'mm', 'min="0.05" step="0.05"')}<button type="button" data-docstep="1" aria-label="Increase depth per pass">+</button></div>
      ${t.doc > 0 ? '<button type="button" class="link" id="docReset">Use recommended</button>' : ''}
      <div class="docinfo">${CNC.passDepths(cutDepth(), f.stepdown).length} passes to cut through ${fmt(cutDepth(), 2)} mm</div></div>`;
    if (!settings.spindleControl) h += note('info', `Set the router speed to ${rpmTxt(f.rpm)} for this tool.`);
    h += probNotes([t.id]);
    h += `<details class="more" id="dFeeds" ${S.open.dFeeds ? 'open' : ''}><summary>Feeds and speeds <span class="sv">${custom(t) ? 'Custom' : 'Automatic'} · ${f.feed} mm/min</span></summary>${feedsBlock(t, f, a)}</details>`;
    if (S.tools.length > 1) h += `<button type="button" class="link danger" id="delTool">Remove ${tLabel(t)} from this job</button>`;
    return h;
  },
  function cutsP() {
    let h = `<div class="kick">Step 4 of 5</div><h2>Cuts</h2><p class="lead">Choose how each shape is cut. Matching shapes are grouped. Click a row or a shape in the drawing to highlight it.</p>`;
    const sel = selIds(), multiTool = S.tools.length > 1;
    h += `<div class="clist">`;
    cutGroups().forEach((g, gi) => {
      const s = g.s, o = S.ops[g.ids[0]], n = g.ids.length, on = g.ids.some(id => sel.has(id));
      const mixed = g.ids.some(id => S.ops[id].type !== o.type);
      const types = OPORDER.filter(k => (k === 'none' || S.tools.some(t => canDo(t, k))) && (s.closed || k === 'engrave' || k === 'none'));
      const tool = toolById(o.tool);
      h += `<div class="crow ${on ? 'on' : ''} ${o.type === 'none' ? 'off' : ''}" data-grp="${gi}"><div class="cl">${sw(o.type)}<span><b>${n > 1 ? n + ' × ' : ''}${kindOf(s)}</b><small>${fmt(g.w)} × ${fmt(g.h)} mm${mixed ? ' · mixed' : ''}</small></span></div>
        <select class="csel" data-gop="${gi}" aria-label="Cut for ${esc(kindOf(s).toLowerCase())} ${fmt(g.w)} by ${fmt(g.h)} mm">${types.map(k => `<option value="${k}" ${o.type === k ? 'selected' : ''}>${OPINFO[k][0]}</option>`).join('')}</select>`;
      if (o.type !== 'none') {
        let sub = '';
        if (multiTool) {
          const cands = S.tools.filter(t => canDo(t, o.type));
          sub += `<label class="cmini">Tool<select class="csel sm" data-gtool="${gi}">${tool ? '' : '<option value="">None suitable</option>'}${cands.map(t => { const bad = (o.type === 'inside' || o.type === 'pocket') && s.closed && !isCone(t) && !fits(s, t); return `<option value="${t.id}" ${o.tool === t.id ? 'selected' : ''}>${tLabel(t)} ${esc(toolShort(t))}${bad ? ' (too big)' : ''}</option>`; }).join('')}</select></label>`;
        } else if (!tool) sub += `<span class="cbad">No suitable tool. Add a smaller tool in step 3.</span>`;
        if (o.type === 'engrave' || o.type === 'pocket') sub += `<label class="cmini">Depth<div class="num sm"><input type="number" step="any" min="0.05" data-gdepth="${gi}" value="${o.depth}"><span>mm</span></div></label>`;
        if (o.type === 'chamfer' && tool) { const cg = CNC.chamferGeom(jobFor(tool), o.width); sub += `<label class="cmini">Width<div class="num sm"><input type="number" step="any" min="0.1" data-gwidth="${gi}" value="${o.width}"><span>mm</span></div><small>max ${fmt(Math.max(0, cg.maxW), 2)}</small></label>`; }
        if (sub) h += `<div class="csub">${sub}</div>`;
      }
      if (on) {
        h += `<div class="cdesc">${OPINFO[o.type][1]}</div>`;
        if (o.type === 'outside' && s.depth % 2 === 1) h += `<div class="cwarn">${ICON.warn}This shape sits inside another. Cutting it out leaves a loose piece in a hole.</div>`;
        if (o.type === 'inside' && s.depth % 2 === 0) h += `<div class="cwarn">${ICON.warn}This is an outer edge. An inside cut makes the part smaller than drawn.</div>`;
        if (o.type === 'pocket' && o.depth >= S.thickness) h += `<div class="cwarn">${ICON.warn}That reaches the full thickness. Use an inside cut to cut through.</div>`;
      }
      h += `</div>`;
    });
    h += `</div>`;
    h += `<div class="box opts"><label class="check"><input type="checkbox" id="finOn" ${S.finish.on ? 'checked' : ''}><span><b>Finishing pass</b><small>A last full-depth pass for cleaner, more accurate edges.</small></span></label>
      ${S.finish.on ? field('finLeave', 'Left for the finishing pass', 'Per side', S.finish.leave, 'mm', 'min="0.05" step="0.05"') : ''}
      <label class="check"><input type="checkbox" id="tabsOn" ${settings.tabsOn ? 'checked' : ''}><span><b>Holding tabs</b><small>${settings.tabCount} small bridges stop cut-out parts coming loose. Snap or sand them off afterwards.</small></span></label></div>`;
    h += probNotes(['ops', ...S.tools.map(t => t.id)].filter(k => k === 'ops' || problems().some(p => p[2] === k && p[0] === 'error')));
    return h;
  },
  function previewP() {
    const multi = S.results.length > 1;
    let h = `<div class="kick">Step 5 of 5</div><h2>Preview</h2><p class="lead">Press <b>Play</b> under the view and watch every cut. If it looks right, ${isDDCS() ? 'save it for the machine' : 'run it on the machine'}.</p>`;
    if (S.err) return h + note('error', esc(S.err));
    const block = problems().filter(x => x[0] === 'error');
    if (block.length) {
      const stepOf = k => k === 'ops' ? 3 : ['thick', 'bed', 'z'].includes(k) ? 1 : 2;
      h += block.map(([, t, k]) => note('error', `${esc(t)} <button type="button" class="link" data-go="${stepOf(k)}" style="min-height:0;padding:0">Fix in ${STEPS[stepOf(k)]}</button>`)).join('');
    }
    if (!S.results.length) return h + (block.length ? '' : note('info', 'Calculating…'));
    h += timeBlock();
    h += probNotes(['under']);
    for (const w of S.warnings) h += note(w.level === 'error' ? 'error' : w.level, esc(w.text));
    for (const t of S.skippedTools || []) h += note('warn', `${tLabel(t)} has nothing it can cut, so it has no file.`);
    if (!S.warnings.length) h += note('ok', 'Every cut can be made with the tools in this job.');
    if (multi) h += `<div class="sec"><span class="lab">Show</span><div class="pills"><button type="button" class="pill ${S.simSel === 'all' ? 'on' : ''}" data-simsel="all">All tools</button>${S.results.map(r => `<button type="button" class="pill ${S.simSel === r.tool.id ? 'on' : ''}" data-simsel="${r.tool.id}">${tLabel(r.tool)} · ${esc(toolShort(r.tool))}</button>`).join('')}</div></div>`;
    h += `<div class="sec"><span class="lab">${multi ? `${S.results.length} files, one per tool, in this order` : 'G-code'}</span><ol class="files">${S.results.map((r, i) => `<li><div><b>${tLabel(r.tool)} ${esc(toolDesc(r.tool))}</b><small>${fmtT(r.out.minutes)}${settings.spindleControl ? ` · ${fmt(r.job.rpm, 0)} rpm` : ` · router ${rpmTxt(r.job.rpm, false)}`}</small></div></li>`).join('')}</ol></div>`;
    if (isDDCS()) {
      if (multi) h += note('info', 'Between files: change the tool and <b>re-zero Z only</b>. Never re-zero X or Y.');
      h += `<button type="button" class="btn ghost" id="howTo" style="width:100%">How to run this on the ${esc(prof().label)}</button><p class="hint" style="margin:6px 0 16px">The ${esc(prof().label)} runs files from a USB stick: press <b>Save for USB stick</b> below${saveExtNow() === '.txt' ? '. Files save as .txt here: rename them to .nc before copying them to the stick' : ''}.</p>`;
    } else {
      if (multi) h += note('info', 'Between files: change the tool and <b>re-zero Z only</b>. Never re-zero X or Y. The machine page walks you through it.');
      h += `<button type="button" class="btn ghost" id="saveFiles" style="width:100%">Save G-code file${multi ? 's' : ''} instead…</button><p class="hint" style="margin:6px 0 16px">For Candle, UGS or gSender${saveExtNow() === '.txt' ? '. Saves as .txt, which they open directly' : ''}.</p>`;
    }
    h += `<details class="more" id="dDetails" ${S.open.dDetails ? 'open' : ''}><summary>Details</summary>
      <div class="sec" style="margin-top:8px"><label class="lab" for="fname">Job name</label><div class="num" style="max-width:none"><input id="fname" type="text" value="${esc(S.outName || defaultName())}" style="text-align:left;font-size:15px"><span>${saveExtNow()}</span></div></div>`;
    for (const [i, r] of S.results.entries()) {
      h += `<div class="sec"><span class="lab" style="overflow-wrap:anywhere">${esc(fileName(r, i))}</span><ol class="opt">${r.plan.groups.map((g, k) => `<li><span>${sw(g.type)}${OPINFO[g.type][0]} · shape ${g.shapeId + 1} · ${fmt(g.depth, 2)} mm${g.finish ? ' + finish' : ''}</span><b>${fmtT(r.out.perGroup[k])}</b></li>`).join('')}</ol>
        <table class="kv"><tr><td>Spindle / feed</td><td>${r.job.rpm.toLocaleString('en-GB')} rpm · ${r.job.feed} mm/min</td></tr><tr><td>Depth per pass</td><td>${fmt(r.job.stepdown, 2)} mm</td></tr></table>
        <div class="fbtn"><button type="button" class="btn ghost sm" data-save="${i}">Save this file</button><button type="button" class="btn ghost sm" data-copy="${i}">Copy G-code</button></div></div>`;
    }
    h += `<span class="lab">First lines of G-code</span><pre class="code">${esc(S.results[0].out.gcode.split('\n').slice(0, 60).join('\n') + '\n…')}</pre></details>`;
    return h;
  }
];
function timeBlock() {
  const T = totals(), parts = [['Cutting', T.cut, 'var(--c-out)'], ['Moving between cuts', T.rapid, 'var(--steel2)']];
  if (T.dwell) parts.push(['Spindle spin-up', T.dwell, 'var(--c-cham)']);
  const multi = S.results.length > 1;
  return `<div class="time"><small>Estimated machining time${multi ? `, ${S.results.length} files` : ''}</small><div class="big">${fmtT(T.minutes)}</div><div class="bar" aria-hidden="true">${parts.map(p => `<i style="width:${(p[1] / T.minutes * 100).toFixed(2)}%;background:${p[2]}"></i>`).join('')}</div><dl>${parts.map(p => `<dt><i style="background:${p[2]}"></i>${p[0]}</dt><dd>${fmtT(p[1])}</dd>`).join('')}</dl></div>
  <p class="hint" style="margin:-8px 0 18px">Allow extra time for setup${multi ? ' and each tool change' : ''}. Based on rapid ${fmt(settings.rapid, 0)} mm/min and acceleration ${fmt(settings.accel, 0)} mm/s²${(() => { const D = defaultsFor(settings.mid); return D.accel !== settings.accel || D.rapid !== settings.rapid ? ' from your Machine settings (not the defaults)' : ''; })()}.</p>`;
}
function feedsBlock(t, f, a) {
  const keys = FEEDKEYS.filter(([k]) => k !== 'stepover' || !isCone(t));
  let h = `<div class="sec" style="margin-top:8px">`;
  h += `<label class="minichk" style="margin:0 0 10px"><input type="checkbox" id="adv" ${settings.adv ? 'checked' : ''}> Let me change these values</label>`;
  if (!settings.adv) {
    h += `<table class="kv">${keys.map(([k, l, u, d]) => `<tr><td>${l}</td><td>${k === 'rpm' ? rpmTxt(f[k], false) : fmt(f[k], d) + ' ' + u}</td></tr>`).join('')}<tr><td>Entry</td><td>${t.ramp ? 'Ramp' : 'Plunge'}</td></tr></table>`;
    h += `<div class="hint" style="margin-top:-8px">Conservative values for ${esc(mat().name.toLowerCase())} on the ${esc(settings.machine)}.</div>`;
  } else {
    h += `<div class="box">${keys.map(([k, l, u, d]) => field('ov_' + k, l, `Auto: ${k === 'rpm' ? a[k].toLocaleString('en-GB') : fmt(a[k], d)} ${u}`, t.ov[k] > 0 ? t.ov[k] : a[k], u, 'min="0"')).join('')}
      <div class="field"><label>Entry move<small>Ramping is gentler on the tool</small></label><div class="pills"><button type="button" class="pill ${t.ramp ? 'on' : ''}" data-ramp="1">Ramp</button><button type="button" class="pill ${t.ramp ? '' : 'on'}" data-ramp="0">Plunge</button></div></div></div>`;
    h += `<button type="button" class="link" id="resetFeeds">Reset to recommended values</button>`;
    const chipNow = f.feed / Math.max(1, f.rpm * t.flutes);
    if (chipNow > a.chip * 1.6) h += note('warn', `Chip load is ${fx(chipNow, 3)} mm/tooth, well above the recommended ${fx(a.chip, 3)}. Risk of tool breakage.`);
    if (chipNow < a.chip * 0.4) h += note('warn', `Chip load is only ${fx(chipNow, 3)} mm/tooth. The tool may rub and overheat${S.material === 'acrylic' || S.material === 'hdpe' ? ', melting the plastic' : ''}.`);
    const capF = Math.min(settings.maxFeed, mat().maxF || settings.maxFeed);
    if (f.feed > capF) h += note('warn', `Feed is above the ${fmt(capF, 0)} mm/min limit set for ${mat().name.toLowerCase()} on the ${esc(settings.machine)}.`);
  }
  return h + `</div>`;
}
function checkItems() {
  const R = S.results.length ? S.results : usedTools().map(t => ({ tool: t, job: jobFor(t) }));
  const first = R[0];
  const multi = R.length > 1;
  const items = [
    ['hold', clampPlan().mode === 'none' ? (isMill() ? 'Stock is held in the vice or screwed to a fixture plate, with nothing in the path of the cutter.' : 'Stock is taped or screwed down, with all screws clear of the toolpaths.') : `Stock is clamped with ${clampText(clampPlan())} (orange on the drawing), each at least ${settings.clampClear} mm from any cut.`],
    ['tool', first ? `${multi ? 'First tool' : 'Installed tool'}: <b>${tLabel(first.tool)} ${esc(toolDesc(first.tool))}</b>, collet tightened.` : 'Tool installed and tightened.'],
    ['xy', `X/Y zero set at ${originText()}.`],
    ['z', 'Z zero set on the <b>top surface</b> of the stock.'],
    ['spindle', settings.spindleControl ? `Spindle starts automatically from the G-code (${R.map(r => `${tLabel(r.tool)} ${fmt(r.job.rpm, 0)} rpm`).join(', ') || 'speed in the file'}).` : `Router speed set by hand before each file (${R.map(r => `${tLabel(r.tool)} ${rpmTxt(r.job.rpm, false)}`).join(', ') || 'see file'}) and switched on.`],
    isMill() ? ['ppe', `Guard doors closed, eye protection worn, loose clothing and hair tied back${['alu', 'brass', 'steel'].includes(S.material) ? ', coolant or cutting fluid ready' : ''}.`]
      : ['ppe', `Extraction on, enclosure closed, eye and hearing protection worn${S.material === 'alu' ? ', air blast or coolant ready' : ''}.`],
    ['estop', 'Emergency stop located and within reach.']
  ];
  if (isMill() && throughCuts()) items.splice(1, 0, ['under', `Stock sits on <b>parallels or a sacrificial plate</b>: through-cuts go ${fmt(settings.through, 2)} mm below it and must not reach the table or vice.`]);
  if (multi) items.push(['tc', 'I will change the tool and <b>re-zero Z only</b> between files.']);
  if (settings.signoff) items.push(['tech', 'Setup checked by a workshop technician.']);
  return items;
}
function defaultName() { return (S.fileName || 'part').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '_' + S.material + '-' + fmt(S.thickness, 1) + 'mm'; }
function fileName(r, i) {
  const base = S.outName || defaultName(), t = r.tool;
  const tag = `T${tIndex(t) + 1}-${t.type}-${fmt(t.dia, 2)}mm`;
  return (S.results.length > 1 ? `${base}_${i + 1}of${S.results.length}_${tag}` : `${base}_${tag}`) + saveExtNow();
}

/* ================= render ================= */
function render() {
  S.maxStep = Math.max(S.maxStep, S.step);
  $('#steps').innerHTML = STEPS.map((n, i) => `<li class="${i < S.maxStep || (i < S.step) ? 'done' : ''}"><button type="button" data-go="${i}" class="${i === S.step ? 'on' : i <= S.maxStep ? 'done' : ''}" ${i <= S.maxStep && (S.shapes.length || i === 0) ? '' : 'disabled'} ${i === S.step ? 'aria-current="step"' : ''}><span class="n">${i < S.maxStep && i !== S.step ? '✓' : i + 1}</span><span class="lbl">${n}</span></button></li>`).join('');
  $('#panel').innerHTML = PANELS[S.step]();
  $('#back').style.visibility = S.step ? 'visible' : 'hidden';
  const nx = $('#next');
  nx.disabled = !canNext();
  nx.textContent = S.step === 4 ? (isDDCS() ? 'Save for USB stick' : 'Run on machine') : `Next: ${STEPS[S.step + 1]}`;
  $('#sim').hidden = S.step < 4;
  $('#vmode').hidden = S.step < 4;
  if (S.step < 4) { S.v3 = false; S.stock = false; }
  if (!(S.v3 && S.stock)) hideGL();
  $('#v2').classList.toggle('on', !S.v3); $('#v3').classList.toggle('on', S.v3 && !S.stock); $('#vstock').classList.toggle('on', S.v3 && !!S.stock);
  $('#zfit').textContent = S.v3 ? 'Reset' : 'Fit';
  $('#empty').style.display = S.shapes.length ? 'none' : 'grid';
  summary(); overlay(); draw();
  if (typeof guideRefresh === 'function') guideRefresh();
}
function summary() {
  if (!$('#sum')) return;
  const rows = [];
  if (S.shapes.length) {
    rows.push(['File', esc(S.fileName)], ['Part size', `${fmt(S.size[0])} × ${fmt(S.size[1])} mm`]);
    if (S.maxStep >= 1) rows.push(['Material', `${mat().name}, ${fmt(S.thickness, 2)} mm`], ['Cut depth', `${fmt(cutDepth(), 2)} mm`]);
    if (S.maxStep >= 2) S.tools.forEach((t, i) => rows.push([`T${i + 1}`, `${esc(toolShort(t))} · ${fmt(feeds(t).stepdown, 2)}/pass`]));
    if (S.results.length && !S.stale) { const T = totals(); rows.push(['Run time', '≈ ' + fmtT(T.minutes)], ['Cutting', fmtT(T.cut)]); if (S.results.length > 1) rows.push(['Files', String(S.results.length)]); }
  }
  $('#sum').innerHTML = rows.length ? rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('') : '<dt>No job yet</dt><dd></dd>';
}
function overlay() {
  let h = '';
  if (S.shapes.length) {
    h += `<div class="chip">Part <b>${fmt(S.size[0])} × ${fmt(S.size[1])} mm</b></div>`;
    if (S.step >= 1) h += `<div class="chip"><b>${esc(mat().name)}</b> ${fmt(S.thickness, 2)} mm</div>`;
    if (S.step >= 2) h += `<div class="chip">${S.tools.length > 1 ? `<b>${S.tools.length} tools</b>` : `Tool <b>${esc(toolShort(S.tools[0]))}</b>`}</div>`;
    if (S.v3) h += `<div class="chip">Drag to orbit · Shift-drag to pan · Scroll to zoom</div>`;
    if (S.v3 && S.stock) h += `<div class="chip"><b>Material view</b> · press Play to watch each pass</div>`;
  }
  $('#ovl').innerHTML = h;
}

/* ================= 2D viewport ================= */
const cv = $('#cv'), ctx = cv.getContext('2d');
let view = { s: 1, x: 0, y: 0, fitStep: -1 };
const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
function cssv(n) { probe.style.color = 'var(' + n + ')'; return getComputedStyle(probe).color; }
const dark = () => { const c = cssv('--vp').match(/\d+/g); return c && +c[0] < 80; };
function bounds() {
  if (!S.shapes.length) return [0, 0, 100, 100];
  const [ox, oy] = partOff();
  if (S.step === 0) return [Math.min(ox, 0), Math.min(oy, 0), ox + S.size[0], oy + S.size[1]];
  return stockRect();
}
function fitView() {
  const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  const b = bounds(), pad = W < 500 ? 30 : 60, top = 96, bot = 40;
  const s = Math.min((W - pad * 2) / Math.max(1, b[2] - b[0]), (H - top - bot) / Math.max(1, b[3] - b[1]));
  view.s = s; view.x = (W - (b[2] - b[0]) * s) / 2 - b[0] * s; view.y = top + (H - top - bot + (b[3] - b[1]) * s) / 2 + b[1] * s; view.fitStep = S.step;
}
const tx = (x, y) => [x * view.s + view.x, -y * view.s + view.y];
function pathOf(pts, closed, ox, oy) { const p = new Path2D(); pts.forEach((q, i) => { const [a, b] = tx(q[0] + ox, q[1] + oy); i ? p.lineTo(a, b) : p.moveTo(a, b); }); if (closed) p.closePath(); return p; }
function resize() { const d = window.devicePixelRatio || 1; cv.width = Math.round(cv.clientWidth * d); cv.height = Math.round(cv.clientHeight * d); ctx.setTransform(d, 0, 0, d, 0, 0); fitView(); fit3(); draw(); }
const ro = new ResizeObserver(resize); ro.observe(cv);
function simCol(t) { const m = MATERIALS.find(x => x.id === S.material); const a = hex(m.stock[0]), b = hex(m.stock[1]); const k = 0.35 + 0.65 * Math.min(1, t); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; }
function hex(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
const showSim = () => S.step >= 4 && S.results.length && !S.stale && SIM;
function simIndex() {
  const cum = SIM.cum, tNow = S.sim * SIM.total;
  let lo = 0, hi = cum.length; while (lo < hi) { const md = (lo + hi) >> 1; if (cum[md] <= tNow) lo = md + 1; else hi = md; }
  return S.sim >= 1 ? SIM.moves.length : lo;
}
function widthAt(t, z) { if (!isCone(t)) return t.dia; return Math.max(0.2, (t.type === 'chamfer' ? t.tipD : 0) + 2 * -Math.min(z, 0) * Math.tan(t.angle * Math.PI / 360)); }

function draw() {
  if (S.v3 && showSim()) return draw3();
  const W = cv.clientWidth, H = cv.clientHeight;
  ctx.clearRect(0, 0, W, H);
  if (view.fitStep !== S.step) fitView();
  const C = { grid: cssv('--grid'), grid2: cssv('--grid2'), ink: cssv('--ink'), mute: cssv('--mute'), cob: cssv('--cobt') };
  const step = view.s * 10 >= 8 ? 10 : 50, major = 50;
  const [gx0, gy0] = [(-view.x) / view.s, (view.y - H) / view.s], [gx1, gy1] = [(W - view.x) / view.s, view.y / view.s];
  ctx.lineWidth = 1;
  for (const [st, col] of [[step, C.grid], [major, C.grid2]]) {
    ctx.strokeStyle = col; ctx.beginPath();
    for (let x = Math.floor(gx0 / st) * st; x <= gx1; x += st) { const [a] = tx(x, 0); ctx.moveTo(Math.round(a) + .5, 0); ctx.lineTo(Math.round(a) + .5, H); }
    for (let y = Math.floor(gy0 / st) * st; y <= gy1; y += st) { const [, b] = tx(0, y); ctx.moveTo(0, Math.round(b) + .5); ctx.lineTo(W, Math.round(b) + .5); }
    ctx.stroke();
  }
  if (!S.shapes.length) return;
  const onStock = S.step >= 1, [ox, oy] = partOff();
  const m = MATERIALS.find(x => x.id === S.material);
  if (onStock) {
    const b = bounds(), [a1, b1] = tx(b[0], b[3]), [c1, d1] = tx(b[2], b[1]);
    ctx.fillStyle = dark() ? 'rgba(255,255,255,.07)' : m.stock[0]; ctx.globalAlpha = .9; ctx.fillRect(a1, b1, c1 - a1, d1 - b1); ctx.globalAlpha = 1;
    ctx.setLineDash([6, 4]); ctx.strokeStyle = C.mute; ctx.strokeRect(a1 + .5, b1 + .5, c1 - a1, d1 - b1); ctx.setLineDash([]);
    ctx.fillStyle = C.mute; ctx.font = '12px Inter, system-ui, sans-serif';
    ctx.fillText(`Material needed: at least ${fmt(b[2] - b[0], 0)} × ${fmt(b[3] - b[1], 0)} mm`, a1, b1 - 8);
    for (const c of clampBoxes()) {
      const [p1, q1] = tx(c.rect[0], c.rect[3]), [p2, q2] = tx(c.rect[2], c.rect[1]);
      ctx.fillStyle = 'rgba(245,158,11,.85)'; ctx.strokeStyle = '#b45309'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p1, q1, p2 - p1, q2 - q1, 3) : ctx.rect(p1, q1, p2 - p1, q2 - q1); ctx.fill(); ctx.stroke();
      const mx = (p1 + p2) / 2, my = (q1 + q2) / 2; ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.arc(mx, my, Math.max(2, Math.min(p2 - p1, q2 - q1) * 0.18), 0, 7); ctx.fill();
    }
  }
  {
    const [zx, zy] = tx(0, 0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#e4572e'; ctx.beginPath(); ctx.moveTo(zx, zy); ctx.lineTo(zx + 40, zy); ctx.stroke();
    ctx.strokeStyle = '#17914a'; ctx.beginPath(); ctx.moveTo(zx, zy); ctx.lineTo(zx, zy - 40); ctx.stroke();
    ctx.fillStyle = C.cob; ctx.beginPath(); ctx.arc(zx, zy, 5, 0, 7); ctx.fill();
    ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.fillStyle = '#e4572e'; ctx.fillText('X', zx + 44, zy + 4); ctx.fillStyle = '#17914a'; ctx.fillText('Y', zx - 4, zy - 46);
    ctx.fillStyle = C.ink; ctx.fillText('X0 Y0', zx + 8, zy + 20);
  }
  const sim = showSim(), SEL = S.step === 3 ? selIds() : new Set();
  const col = k => cssv(OPC[k]);
  for (const s of S.shapes) {
    const op = S.ops[s.id] || { type: 'none' }, p = pathOf(s.pts, s.closed, ox, oy);
    if (S.step === 3 && op.type === 'pocket') { ctx.fillStyle = col('pocket'); ctx.globalAlpha = .18; ctx.fill(p, 'evenodd'); ctx.globalAlpha = 1; }
    if (S.step === 3 && SEL.has(s.id)) { ctx.save(); ctx.strokeStyle = C.cob; ctx.globalAlpha = .22; ctx.lineWidth = 10; ctx.stroke(p); ctx.restore(); }
    ctx.setLineDash(S.step >= 3 && op.type === 'none' ? [5, 4] : []);
    ctx.strokeStyle = S.step === 3 ? col(op.type) : sim ? C.mute : C.ink;
    ctx.lineWidth = S.step === 3 ? (SEL.has(s.id) ? 2.5 : 1.8) : sim ? 1 : 1.5;
    ctx.stroke(p);
  }
  ctx.setLineDash([]);
  if (S.step === 3) {
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    for (const s of S.shapes) {
      const op = S.ops[s.id], t = toolById(op.tool);
      const [lx, ly] = tx(s.bb[0] + ox, s.bb[3] + oy), lbl = String(s.id + 1) + (S.tools.length > 1 && t && op.type !== 'none' ? ' · ' + tLabel(t) : ''), w = ctx.measureText(lbl).width + 8;
      ctx.fillStyle = col(op.type); ctx.fillRect(lx, ly - 17, w, 15); ctx.fillStyle = '#fff'; ctx.fillText(lbl, lx + 4, ly - 6);
    }
  }
  if (sim) drawSim(C);
}
function drawSim(C) {
  const mv = SIM.moves, n = simIndex();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let px = 0, py = 0, pz = settings.safeZ, cur = null, curZ = null, curT = null;
  const flush = () => { if (cur) { ctx.strokeStyle = simCol(-curZ / S.thickness >= 0.999 ? 1 : -curZ / S.thickness * 0.8); ctx.lineWidth = Math.max(1.2, widthAt(curT, curZ) * view.s); ctx.stroke(cur); cur = null; } };
  for (let i = 0; i < n; i++) {
    const m = mv[i], t = SIM.tool[i];
    if (i > 0 && SIM.tool[i - 1] !== t) { px = 0; py = 0; pz = settings.safeZ; flush(); }
    if (!m.rapid && (m.z < 0 || pz < 0)) {
      const z = Math.round(Math.min(m.z, 0) * 4) / 4;
      if (!cur || curZ !== z || curT !== t) { flush(); cur = new Path2D(); curZ = z; curT = t; const [a, b] = tx(px, py); cur.moveTo(a, b); }
      const [a, b] = tx(m.x, m.y); cur.lineTo(a, b);
    } else flush();
    px = m.x; py = m.y; pz = m.z;
  }
  flush();
  const rp = new Path2D(), ahead = new Path2D();
  px = 0; py = 0;
  for (let i = 0; i < mv.length; i++) {
    const m = mv[i];
    if (i > 0 && SIM.tool[i - 1] !== SIM.tool[i]) { px = 0; py = 0; }
    const [a, b] = tx(px, py), [c, d] = tx(m.x, m.y);
    if (m.rapid && (m.x !== px || m.y !== py)) { rp.moveTo(a, b); rp.lineTo(c, d); }
    else if (!m.rapid && i >= n && (m.x !== px || m.y !== py)) { ahead.moveTo(a, b); ahead.lineTo(c, d); }
    px = m.x; py = m.y;
  }
  ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.strokeStyle = C.mute; ctx.stroke(rp); ctx.setLineDash([]);
  ctx.strokeStyle = C.cob; ctx.globalAlpha = .75; ctx.lineWidth = 1.2; ctx.stroke(ahead); ctx.globalAlpha = 1;
  const k = Math.max(0, n - 1), m = mv[k];
  if (m && S.sim < 1) {
    const [a, b] = tx(m.x, m.y), rad = Math.max(5, widthAt(SIM.tool[k], m.z) * view.s / 2);
    ctx.fillStyle = m.z < 0 ? '#e4572e' : C.mute; ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc(a, b, rad, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  simLabel(m, k);
}
function simLabel(m, k) {
  const tNow = S.sim * SIM.total;
  const tl = SIM.tool[k] && S.results.length > 1 ? tLabel(SIM.tool[k]) + ' · ' : '';
  $('#simt').textContent = S.sim >= 1 || !m ? `Run time ≈ ${fmtT(SIM.total + SIM.dwell)}` : `${tl}${clock(tNow)} / ${clock(SIM.total)}  ·  Z${fx(m.z)}`;
}

/* ================= 3D viewport ================= */
const cam = { yaw: -0.55, el: 0.75, k: 1, px: 0, py: 0, zx: 1 };
function fit3() {
  if (!S.shapes.length) return;
  const W = cv.clientWidth, H = cv.clientHeight, b = bounds();
  const size = Math.max(b[2] - b[0], b[3] - b[1], S.thickness * 3);
  cam.k = Math.min(W, H - 120) / size * 0.85; cam.px = 0; cam.py = 20;
}
function proj3() {
  const W = cv.clientWidth, H = cv.clientHeight, b = bounds();
  const tx0 = (b[0] + b[2]) / 2, ty0 = (b[1] + b[3]) / 2, tz0 = -S.thickness / 2;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), ce = Math.cos(cam.el), se = Math.sin(cam.el);
  const D = Math.max(b[2] - b[0], b[3] - b[1]) * 3;
  return (x, y, z) => {
    const X = x - tx0, Y = y - ty0, Z = (z - tz0) * cam.zx;
    const x1 = X * cy - Y * sy, y1 = X * sy + Y * cy;
    const up = y1 * se + Z * ce, tw = Z * se - y1 * ce;
    const p = D / Math.max(D * 0.2, D - tw);
    return [W / 2 + cam.px + x1 * cam.k * p, H / 2 + cam.py - up * cam.k * p, tw];
  };
}
function draw3() {
  const W = cv.clientWidth, H = cv.clientHeight;
  ctx.clearRect(0, 0, W, H);
  if (S.stock && glOK()) return drawStock3();
  hideGL();
  const P = proj3(), b = bounds(), T = -S.thickness, [ox, oy] = partOff();
  const C = { ink: cssv('--ink'), mute: cssv('--mute'), cob: cssv('--cobt'), grid: cssv('--grid2') };
  const m = MATERIALS.find(x => x.id === S.material);
  const poly = (pts, fill, stroke, alpha = 1) => { ctx.beginPath(); pts.forEach((q, i) => { const [a, c] = P(...q); i ? ctx.lineTo(a, c) : ctx.moveTo(a, c); }); ctx.closePath(); ctx.globalAlpha = alpha; if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); } ctx.globalAlpha = 1; };
  // bed grid under the stock
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath();
  const g0 = Math.floor((b[0] - 20) / 10) * 10, g1 = Math.floor((b[1] - 20) / 10) * 10;
  for (let x = g0; x <= b[2] + 20; x += 10) { const [a1, b1] = P(x, g1, T), [a2, b2] = P(x, b[3] + 20, T); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); }
  for (let y = g1; y <= b[3] + 20; y += 10) { const [a1, b1] = P(g0, y, T), [a2, b2] = P(b[2] + 20, y, T); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); }
  ctx.globalAlpha = .6; ctx.stroke(); ctx.globalAlpha = 1;
  const corners = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  poly(corners.map(c => [c[0], c[1], T]), m.stock[0], C.mute, .35);
  // side faces
  for (let i = 0; i < 4; i++) { const a = corners[i], c = corners[(i + 1) % 4]; poly([[a[0], a[1], 0], [c[0], c[1], 0], [c[0], c[1], T], [a[0], a[1], T]], m.stock[0], null, .18); }
  // part outlines on top
  ctx.strokeStyle = C.mute; ctx.lineWidth = 1;
  for (const s of S.shapes) { ctx.beginPath(); s.pts.forEach((q, i) => { const [a, c] = P(q[0] + ox, q[1] + oy, 0); i ? ctx.lineTo(a, c) : ctx.moveTo(a, c); }); if (s.closed) ctx.closePath(); ctx.stroke(); }
  // toolpath
  const mv = SIM.moves, n = simIndex(), NB = 8, done = Array.from({ length: NB }, () => new Path2D()), ahead = new Path2D(), rp = new Path2D();
  let px = 0, py = 0, pz = settings.safeZ;
  for (let i = 0; i < mv.length; i++) {
    const q = mv[i];
    if (i > 0 && SIM.tool[i - 1] !== SIM.tool[i]) { px = 0; py = 0; pz = settings.safeZ; }
    const [a1, b1] = P(px, py, pz), [a2, b2] = P(q.x, q.y, q.z);
    if (q.rapid) { rp.moveTo(a1, b1); rp.lineTo(a2, b2); }
    else if (i < n) { const bi = Math.max(0, Math.min(NB - 1, Math.floor(-Math.min(q.z, pz) / (cutDepth() || 1) * NB))); done[bi].moveTo(a1, b1); done[bi].lineTo(a2, b2); }
    else { ahead.moveTo(a1, b1); ahead.lineTo(a2, b2); }
    px = q.x; py = q.y; pz = q.z;
  }
  ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.strokeStyle = C.mute; ctx.globalAlpha = .7; ctx.stroke(rp); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = C.cob; ctx.globalAlpha = .22; ctx.lineWidth = 1; ctx.stroke(ahead); ctx.globalAlpha = 1;
  ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  for (let i = 0; i < NB; i++) { const t = i / (NB - 1); ctx.strokeStyle = `rgb(${Math.round(245 + (18 - 245) * t)},${Math.round(158 + (64 - 158) * t)},${Math.round(11 + (224 - 11) * t)})`; ctx.stroke(done[i]); }
  // top outline of stock and the clamps standing on it
  poly(corners.map(c => [c[0], c[1], 0]), null, C.mute, .9);
  for (const c of clampBoxes()) {
    const [x0, y0, x1, y1] = c.rect, h = c.h / cam.zx * cam.zx;
    for (const f of [[[x0, y0, 0], [x1, y0, 0], [x1, y0, h], [x0, y0, h]], [[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], [[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]], [[x0, y0, 0], [x0, y1, 0], [x0, y1, h], [x0, y0, h]], [[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]]]) poly(f, '#f59e0b', '#b45309', .85);
  }
  // axes at work zero
  const [zx0, zy0] = P(0, 0, 0);
  for (const [v, c, l] of [[[25, 0, 0], '#e4572e', 'X'], [[0, 25, 0], '#17914a', 'Y'], [[0, 0, 25 / cam.zx], '#1240e0', 'Z']]) {
    const [a, c2] = P(...v); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(zx0, zy0); ctx.lineTo(a, c2); ctx.stroke(); ctx.fillStyle = c; ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.fillText(l, a + 4, c2 + 4);
  }
  // tool
  const k = Math.max(0, n - 1), q = mv[k];
  if (q && S.sim < 1) {
    const t = SIM.tool[k], r = widthAt(t, q.z) / 2, top = q.z + 25 / cam.zx;
    const [a1, b1] = P(q.x, q.y, q.z), [a2, b2] = P(q.x, q.y, top);
    ctx.strokeStyle = '#8d95a5'; ctx.lineWidth = Math.max(3, r * 2 * cam.k * 0.9); ctx.lineCap = 'butt'; ctx.globalAlpha = .75; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(a1, b1, 4, 0, 7); ctx.fill();
  }
  ctx.fillStyle = C.mute; ctx.font = '12px Inter, system-ui, sans-serif';
  if (W > 600) ctx.fillText(`Depth colour: top ▸ ${fmt(cutDepth(), 1)} mm${cam.zx > 1 ? ` · Z ×${cam.zx}` : ''}`, 14, H - 16);
  simLabel(q, k);
}

/* ================= material removal (height map + WebGL) =================
   makeStockSim(canvas) gives an independent simulated block of material drawn with WebGL into `canvas`.
   It is used by the Preview step and, with live tool positions, by the machine screen. */
function stockProfile(t, d, r) {
  if (t.type === 'bull') { const rr = Math.min(t.cr, r); return d <= r - rr ? 0 : rr - Math.sqrt(Math.max(0, rr * rr - (d - (r - rr)) ** 2)); }
  if (isCone(t)) { const tipR = t.type === 'chamfer' ? t.tipD / 2 : 0; return d <= tipR ? 0 : (d - tipR) / Math.tan(t.angle * Math.PI / 360); }
  return 0;
}
function blurHeights(H, nx, ny, r) {
  const T = new Float32Array(H.length), O = new Float32Array(H.length), w = 2 * r + 1;
  for (let j = 0; j < ny; j++) { const row = j * nx; for (let i = 0; i < nx; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += H[row + Math.min(nx - 1, Math.max(0, i + k))]; T[row + i] = sum / w; } }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { let sum = 0; for (let k = -r; k <= r; k++) sum += T[Math.min(ny - 1, Math.max(0, j + k)) * nx + i]; O[j * nx + i] = sum / w; }
  return O;
}
function makeStockSim(canvas, maxCells = 720) {
  const K = { H: null }, G = {};
  // (re)size the block: rect [x0, y0, x1, y1] in work coordinates, thickness T, bed below at T + through
  function ensure(rect, T, through) {
    const w = rect[2] - rect[0], h = rect[3] - rect[1];
    if (K.H && K.w === w && K.h === h && K.x0 === rect[0] && K.y0 === rect[1] && K.T === T && K.through === through) return false;
    const cell = Math.max(0.06, Math.max(w, h) / maxCells);
    Object.assign(K, { cell, w, h, x0: rect[0], y0: rect[1], T, through, nx: Math.ceil(w / cell) + 1, ny: Math.ceil(h / cell) + 1 });
    K.H = new Float32Array(K.nx * K.ny); K.dirty = true; K.geomDirty = true; K.sent = false; K.d0 = 0; K.d1 = K.ny - 1;
    return true;
  }
  function reset() { if (K.H) { K.H.fill(0); K.dirty = true; K.d0 = 0; K.d1 = K.ny - 1; } }
  // remove material along a straight move of tool t, in work coordinates
  function carve(t, ax, ay, az, bx, by, bz) {
    if (!K.H || (az >= 0 && bz >= 0)) return;
    ax -= K.x0; bx -= K.x0; ay -= K.y0; by -= K.y0;
    const r = t.dia / 2, c = K.cell, nx = K.nx, ny = K.ny, H = K.H, floor = -(K.T + 2);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + r) / c));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / c)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + r) / c));
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, rr = r + c * 0.5, r2 = rr * rr, rin = r - c * 0.5;
    for (let j = j0; j <= j1; j++) {
      const y = j * c;
      for (let i = i0; i <= i1; i++) {
        const x = i * c;
        let u = L2 > 1e-12 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = ax + dx * u - x, py = ay + dy * u - y, d2 = px * px + py * py;
        if (d2 > r2) continue;
        const d = Math.sqrt(d2);
        let z = (L2 <= 1e-12 ? Math.min(az, bz) : az + (bz - az) * u) + stockProfile(t, Math.min(d, r), r);
        if (z < floor) z = floor;
        const k = j * nx + i;
        // partial coverage at the rim gives smooth walls instead of a staircase
        if (d > rin) { const f = (d - rin) / c; z = z + (H[k] - z) * f; }
        if (z < H[k]) { H[k] = z; K.dirty = true; if (j < K.d0) K.d0 = j; if (j > K.d1) K.d1 = j; }
      }
    }
  }
  function glOK() {
    if (G.gl !== undefined) return !!G.gl;
    let gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: true }) || canvas.getContext('webgl', { antialias: true }); } catch (e) {}
    G.gl = gl;
    if (!gl) return false;
    G.u32 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? true : !!gl.getExtension('OES_element_index_uint');
    const vs = `attribute vec3 aPos; attribute vec3 aN;
      uniform vec3 uC; uniform vec4 uCam; uniform vec4 uView; uniform float uD;
      varying vec3 vN; varying float vZ; varying vec2 vXY;
      void main(){ vec3 p = vec3(aPos.xy - uC.xy, (aPos.z - uC.z) * uCam.w);
        float cy = cos(uCam.x), sy = sin(uCam.x), ce = cos(uCam.y), se = sin(uCam.y);
        float x1 = p.x * cy - p.y * sy, y1 = p.x * sy + p.y * cy;
        float up = y1 * se + p.z * ce, tw = p.z * se - y1 * ce;
        float w = max(uD * 0.2, uD - tw) / uD;
        gl_Position = vec4((uView.x * w + x1 * uCam.z) / (uView.z * 0.5), (-uView.y * w + up * uCam.z) / (uView.w * 0.5), (-tw / (4.0 * uD)) * w, w);
        vN = aN; vZ = aPos.z; vXY = aPos.xy; }`;
    const fs = `precision mediump float;
      uniform vec3 uTop; uniform vec3 uDeep; uniform float uT; uniform float uMode;
      varying vec3 vN; varying float vZ; varying vec2 vXY;
      void main(){
        vec3 n = normalize(vN);
        float l = 0.42 + 0.5 * max(dot(n, normalize(vec3(-0.35, -0.55, 0.8))), 0.0) + 0.18 * max(dot(n, normalize(vec3(0.6, 0.4, 0.5))), 0.0);
        if (uMode > 2.5) { gl_FragColor = vec4(vec3(0.96, 0.62, 0.04) * l, 1.0); return; }
        if (uMode > 1.5) { vec2 g = abs(fract(vXY / 10.0 - 0.5) - 0.5) * 10.0; float line = 1.0 - smoothstep(0.0, 0.25, min(g.x, g.y)); gl_FragColor = vec4(mix(vec3(0.80, 0.83, 0.88), vec3(0.62, 0.66, 0.74), line), 1.0); return; }
        if (uMode < 0.5 && vZ < -uT + 0.002) discard;
        float d = clamp(-vZ / uT, 0.0, 1.0);
        vec3 base = mix(uTop, uDeep, uMode > 0.5 ? 0.35 : d * 0.55);
        gl_FragColor = vec4(base * l, 1.0); }`;
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      G.p = p; G.aPos = gl.getAttribLocation(p, 'aPos'); G.aN = gl.getAttribLocation(p, 'aN');
      for (const u of ['uC', 'uCam', 'uView', 'uD', 'uTop', 'uDeep', 'uT', 'uMode']) G[u] = gl.getUniformLocation(p, u);
      G.pos = gl.createBuffer(); G.nrm = gl.createBuffer(); G.idx = gl.createBuffer(); G.xpos = gl.createBuffer(); G.xnrm = gl.createBuffer(); G.cpos = gl.createBuffer(); G.cnrm = gl.createBuffer();
    } catch (e) { console.error(e); G.gl = null; return false; }
    return true;
  }
  // Rebuild vertex positions and normals. After the first time only the rows that were cut since the last
  // upload (plus a margin for the smoothing) are recomputed and sent to the GPU.
  function upload(zx) {
    const gl = G.gl, nx = K.nx, ny = K.ny, c = K.cell, H = K.H;
    if (!K.posArr || K.posArr.length !== nx * ny * 3) { K.posArr = new Float32Array(nx * ny * 3); K.nArr = new Float32Array(nx * ny * 3); K.geomDirty = true; }
    const full = K.geomDirty || K.zxUp !== zx || !K.sent;
    const r0 = full ? 0 : Math.max(0, K.d0 - 3), r1 = full ? ny - 1 : Math.min(ny - 1, K.d1 + 3);
    K.d0 = Infinity; K.d1 = -Infinity;
    if (r1 < r0) { K.dirty = false; return; }
    const P = K.posArr, N = K.nArr;
    // normals come from a lightly blurred copy so curved walls shade smoothly
    const b0 = Math.max(0, r0 - 3), b1 = Math.min(ny - 1, r1 + 3), sub = H.subarray(b0 * nx, (b1 + 1) * nx);
    const B = blurHeights(sub, nx, b1 - b0 + 1, 2);
    for (let j = r0; j <= r1; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, q = k * 3, z = H[k], kb = k - b0 * nx;
      P[q] = K.x0 + Math.min(i * c, K.w); P[q + 1] = K.y0 + Math.min(j * c, K.h); P[q + 2] = z;
      const il = i > 0 ? 1 : 0, ir = i < nx - 1 ? 1 : 0, jd = j > 0 ? nx : 0, ju = j < ny - 1 ? nx : 0;
      const zl = B[kb - il], zr = B[kb + ir], zd = B[kb - jd], zu = B[kb + ju];
      const ny2 = (jd ? 1 : 0) + (ju ? 1 : 0) || 1;
      const ax = -(zr - zl) * zx / ((il + ir || 1) * c), ay = -(zu - zd) * zx / (ny2 * c);
      const len = Math.hypot(ax, ay, 1); N[q] = ax / len; N[q + 1] = ay / len; N[q + 2] = 1 / len;
    }
    if (full) {
      gl.bindBuffer(gl.ARRAY_BUFFER, G.pos); gl.bufferData(gl.ARRAY_BUFFER, P, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.nrm); gl.bufferData(gl.ARRAY_BUFFER, N, gl.DYNAMIC_DRAW);
      K.sent = true;
    } else {
      const o = r0 * nx * 3, e = (r1 + 1) * nx * 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.pos); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, P.subarray(o, e));
      gl.bindBuffer(gl.ARRAY_BUFFER, G.nrm); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, N.subarray(o, e));
    }
    if (K.geomDirty) {
      const cells = (nx - 1) * (ny - 1), I = G.u32 ? new Uint32Array(cells * 6) : new Uint16Array(cells * 6);
      let o = 0;
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if ((i + j) & 1) { I[o++] = a; I[o++] = b; I[o++] = e; I[o++] = a; I[o++] = e; I[o++] = d; } else { I[o++] = a; I[o++] = b; I[o++] = d; I[o++] = b; I[o++] = e; I[o++] = d; } }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); K.nIdx = o;
      // sides of the block and the bed below it
      const T = -K.T, w = K.w, h = K.h, bz = T - K.through - 0.8, pad = 25, X = [], NN = [];
      const quad = (pts, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { X.push(pts[k][0] + K.x0, pts[k][1] + K.y0, pts[k][2]); NN.push(...n); } };
      quad([[-pad, -pad, bz], [w + pad, -pad, bz], [w + pad, h + pad, bz], [-pad, h + pad, bz]], [0, 0, 1]);
      K.bedCount = 6;
      quad([[0, 0, 0], [w, 0, 0], [w, 0, T], [0, 0, T]], [0, -1, 0]);
      quad([[w, 0, 0], [w, h, 0], [w, h, T], [w, 0, T]], [1, 0, 0]);
      quad([[w, h, 0], [0, h, 0], [0, h, T], [w, h, T]], [0, 1, 0]);
      quad([[0, h, 0], [0, 0, 0], [0, 0, T], [0, h, T]], [-1, 0, 0]);
      K.xCount = X.length / 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.xpos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(X), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.xnrm); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(NN), gl.STATIC_DRAW);
      K.geomDirty = false;
    }
    K.dirty = false; K.zxUp = zx;
  }
  // clamps: boxes standing on the block, drawn in amber
  function setClamps(list) {
    const gl = G.gl, X = [], NN = [];
    for (const c of list || []) {
      const [x0, y0, x1, y1] = c.rect, z0 = 0, z1 = c.h || 8;
      const q = (pts, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { X.push(...pts[k]); NN.push(...n); } };
      q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
      q([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
      q([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
      q([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [0, 1, 0]);
      q([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0]);
    }
    G.cCount = X.length / 3;
    if (!G.cCount) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, G.cpos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(X), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.cnrm); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(NN), gl.STATIC_DRAW);
  }
  // v: { yaw, el, k, zx, px, py, W, H, center: [x, y, z], D, top: [r, g, b], deep: [r, g, b], clamps }
  function draw(v) {
    const gl = G.gl, dpr = window.devicePixelRatio || 1;
    canvas.style.visibility = 'visible';
    if (canvas.width !== Math.round(v.W * dpr) || canvas.height !== Math.round(v.H * dpr)) { canvas.width = Math.round(v.W * dpr); canvas.height = Math.round(v.H * dpr); }
    const now = performance.now();
    let changed = false;
    if (K.geomDirty || K.zxUp !== v.zx || (K.dirty && !(v.throttle && now - (K.upAt || 0) < v.throttle))) { upload(v.zx); K.upAt = now; changed = true; }
    const ck = JSON.stringify(v.clamps || []); if (ck !== G.ck) { G.ck = ck; setClamps(v.clamps); changed = true; }
    // the picture only needs redrawing when the block or the view changed (the canvas keeps its last frame)
    const vk = [v.yaw, v.el, v.k, v.zx, v.px, v.py, v.W, v.H, canvas.width, canvas.height, ...v.center, v.D, ...v.top].join(',');
    if (!changed && vk === G.vk) return;
    G.vk = vk;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(G.p);
    gl.uniform3f(G.uC, ...v.center);
    gl.uniform4f(G.uCam, v.yaw, v.el, v.k, v.zx);
    gl.uniform4f(G.uView, v.px, v.py, v.W, v.H);
    gl.uniform1f(G.uD, v.D);
    gl.uniform3f(G.uTop, ...v.top); gl.uniform3f(G.uDeep, ...v.deep); gl.uniform1f(G.uT, K.T);
    const attrib = (buf, loc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
    // bed, then block sides, then clamps, then the machined top surface
    attrib(G.xpos, G.aPos); attrib(G.xnrm, G.aN);
    gl.uniform1f(G.uMode, 2); gl.drawArrays(gl.TRIANGLES, 0, K.bedCount);
    gl.uniform1f(G.uMode, 1); gl.drawArrays(gl.TRIANGLES, K.bedCount, K.xCount - K.bedCount);
    if (G.cCount) { attrib(G.cpos, G.aPos); attrib(G.cnrm, G.aN); gl.uniform1f(G.uMode, 3); gl.drawArrays(gl.TRIANGLES, 0, G.cCount); }
    attrib(G.pos, G.aPos); attrib(G.nrm, G.aN);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx);
    gl.uniform1f(G.uMode, 0); gl.drawElements(gl.TRIANGLES, K.nIdx, G.u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  }
  const hide = () => { canvas.style.visibility = 'hidden'; };
  return { K, ensure, reset, carve, glOK, draw, hide };
}
const SS = makeStockSim(document.getElementById('gl'));
const STK = { upTo: 0 };
function stockReset() { STK.upTo = 0; SS.reset(); }
function stockEnsure() { if (!SIM) return false; if (SS.ensure(bounds(), S.thickness, settings.through)) STK.upTo = 0; return true; }
function stockAdvance(n) {
  if (!stockEnsure()) return;
  if (n < STK.upTo) { SS.reset(); STK.upTo = 0; }
  const mv = SIM.moves;
  for (let i = STK.upTo; i < n; i++) {
    const m = mv[i], p = i > 0 && SIM.tool[i - 1] === SIM.tool[i] ? mv[i - 1] : { x: 0, y: 0, z: settings.safeZ };
    if (!m.rapid || m.z < 0) SS.carve(SIM.tool[i], p.x, p.y, p.z, m.x, m.y, m.z);
  }
  STK.upTo = n;
}
const glOK = () => SS.glOK();
const hideGL = () => SS.hide();
const matCols = id => { const m = MATERIALS.find(x => x.id === id) || MATERIALS[0]; return [hex(m.stock[0]).map(v => v / 255), hex(m.stock[1]).map(v => v / 255)]; };
const clampBoxes = () => S.shapes.length ? clampPlan().pads.map(p => ({ rect: p.rect, h: 8 })) : [];
function drawStock3() {
  const W = cv.clientWidth, Hh = cv.clientHeight, n = simIndex();
  stockAdvance(n);
  const b = bounds(), [top, deep] = matCols(S.material);
  SS.draw({ yaw: cam.yaw, el: cam.el, k: cam.k, zx: cam.zx, px: cam.px, py: cam.py, W, H: Hh, center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, -S.thickness / 2], D: Math.max(b[2] - b[0], b[3] - b[1]) * 3, top, deep, clamps: clampBoxes() });
  // overlay: remaining path, axes and tool on the 2D canvas
  const P = proj3(), mv = SIM.moves, C = { mute: cssv('--mute'), cob: cssv('--cobt') };
  const ahead = new Path2D();
  let px = 0, py = 0, pz = settings.safeZ;
  for (let i = 0; i < mv.length; i++) {
    const q = mv[i];
    if (i > 0 && SIM.tool[i - 1] !== SIM.tool[i]) { px = 0; py = 0; pz = settings.safeZ; }
    if (i >= n && !q.rapid) { const [a1, b1] = P(px, py, pz), [a2, b2] = P(q.x, q.y, q.z); ahead.moveTo(a1, b1); ahead.lineTo(a2, b2); }
    px = q.x; py = q.y; pz = q.z;
  }
  ctx.strokeStyle = C.cob; ctx.globalAlpha = .35; ctx.lineWidth = 1; ctx.stroke(ahead); ctx.globalAlpha = 1;
  const [ox, oy] = P(0, 0, 0);
  for (const [v, col, l] of [[[25, 0, 0], '#e4572e', 'X'], [[0, 25, 0], '#17914a', 'Y'], [[0, 0, 25 / cam.zx], '#1240e0', 'Z']]) {
    const [a, c2] = P(...v); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(a, c2); ctx.stroke(); ctx.fillStyle = col; ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.fillText(l, a + 4, c2 + 4);
  }
  const k = Math.max(0, n - 1), q = mv[k];
  if (q && S.sim < 1) {
    const t = SIM.tool[k], r = t.dia / 2, top2 = q.z + 30 / cam.zx;
    const [a1, b1] = P(q.x, q.y, q.z), [a2, b2] = P(q.x, q.y, top2);
    ctx.strokeStyle = '#9aa3b5'; ctx.lineWidth = Math.max(3, r * 2 * cam.k * 0.9); ctx.lineCap = 'butt'; ctx.globalAlpha = .85; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(a1, b1, 4, 0, 7); ctx.fill();
  }
  simLabel(q, k);
}

/* ================= interaction ================= */
function worldAt(ev) { const rc = cv.getBoundingClientRect(), [ox, oy] = partOff(); return [(ev.clientX - rc.left - view.x) / view.s - ox, -(ev.clientY - rc.top - view.y) / view.s - oy]; }
function hitShape(p) {
  let best = null, bd = 8 / view.s;
  for (const s of S.shapes) for (let i = 0; i < s.pts.length - (s.closed ? 0 : 1); i++) {
    const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    if (d < bd) { bd = d; best = s; }
  }
  if (best) return best;
  let inner = null;
  for (const s of S.shapes) if (s.closed && CNC.inside(p, s.pts) && (!inner || s.area < inner.area)) inner = s;
  return inner;
}
let drag = null;
cv.addEventListener('contextmenu', e => { if (S.v3) e.preventDefault(); });
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, yaw: cam.yaw, el: cam.el, px: cam.px, py: cam.py, pan: e.shiftKey || e.button === 2, moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  if (S.v3) {
    if (drag.pan) { cam.px = drag.px + dx; cam.py = drag.py + dy; }
    else { cam.yaw = drag.yaw + dx * 0.008; cam.el = Math.max(0.05, Math.min(Math.PI / 2, drag.el + dy * 0.008)); }
  } else { view.x = drag.vx + dx; view.y = drag.vy + dy; }
  draw();
});
cv.addEventListener('pointerup', e => { const d = drag; drag = null; if (d && !d.moved && S.step === 3) { const s = hitShape(worldAt(e)); S.sel = s ? s.id : null; rerender(); const r = $('.crow.on'); if (r) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
function wheelFactor(e) {
  let dy = e.deltaY; if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= 100;
  return Math.max(0.6, Math.min(1.6, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015))));
}
cv.addEventListener('wheel', e => { e.preventDefault(); const f = wheelFactor(e); if (S.v3) { cam.k *= f; draw(); } else zoomAt(f, e.offsetX, e.offsetY); }, { passive: false });
function zoomAt(f, cx, cy) { view.x = cx - (cx - view.x) * f; view.y = cy - (cy - view.y) * f; view.s *= f; draw(); }
$('#zin').onclick = () => { if (S.v3) { cam.k *= 1.3; draw(); } else zoomAt(1.3, cv.clientWidth / 2, cv.clientHeight / 2); };
$('#zout').onclick = () => { if (S.v3) { cam.k /= 1.3; draw(); } else zoomAt(1 / 1.3, cv.clientWidth / 2, cv.clientHeight / 2); };
$('#zfit').onclick = () => { if (S.v3) { cam.yaw = -0.55; cam.el = 0.75; fit3(); } else fitView(); draw(); };
$('#v2').onclick = () => { S.v3 = false; S.stock = false; rerender(); };
$('#v3').onclick = () => { S.v3 = true; S.stock = false; fit3(); rerender(); };
$('#vz').onclick = () => { cam.zx = cam.zx >= 4 ? 1 : cam.zx * 2; $('#vz').textContent = 'Z ×' + cam.zx; draw(); };
$('#vstock').onclick = () => {
  if (!S.v3) { S.v3 = true; fit3(); }
  S.stock = !S.stock;
  if (S.stock && !glOK()) { S.stock = false; toast('Material view needs WebGL, which is not available here.'); }
  if (S.stock) { stockReset(); }
  rerender();
};
$('#vtop').onclick = () => { if (!S.v3) { S.v3 = true; fit3(); } cam.yaw = 0; cam.el = Math.PI / 2; render(); };

function go(step) {
  stopPlay();
  const was = S.step;
  S.step = step;
  if (step === 3) { ensureOps(); }
  if (step >= 4 && was < 4) { S.v3 = true; fit3(); }
  render();
  if (step >= 4) compute(render);
  $('#panel').scrollTop = 0;
}
$('#next').onclick = () => { if (!canNext()) return; if (S.step === 4) { if (isDDCS()) saveFlow(); else { setMode('machine'); queueFromJob(); } } else go(S.step + 1); };
$('#back').onclick = () => go(Math.max(0, S.step - 1));
$('#steps').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) go(+b.dataset.go); });

const panel = $('#panel');
function rerender() { const y = panel.scrollTop; render(); panel.scrollTop = y; }
function changed() { invalidate(); rerender(); if (S.step >= 4) compute(rerender); }
panel.addEventListener('toggle', e => { if (e.target.id) S.open[e.target.id] = e.target.open; }, true);
panel.addEventListener('click', e => {
  const row = e.target.closest('.crow');
  if (row && !e.target.closest('select,input,label,button')) { const g = cutGroups()[+row.dataset.grp]; S.sel = g.ids[0]; rerender(); return; }
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset, tool = curTool();
  if (d.go !== undefined) { go(+d.go); return; }
  if (t.id === 'pick') $('#file').click();
  else if (t.id === 'sample') loadText(SAMPLE, 'bracket-sample.dxf');
  else if (d.unit) { S.unit = d.unit; rebuildShapes(); invalidate(); fitView(); rerender(); }
  else if (d.mat) { S.material = d.mat; changed(); }
  else if (d.clamp) { settings.clampMode = d.clamp; saveSettings(); invalidate(); fitView(); rerender(); }
  else if (d.origin) { settings.originMode = d.origin; saveSettings(); invalidate(); fitView(); rerender(); }
  else if (d.tsel !== undefined) { S.cur = +d.tsel; rerender(); }
  else if (t.id === 'addTool') {
    const smallest = S.tools.filter(x => !isCone(x)).sort((a, b) => a.dia - b.dia)[0];
    const nt = mkTool('flat'); if (smallest) { nt.dia = smallest.dia > 3.175 ? 3.175 : Math.max(1, Math.round(smallest.dia / 2 * 100) / 100); nt.len = Math.max(6, smallest.len); }
    S.tools.push(nt); S.cur = S.tools.length - 1; ensureOps(); changed(); toast(`Added ${tLabel(nt)}. Set its type and size.`);
  }
  else if (t.id === 'delTool' && S.tools.length > 1) { const gone = curTool(); S.tools.splice(S.cur, 1); S.cur = Math.max(0, S.cur - 1); for (const o of Object.values(S.ops)) if (o.tool === gone.id) { o.tool = null; o.auto = true; } ensureOps(); changed(); }
  else if (d.cm) { tool.cm = d.cm; changed(); }
  else if (d.ttype) {
    if (tool.type !== d.ttype) {
      const fresh = mkTool(d.ttype); fresh.id = tool.id;
      if (!isCone(fresh) && !isCone(tool)) { fresh.dia = tool.dia; fresh.len = tool.len; fresh.flutes = tool.flutes; fresh.cm = tool.cm; }
      Object.assign(tool, fresh);
      for (const o of Object.values(S.ops)) if (o.tool === tool.id) o.auto = true;
      ensureOps();
    }
    changed();
  }
  else if (d.docstep) {
    const f = feeds(tool), st = f.stepdown < 0.5 ? 0.05 : f.stepdown < 2 ? 0.1 : 0.25;
    tool.doc = Math.max(0.05, Math.round((f.stepdown + st * +d.docstep) * 100) / 100); changed();
  }
  else if (t.id === 'docReset') { tool.doc = 0; changed(); }
  else if (d.ramp) { tool.ramp = d.ramp === '1'; changed(); }
  else if (t.id === 'resetFeeds') { tool.ov = {}; changed(); }
  else if (d.simsel) { S.simSel = d.simsel; buildSim(); S.sim = 1; $('#simr').value = 1000; rerender(); }
  else if (t.id === 'saveFiles') saveFlow();
  else if (t.id === 'howTo') howToRun();
  else if (d.save !== undefined) saveFlow(+d.save);
  else if (d.copy !== undefined) copyCode(+d.copy);
});
panel.addEventListener('change', e => {
  const t = e.target, v = parseFloat(t.value), tool = curTool();
  if (t.id === 'adv') { settings.adv = t.checked; saveSettings(); S.open.dFeeds = true; changed(); return; }
  const gs = t.dataset.gop ?? t.dataset.gtool ?? t.dataset.gdepth ?? t.dataset.gwidth;
  if (gs !== undefined) {
    const g = cutGroups()[+gs]; S.sel = g.ids[0];
    if (t.dataset.gop !== undefined) for (const id of g.ids) { const o = S.ops[id]; o.type = t.value; o.auto = true; if (t.value === 'pocket' && o.depth >= S.thickness) o.depth = Math.round(S.thickness / 2 * 10) / 10; }
    else if (t.dataset.gtool !== undefined) { if (t.value) for (const id of g.ids) { S.ops[id].tool = t.value; S.ops[id].auto = false; } }
    else if (!(v > 0)) { toast('Enter a number greater than zero.'); }
    else if (t.dataset.gdepth !== undefined) for (const id of g.ids) S.ops[id].depth = Math.min(v, cutDepth());
    else for (const id of g.ids) S.ops[id].width = v;
    ensureOps(); changed(); return;
  }
  if (t.id === 'fname') { S.outName = t.value.replace(/[\\/:*?"<>|]+/g, '').trim(); rerender(); return; }
  if (t.id === 'finOn') { S.finish.on = t.checked; if (t.checked) S.finish.leave = mat().leave; changed(); return; }
  if (t.id === 'tabsOn') { settings.tabsOn = t.checked; saveSettings(); changed(); return; }
  if (!(v >= 0) || (v === 0 && !['cr', 'tipD'].includes(t.id))) { toast('Enter a number greater than zero.'); rerender(); return; }
  if (t.id === 'thick') { S.thickness = v; for (const o of Object.values(S.ops)) if (o.type === 'pocket' && o.depth >= v) o.depth = Math.round(v / 2 * 10) / 10; }
  else if (['dia', 'len', 'cr', 'angle', 'tipD'].includes(t.id)) { tool[t.id] = v; if (t.id === 'dia') for (const o of Object.values(S.ops)) if (o.auto) o.tool = null; ensureOps(); }
  else if (t.id === 'flutes') tool.flutes = Math.max(1, Math.min(4, Math.round(v)));
  else if (t.id === 'doc') { const a = autoFeeds(tool).stepdown; tool.doc = Math.abs(v - a) < 1e-9 ? 0 : v; }
  else if (t.id.startsWith('ov_')) { const k = t.id.slice(3), a = autoFeeds(tool)[k]; tool.ov[k] = Math.abs(v - a) < 1e-9 ? 0 : v; }
  else if (t.id === 'finLeave') S.finish.leave = Math.min(v, 2);
  fitView(); changed();
});

/* files in */
document.addEventListener('dragover', e => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.add('over'); });
document.addEventListener('dragleave', e => { const d = $('#drop'); if (d && !e.relatedTarget) d.classList.remove('over'); });
document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) readFile(f); });
$('#file').addEventListener('change', e => { const f = e.target.files[0]; if (f) readFile(f); e.target.value = ''; });
function readFile(f) {
  if (!/\.dxf$/i.test(f.name)) { S.loadError = `"${f.name}" is not a DXF file. Export your drawing as DXF from your CAD package.`; S.step = 0; render(); return; }
  const rd = new FileReader();
  rd.onload = () => { stopPlay(); S.step = 0; loadText(String(rd.result), f.name); };
  rd.readAsText(f);
}

/* files out */
let dl;
const inClaude = () => { try { return !!(window.claude && typeof window.claude.use === 'function'); } catch (e) { return false; } };
const saveExtNow = () => inClaude() && !nativeBridge() ? '.txt' : '.nc';
async function getDl() { if (dl !== undefined) return dl; dl = null; if (inClaude()) { try { dl = await window.claude.use('downloads'); } catch (e) { dl = null; } } return dl; }
setTimeout(getDl, 0);
const fileList = () => S.results.map((r, i) => ({ filename: fileName(r, i), data: r.out.gcode }));
async function saveFiles(files) {
  if (nativeBridge()) {
    if (files.length > 1) {
      try { const r = await nativeCall({ action: 'saveMany', files }); toast(r === 'cancelled' ? 'Save cancelled.' : `Saved ${files.length} files.`); return; }
      catch (e) { /* older app build: fall back to one dialog per file */ }
    }
    for (const f of files) {
      try { const r = await nativeCall({ action: 'save', filename: f.filename, data: f.data }); if (r !== 'saved') { toast('Save cancelled.'); return; } }
      catch (e) { toast('Could not save: ' + (e && e.message || e)); return; }
    }
    toast(files.length > 1 ? `Saved ${files.length} files.` : 'G-code saved.'); return;
  }
  const d = await getDl();
  if (d) {
    for (const f of files) { try { await d.save({ filename: f.filename, data: f.data }); } catch (e) { toast(e && e.code === 'declined' ? 'Export cancelled.' : 'Export is unavailable here. Use Copy instead.'); return; } }
    toast(`Saved ${files.length} file${files.length > 1 ? 's' : ''}.`); return;
  }
  if (inClaude()) { toast('Export is unavailable here. Use Copy instead.'); return; }
  // Windows app (Edge) and Chrome: a real Save dialog, or a folder picker for several files
  if (window.isSecureContext && window.showSaveFilePicker && window.top === window) {
    try {
      const put = async (h, f) => { const w = await h.createWritable(); await w.write(f.data); await w.close(); };
      if (files.length > 1 && window.showDirectoryPicker) {
        const dir = await window.showDirectoryPicker({ id: 'gcode', mode: 'readwrite' });
        for (const f of files) await put(await dir.getFileHandle(f.filename, { create: true }), f);
        toast(`Saved ${files.length} files in ${dir.name}.`); return;
      }
      for (const f of files) await put(await window.showSaveFilePicker({ id: 'gcode', suggestedName: f.filename, types: [{ description: 'G-code', accept: { 'text/plain': ['.nc', '.gcode', '.txt'] } }] }), f);
      toast(files.length > 1 ? `Saved ${files.length} files.` : 'G-code saved.'); return;
    } catch (e) { if (e && e.name === 'AbortError') { toast('Save cancelled.'); return; } /* otherwise fall back to a download */ }
  }
  for (const [i, f] of files.entries()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([f.data], { type: 'text/plain' }));
    a.download = f.filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (i < files.length - 1) await new Promise(r => setTimeout(r, 400));
  }
  toast(`Saved ${files.length} file${files.length > 1 ? 's' : ''}.`);
}
const saveAll = () => saveFiles(fileList());
function throughCuts() { return Object.values(S.ops || {}).some(o => o && (o.type === 'outside' || o.type === 'inside')); }
// step-by-step instructions for machines that run files from their own controller (Warco DNC18 / DDCS Expert)
function howToRun(afterSave) {
  const R = S.results, files = fileList(), multi = R.length > 1, txt = saveExtNow() === '.txt';
  const fl = `<ul class="hf">${R.map((r, i) => `<li><b>${esc(files[i].filename)}</b><small>${multi ? `File ${i + 1}: ` : ''}${tLabel(r.tool)} ${esc(toolDesc(r.tool))}, ${fmt(r.job.rpm, 0)} rpm, about ${fmtT(r.out.minutes)}</small></li>`).join('')}</ul>`;
  const steps = [
    `${txt ? 'Rename each file to end in <b>.nc</b>, then copy' : 'Copy'} ${multi ? 'the files' : 'the file'} to a USB stick:${fl}`,
    'Switch the machine on and release the emergency stop. Home the machine if the controller asks.',
    `Hold the stock: ${clampPlan().mode === 'none' ? 'in the vice or on a fixture plate' : `${clampText(clampPlan())}, at least ${settings.clampClear} mm from any cut`}${throughCuts() ? ', raised on <b>parallels or a sacrificial plate</b> so through-cuts cannot reach the table' : ''}.`,
    `Fit ${multi ? 'the first tool, ' : ''}<b>${R[0] ? `${tLabel(R[0].tool)} ${esc(toolDesc(R[0].tool))}` : 'the tool'}</b> and tighten it.`,
    `Set <b>X and Y zero</b> at ${originText()} with an edge finder, and <b>Z zero</b> on the top surface of the stock (tool setter or paper method). Use work offset <b>G54</b>.`,
    `Put the USB stick in the controller and open ${multi ? 'file 1' : 'the file'} from it. Check its preview on the controller screen matches the one here.`,
    'Close the guard doors, stand at the controller with the emergency stop in reach, and press <b>Start</b>. The spindle starts by itself at the speed in the file.',
    multi ? 'When a file finishes: fit the next tool, <b>re-zero Z only</b> (never X or Y), open the next file and press Start.' : 'When it finishes the spindle stops and the table returns to X0 Y0. Wait for the spindle to stop before opening the doors.'
  ];
  modal(afterSave ? `Saved. Now run it on the ${esc(prof().label)}` : `Running on the ${esc(prof().label)}`, `<div class="howto"><ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol></div>`, [['Close', 'primary']]);
}
function switchMachine(id) {
  if (!MACHINES[id] || id === settings.mid) return;
  MSTORE.machines[settings.mid] = settings;
  const guide = settings.guideOn, ask = settings.guideAsk;
  MSTORE.active = id; settings = MSTORE.machines[id]; settings.guideOn = guide; settings.guideAsk = ask;
  saveSettings();
  if (!matsAvail().some(m => m.id === S.material)) S.material = 'wood';
  if (isDDCS() && S.mode === 'machine') setMode('job');
  applyMachineUI();
  invalidate(); if (S.doc && S.shapes.length) rebuildShapes(true); fitView(); render(); if (S.step >= 4) compute(render);
  toast(`Set up for the ${prof().label}. Speeds, feeds and limits now suit this machine.`);
}
function applyMachineUI() {
  const P = prof();
  if ($('#machPick')) $('#machPick').value = settings.mid;
  if ($('#brandCtl')) $('#brandCtl').textContent = P.ctl === 'GRBL' ? 'GRBL' : 'DNC18';
  if ($('#modeMachine')) $('#modeMachine').hidden = P.ctrl !== 'grbl';
  const sw = document.querySelector('.modesw'); if (sw) sw.hidden = P.ctrl !== 'grbl';
  document.body.classList.toggle('mill', P.kind === 'mill');
}
async function saveFlow(one) {
  if (!S.results.length) return;
  const items = checkItems(), all = () => items.every(([k]) => S.checks[k]);
  const go2 = async () => { await (one === undefined ? saveAll() : saveOne(one)); if (isDDCS() && one === undefined) howToRun(true); };
  if (all()) return go2();
  const n = one === undefined ? S.results.length : 1;
  const p = modal('Before you save', `<p class="hint" style="margin:0 0 4px">Tick each item. Do these at the machine before you press ${isDDCS() ? '<b>Start</b> on the controller' : 'Start in your sender'}.</p>${items.map(([k, t]) => `<label class="check"><input type="checkbox" data-check="${k}" ${S.checks[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}`, [['Cancel'], [n > 1 ? `Save ${n} files` : 'Save file', 'primary']]);
  const box = [...document.querySelectorAll('.modal')].pop(), btn = box.querySelector('[data-i="1"]');
  const upd = () => { btn.disabled = !all(); };
  box.addEventListener('change', e => { const k = e.target.dataset.check; if (k) { S.checks[k] = e.target.checked; upd(); } });
  upd();
  if (await p === 1) go2();
}
const saveOne = i => saveFiles([fileList()[i]]);
async function copyCode(i) {
  const g = S.results[i].out.gcode;
  if (nativeBridge()) { nativeCall({ action: 'copy', data: g }).then(() => toast('G-code copied to clipboard.')).catch(() => toast('Copy failed.')); return; }
  try { await navigator.clipboard.writeText(g); toast('G-code copied to clipboard.'); } catch (e) { toast('Clipboard blocked here. Use Save instead.'); }
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }

/* simulation playback */
let playing = null;
$('#simr').addEventListener('input', e => { S.sim = e.target.value / 1000; stopPlay(); draw(); });
$('#play').onclick = () => {
  if (playing) { stopPlay(); return; }
  if (!SIM) return;
  if (S.sim >= 1) S.sim = 0;
  const dur = Math.min(60000, Math.max(8000, SIM.moves.length * 4)), t0 = performance.now() - S.sim * dur;
  $('#play').textContent = 'Pause';
  const tick = now => { S.sim = Math.min(1, (now - t0) / dur); $('#simr').value = Math.round(S.sim * 1000); draw(); if (S.sim < 1) playing = requestAnimationFrame(tick); else stopPlay(); };
  playing = requestAnimationFrame(tick);
};
function stopPlay() { if (playing) cancelAnimationFrame(playing); playing = null; $('#play').textContent = 'Play'; }

/* machine settings */
const SETF = [
  ['Machine', [['machine', 'Machine name', 'text'], ['bedX', 'Travel X (mm)'], ['bedY', 'Travel Y (mm)'], ['bedZ', 'Travel Z (mm)'], ['maxFeed', 'Max feed (mm/min)'], ['maxPlunge', 'Max plunge (mm/min)'], ['rapid', 'Rapid rate, $110–$112 (mm/min)'], ['accel', 'Acceleration, $120–$122 (mm/s²)'], ['jd', 'Junction deviation, $11 (mm)']]],
  ['Spindle', [['spindleControl', 'Spindle controlled by G-code (M3/M5)', 'check'], ['minRpm', 'Minimum (rpm)'], ['maxRpm', 'Maximum (rpm)'], ['dial', 'Router dial speeds, positions 1, 2, 3... (rpm)', 'text'], ['spinup', 'Spin-up dwell (s)']]],
  ['Toolpaths', [['safeZ', 'Safe Z (mm)'], ['through', 'Break-through allowance (mm)'], ['margin', 'Recommended border around the part (mm)'], ['clampClear', 'Clamp clearance from the cutter (mm)'], ['clampPad', 'Clamp grip on the material (mm)'], ['conventional', 'Conventional milling (off = climb)', 'check'], ['joinTol', 'Join gaps below (mm)']]],
  ['Holding tabs', [['tabsOn', 'Add tabs to outside profiles', 'check'], ['tabCount', 'Tabs per part'], ['tabHeight', 'Height (mm)'], ['tabWidth', 'Width (mm)']]],
  ['Export', [['signoff', 'Require technician sign-off', 'check']]],
  ['Guidance', [['adv', 'Allow editing feeds and speeds', 'check'], ['guideOn', 'Show step-by-step guidance', 'check'], ['guideAsk', 'Ask about guidance when the app starts', 'check']]]
];
const MATCOLS = [['c3', 'Chip Ø3'], ['c6', 'Chip Ø6'], ['doc', 'Depth/pass mm'], ['depth', 'Max depth ×D'], ['so', 'Stepover ×D'], ['ramp', 'Ramp °'], ['maxF', 'Max feed'], ['maxP', 'Max plunge']];
function renderSettings() {
  const grbl = !isDDCS(), mill = isMill();
  const setf = SETF.map(([g, fs]) => [g, fs.filter(([k]) => !(mill && (k === 'dial' || k === 'spindleControl')) && !(!grbl && k === 'jd'))
    .map(([k, l, t]) => [k, grbl ? l : l.replace(/, \$1[0-9][0-9]?(–\$1[0-9][0-9])?/, ''), t])]);
  const D = defaultsFor(settings.mid), chg = k => typeof D[k] !== 'object' && String(settings[k]) !== String(D[k]);
  const nChg = setf.reduce((n, [, fs]) => n + fs.filter(([k]) => chg(k)).length, 0);
  let h = `<p style="margin:0 0 12px;color:var(--mute);font-size:13.5px">Settings for the <b>${esc(prof().label)}</b>. Each machine keeps its own; switch machines at the top of the window.${nChg ? ` <b style="color:var(--ink)">${nChg} setting${nChg > 1 ? 's differ' : ' differs'} from the default</b>, marked below.` : ''}</p>` + setf.map(([g, fs]) => `<fieldset><legend>${g}</legend><div class="grid2">${fs.map(([k, l, t]) => t === 'check' ? `<label style="flex-direction:row;align-items:center;gap:10px;font-weight:500"><input type="checkbox" data-set="${k}" ${settings[k] ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--cob)">${l}</label>` : `<label>${l}${chg(k) ? `<small class="chg">Changed · default ${esc(D[k])}</small>` : ''}<div class="num"><input data-set="${k}" type="${t || 'number'}" value="${esc(settings[k])}" ${t ? 'style="text-align:left"' : 'step="any"'} ${chg(k) ? 'class="chgd"' : ''}></div></label>`).join('')}</div></fieldset>`).join('');
  h += `<fieldset><legend>Material data</legend><p style="margin:0 0 10px;color:var(--mute);font-size:13.5px">Chip load per tooth at Ø3 and Ø6 mm (interpolated for other sizes), default depth per pass in mm (never more than the ×D limit or the cutting length), pocket stepover, ramp angle, and feed and plunge limits in mm/min. Defaults are deliberately conservative for the ${esc(prof().label)}${isMill() ? '. On this mill the spindle speed comes from each cutter\'s surface speed (HSS or carbide), up to the spindle maximum' : ''}.</p><div class="scroll"><table class="mt"><thead><tr><th>Material</th>${MATCOLS.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${settings.materials.map((m, i) => `<tr><td>${esc(MATERIALS.find(x => x.id === m.id).name)}</td>${MATCOLS.map(([k]) => `<td><input data-mt="${i}" data-k="${k}" type="number" step="any" value="${m[k]}"></td>`).join('')}</tr>`).join('')}</tbody></table></div></fieldset>`;
  h += `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><button type="button" class="btn ghost" id="resetSet">Restore defaults</button><span style="color:var(--mute);font-size:13.5px">${nativeBridge() ? 'Saved in the app.' : 'Saved in this browser only.'}</span></div>`;
  $('#setBody').innerHTML = h;
}
$('#openSettings').onclick = () => { renderSettings(); const d = $('#settings'); d.showModal ? d.showModal() : d.setAttribute('open', ''); };
$('#closeSettings').onclick = () => { const d = $('#settings'); d.close ? d.close() : d.removeAttribute('open'); };
$('#settings').addEventListener('close', () => { if (typeof setGuide === 'function' && !!settings.guideOn !== $('#guideBtn').classList.contains('on')) setGuide(!!settings.guideOn); invalidate(); if (S.doc && S.shapes.length) rebuildShapes(true); fitView(); render(); if (S.step >= 4) compute(render); });
$('#setBody').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.set) {
    const k = t.dataset.set;
    if (t.type === 'checkbox') settings[k] = t.checked;
    else if (t.type === 'text') settings[k] = t.value;
    else {
      const raw = parseFloat(t.value), v = sanitizeSetting(k, raw);
      if (v === null) { t.value = settings[k]; toast('Enter a number.'); return; }
      if (v !== raw) { const L = SET_LIMITS[k]; toast(`Must be between ${L[0]} and ${L[1]}. Set to ${v}.`); t.value = v; }
      settings[k] = v;
      if (k === 'minRpm' && settings.maxRpm < v) settings.maxRpm = v;
      if (k === 'maxRpm' && settings.minRpm > v) settings.minRpm = v;
    }
  }
  if (t.dataset.mt) { const v = parseFloat(t.value); if (v > 0) settings.materials[+t.dataset.mt][t.dataset.k] = v; }
  saveSettings();
});
$('#setBody').addEventListener('click', e => { if (e.target.id === 'resetSet') { const g = settings.guideOn; settings = defaultsFor(settings.mid); settings.guideOn = g; saveSettings(); renderSettings(); } });

const SAMPLE = /*__SAMPLE__*/'';
// read-only view for automated tests
window.__rrTest = { get settings() { return settings; }, S, autoFeeds, curTool: () => curTool() };
window.__rrOpen = (text, name) => { stopPlay(); S.step = 0; loadText(String(text), String(name)); };
/*__MACHINE__*/
/*__GUIDE__*/
$('#machPick').addEventListener('change', e => switchMachine(e.target.value));
{ // short machine names in the header on narrow screens
  const mq = window.matchMedia('(max-width:760px)');
  const lab = () => { for (const o of $('#machPick').options) o.textContent = mq.matches ? o.dataset.short : o.dataset.long; $('#modeJob').textContent = mq.matches ? 'Set up' : 'Set up job'; $('#modeMachine').textContent = mq.matches ? 'Run' : 'Run machine'; };
  lab(); mq.addEventListener ? mq.addEventListener('change', lab) : mq.addListener(lab);
}
applyMachineUI();
render();
}
