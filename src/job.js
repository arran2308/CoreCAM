/* ================= the student's job: drawing, material, cuts, cutters, toolpaths ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-GB', { maximumFractionDigits: d });
const fmtT = min => { const sec = Math.round(min * 60); if (sec < 60) return sec + ' s'; const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h} h ${m} min` : s && m < 10 ? `${m} min ${s} s` : `${m} min`; };
const UNITS = { mm: 1, cm: 10, in: 25.4 };
const UNIT_FROM_INS = { 1: 'in', 4: 'mm', 5: 'cm' };
const STEPS = ['Machine', 'Drawing', 'Material', 'Cuts', 'Cutters', 'Preview', 'Save'];

const S = {
  step: 0, maxStep: 0, mid: null, fileName: '', doc: null, unit: 'mm', unitFromFile: false, shapes: [], notes: [], skipped: {}, size: [0, 0], loadError: null,
  origin: 'bl', material: null, thickness: null, hold: 'clamps', ops: {}, sel: null, results: [], warnings: [], stale: true, checks: {}, err: null
};
const MS = () => SET.machines[S.mid];                 // technician settings for the chosen machine
const MD = () => MACHINES[S.mid];                     // fixed facts about it
const isMill = () => MD() && MD().kind === 'mill';
const mat = () => matFor(S.mid, S.material);
const cutDepth = () => (S.thickness || 0) + MS().through;
const lib = () => MS().cutters.filter(c => c.on);
const cutterById = id => MS().cutters.find(c => c.id === id);
const cutterName = c => c.type === 'vbit' ? `${fmt(c.angle, 0)}° V-bit` : `${fmt(c.dia, 3)} mm end mill`;
const cutterDesc = c => c.type === 'vbit' ? `${fmt(c.angle, 0)}° V-bit, ${fmt(c.dia, 3)} mm wide${c.tipD > 0 ? `, ${fmt(c.tipD, 2)} mm flat tip` : ''}` : `${fmt(c.dia, 3)} mm flat end mill, ${c.flutes} flute${c.flutes > 1 ? 's' : ''}, ${fmt(c.len, 1)} mm cutting length${isMill() ? `, ${c.cm === 'hss' ? 'HSS' : 'carbide'}` : ''}`;
const matsAvail = () => MATERIALS.filter(m => MS().materials[m.id] && MS().materials[m.id].on);

/* ---------- drawing ---------- */
function loadText(text, name) {
  S.fileName = String(name || 'part').replace(/\.dxf$/i, '');
  try {
    S.doc = CNC.parseDXF(text);
    S.unitFromFile = !!UNIT_FROM_INS[S.doc.insunits];
    S.unit = UNIT_FROM_INS[S.doc.insunits] || 'mm';
    rebuildShapes();
    // no units in the file and the drawing is tiny: it was almost certainly drawn in inches
    if (!S.unitFromFile && S.shapes.length && Math.max(...S.size) < 25) { S.unit = 'in'; rebuildShapes(); }
    S.loadError = null;
  } catch (e) { S.doc = null; S.shapes = []; S.size = [0, 0]; S.loadError = e.message || 'This file could not be read.'; }
  S.ops = {}; S.sel = null; S.checks = {}; S.maxStep = Math.min(S.maxStep, 1); invalidate(); ensureOps();
}
function rebuildShapes() {
  const fl = CNC.flatten(S.doc, UNITS[S.unit], 0.01);
  S.skipped = fl.skipped;
  const res = CNC.buildShapes(fl.paths, MS().joinTol, 1);
  S.notes = res.notes;
  const shapes = res.shapes;
  if (!shapes.length) { S.shapes = []; S.size = [0, 0]; return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) { x0 = Math.min(x0, s.bb[0]); y0 = Math.min(y0, s.bb[1]); x1 = Math.max(x1, s.bb[2]); y1 = Math.max(y1, s.bb[3]); }
  for (const s of shapes) { s.pts = s.pts.map(p => [p[0] - x0, p[1] - y0]); s.bb = CNC.bbox(s.pts); s.fit = {}; s.area = s.closed ? Math.abs(CNC.area(s.pts)) : 0; }
  S.shapes = shapes; S.size = [x1 - x0, y1 - y0]; GC.shapes = null;
}
function setUnit(u) { if (!S.doc || !UNITS[u]) return; S.unit = u; const old = S.ops; rebuildShapes(); S.ops = {}; for (const s of S.shapes) if (old[s.id]) S.ops[s.id] = old[s.id]; ensureOps(); invalidate(); }
// work origin (X0 Y0): bottom-left corner of the part, or its centre
const partOff = () => S.origin === 'center' ? [-S.size[0] / 2, -S.size[1] / 2] : [0, 0];
const originText = () => S.origin === 'center' ? 'the centre of the part' : 'the bottom-left (front-left) corner of the part';

/* ---------- identical shapes are shown and edited together ---------- */
let GC = { shapes: null, g: [] };
function cutGroups() {
  if (GC.shapes === S.shapes) return GC.g;
  const m = new Map();
  for (const s of S.shapes) {
    const w = s.bb[2] - s.bb[0], h = s.bb[3] - s.bb[1];
    const k = [s.closed ? 1 : 0, s.closed ? s.depth % 2 : 0, w.toFixed(2), h.toFixed(2), s.closed ? s.area.toFixed(0) : 0].join('|');
    if (!m.has(k)) m.set(k, { ids: [], s, w, h });
    m.get(k).ids.push(s.id);
  }
  const g = [...m.values()].sort((a, b) => (a.s.closed ? a.s.depth % 2 : 2) - (b.s.closed ? b.s.depth % 2 : 2) || b.w * b.h - a.w * a.h);
  g.forEach((x, i) => { x.i = i; });
  GC = { shapes: S.shapes, g };
  return g;
}
const groupOf = id => cutGroups().find(g => g.ids.includes(id));
const kindOf = s => !s.closed ? 'Line' : s.depth % 2 ? (s.w < 1e9 && Math.abs((s.bb[2] - s.bb[0]) - (s.bb[3] - s.bb[1])) < 0.02 && Math.abs(s.area - Math.PI * ((s.bb[2] - s.bb[0]) / 2) ** 2) < 0.02 * s.area ? 'Round hole' : 'Inner shape') : 'Outline';
const isCircle = s => s.closed && Math.abs((s.bb[2] - s.bb[0]) - (s.bb[3] - s.bb[1])) < 0.02 && Math.abs(s.area - Math.PI * ((s.bb[2] - s.bb[0]) / 2) ** 2) < 0.02 * s.area;
function groupLabel(g) {
  const s = g.s, n = g.ids.length;
  if (!s.closed) return `${n > 1 ? n + ' × ' : ''}line ${fmt(CNC.pathLen(s.pts, false), 0)} mm long`;
  if (isCircle(s)) return `${n > 1 ? n + ' × ' : ''}circle Ø${fmt(Math.sqrt(4 * s.area / Math.PI), 1)} mm`;
  return `${n > 1 ? n + ' × ' : ''}${s.depth % 2 ? 'inner shape' : 'outline'} ${fmt(g.w, 1)} × ${fmt(g.h, 1)} mm`;
}

/* ---------- cuts ---------- */
function defaultCut(s) { return !s.closed ? 'engrave' : s.depth % 2 ? 'inside' : 'outside'; }
const cutsFor = s => CUT_ORDER.filter(k => (s.closed || !CUTS[k].closed) && (CUTS[k].cutter !== 'vbit' || lib().some(c => c.type === 'vbit')));
function defaultDepth(type) {
  const T = S.thickness || 6;
  if (type === 'pocket') return Math.round(Math.min(T / 2, 5) * 10) / 10;
  if (type === 'engrave') return Math.min(0.5, T / 4);
  if (type === 'vcarve') return Math.round(Math.min(2, T / 2) * 10) / 10;
  return 0;
}
function ensureOps() {
  for (const s of S.shapes) {
    let o = S.ops[s.id];
    if (!o) o = S.ops[s.id] = { type: defaultCut(s), depth: defaultDepth(defaultCut(s)), width: 1, cutter: null };
    if (!cutsFor(s).includes(o.type)) { o.type = defaultCut(s); o.depth = defaultDepth(o.type); }
    if (o.cutter && (!cutterById(o.cutter) || !cutterById(o.cutter).on || !cutterSuits(cutterById(o.cutter), o.type))) o.cutter = null;
  }
}
function setGroupCut(g, type) {
  for (const id of g.ids) { const o = S.ops[id]; if (o.type !== type) { o.type = type; o.depth = defaultDepth(type); o.cutter = null; } }
  invalidate();
}
const cutterSuits = (c, type) => type === 'none' ? false : CUTS[type].cutter === 'any' || CUTS[type].cutter === c.type;

/* ---------- choosing cutters automatically ---------- */
// can a flat cutter get inside this closed shape at all?
function fits(s, c) { const k = c.dia.toFixed(3); if (!(k in s.fit)) s.fit[k] = CNC.offsetRegion([s.pts], -c.dia / 2).length > 0; return s.fit[k]; }
// Through cuts and pockets use the largest flat cutter that fits; if one cutter can do all of them it is used for
// all, so most jobs need only one. Engraving prefers a V-bit; V-carve and chamfer need one.
function autoCutters() {
  const flats = lib().filter(c => c.type === 'flat').sort((a, b) => b.dia - a.dia), vbits = lib().filter(c => c.type === 'vbit');
  const need = S.shapes.filter(s => ['outside', 'inside', 'pocket'].includes(S.ops[s.id].type));
  const longEnough = (c, s) => S.ops[s.id].type === 'pocket' ? c.len >= Math.min(S.ops[s.id].depth, cutDepth()) : c.len >= cutDepth();
  const okFor = (c, s) => (S.ops[s.id].type === 'outside' || fits(s, c)) && longEnough(c, s);
  const main = flats.find(c => need.every(s => okFor(c, s)));
  const pick = {};
  for (const s of S.shapes) {
    const o = S.ops[s.id];
    if (o.type === 'none') { pick[s.id] = null; continue; }
    if (o.cutter) { pick[s.id] = o.cutter; continue; }
    let c = null;
    if (o.type === 'outside' || o.type === 'inside' || o.type === 'pocket') c = main || flats.find(c => okFor(c, s)) || flats.find(c => o.type === 'outside' || fits(s, c));
    else if (o.type === 'engrave') c = vbits.slice().sort((a, b) => a.angle - b.angle)[0] || flats[flats.length - 1];
    else if (o.type === 'vcarve') c = vbits.slice().sort((a, b) => Math.abs(a.angle - 60) - Math.abs(b.angle - 60))[0];
    else if (o.type === 'chamfer') c = vbits.slice().sort((a, b) => Math.abs(a.angle - 90) - Math.abs(b.angle - 90))[0];
    pick[s.id] = c ? c.id : null;
  }
  return pick;
}

/* ---------- material, clamps and the size of stock needed ---------- */
function border() { const big = Math.max(0, ...Object.values(autoCutters()).filter(Boolean).map(id => cutterById(id).dia / 2)); return Math.max(MS().margin, big + 2); }
function clampPlan() {
  const ms = MS(), base = border(), [W, H] = S.size, [ox, oy] = partOff();
  if (S.hold === 'tape') return { mode: 'none', rect: [ox - base, oy - base, ox + W + base, oy + H + base], pads: [] };
  const need = Math.max(base, base + ms.clampClear + ms.clampPad - ms.margin);
  // a vice grips the front and back edges, which sit on parallels: keep every cut clear of both
  const mode = S.hold === 'vice' ? 'fb' : (W + 2 * need) * (H + 2 * base) <= (W + 2 * base) * (H + 2 * need) ? 'lr' : 'fb';
  const bx = mode === 'lr' ? need : base, by = mode === 'fb' ? need : base;
  const r = [ox - bx, oy - by, ox + W + bx, oy + H + by];
  const pads = [], wPad = 20, d = ms.clampPad;
  if (S.hold === 'vice') return { mode, rect: r, jaws: true, pads: [[r[0] - 6, r[1] - 8, r[2] + 6, r[1]], [r[0] - 6, r[3], r[2] + 6, r[3] + 8]] };
  const along = (a0, a1) => { const L = a1 - a0; return (L >= 140 ? [0.2, 0.8] : L >= 70 ? [0.25, 0.75] : [0.5]).map(f => a0 + L * f); };
  if (mode === 'lr') for (const y of along(r[1], r[3])) { pads.push([r[0], y - wPad / 2, r[0] + d, y + wPad / 2]); pads.push([r[2] - d, y - wPad / 2, r[2], y + wPad / 2]); }
  else for (const x of along(r[0], r[2])) { pads.push([x - wPad / 2, r[1], x + wPad / 2, r[1] + d]); pads.push([x - wPad / 2, r[3] - d, x + wPad / 2, r[3]]); }
  return { mode, rect: r, pads };
}
const stockSize = () => { const r = clampPlan().rect; return [r[2] - r[0], r[3] - r[1]]; };
function holdText() {
  const c = clampPlan();
  if (S.hold === 'vice') return 'in the machine vice, gripping the front and back edges, on parallels';
  if (c.mode === 'none') return 'with double-sided tape, or screws in the waste area well away from every cut';
  return `with ${c.pads.length} clamps on the ${c.mode === 'lr' ? 'left and right ends' : 'front and back edges'}, where the orange blocks are`;
}
const throughCuts = () => S.shapes.some(s => ['outside', 'inside'].includes((S.ops[s.id] || {}).type));

/* ---------- checks: errors stop the student moving on, warnings explain ---------- */
function problems(step = S.step) {
  const p = [], ms = MS();
  if (!S.mid) return p;
  if (step >= 1 && !S.doc) p.push(['error', 'nodoc', 'Open your DXF drawing to carry on.']);
  if (step >= 1 && S.doc && !S.shapes.length) p.push(['error', 'drawing', 'No lines or shapes were found that can be cut.']);
  if (step >= 1 && S.shapes.length) {
    const [w, h] = stockSize();
    if (Math.min(w, h) > Math.min(ms.bedX, ms.bedY) || Math.max(w, h) > Math.max(ms.bedX, ms.bedY)) p.push(['error', 'drawing', `The part needs ${fmt(w, 0)} × ${fmt(h, 0)} mm of material, but the ${MD().name} can only reach ${ms.bedX} × ${ms.bedY} mm. Check the units, or make the drawing smaller.`]);
    else if (w > ms.bedX || h > ms.bedY) p.push(['warn', 'drawing', `The part only fits if the material is turned round 90° on the machine. Ask a technician, or rotate the drawing.`]);
  }
  if (step >= 2) {
    if (!S.material) p.push(['error', 'material', 'Choose the material.']);
    if (!(S.thickness > 0)) p.push(['error', 'thick', 'Measure the material and type its thickness.']);
    else if (S.thickness > ms.bedZ * 0.6) p.push(['warn', 'thick', 'This is very thick for the machine. Check with a technician before cutting.']);
  }
  if (step >= 3 && S.shapes.length) {
    if (!S.shapes.some(s => S.ops[s.id].type !== 'none')) p.push(['error', 'cuts', 'Every shape is set to Skip: choose at least one cut.']);
    for (const g of cutGroups()) {
      const o = S.ops[g.ids[0]];
      if (CUTS[o.type].depth && !(o.depth > 0)) p.push(['error', 'g' + g.i, `${groupLabel(g)}: enter a depth.`]);
      if (o.type === 'pocket' && o.depth >= S.thickness) p.push(['error', 'g' + g.i, `${groupLabel(g)}: a pocket must be shallower than the material (${fmt(S.thickness, 2)} mm). To go through, choose Cut hole.`]);
      if (o.type === 'engrave' && o.depth > S.thickness / 2) p.push(['warn', 'g' + g.i, `${groupLabel(g)}: deep engraving. Is that what you meant?`]);
      if (o.type === 'chamfer' && !(o.width > 0)) p.push(['error', 'g' + g.i, `${groupLabel(g)}: enter a chamfer width.`]);
    }
  }
  if (step >= 4 && S.shapes.length && !p.some(x => x[0] === 'error')) {
    compute();
    const pick = autoCutters();
    for (const g of cutGroups()) {
      const o = S.ops[g.ids[0]], s = g.s; if (o.type === 'none') continue;
      const c = cutterById(pick[s.id]);
      if (!c) { p.push(['error', 'g' + g.i, `${groupLabel(g)}: the workshop has no ${CUTS[o.type].cutter === 'vbit' ? 'V-bit' : 'suitable cutter'} set up for ${CUTS[o.type].name.toLowerCase()}. Choose a different cut, or ask a technician.`]); continue; }
      if (c.type === 'flat' && (o.type === 'inside' || o.type === 'pocket') && !fits(s, c)) p.push(['error', 'g' + g.i, `${groupLabel(g)}: too small for any cutter the workshop has (the smallest is ${fmt(Math.min(...lib().filter(x => x.type === 'flat').map(x => x.dia)), 2)} mm). Make it bigger in your drawing, choose Engrave, or Skip it.`]);
      if (c.type === 'flat' && (o.type === 'outside' || o.type === 'inside') && c.len < cutDepth()) p.push(['error', 'g' + g.i, `${groupLabel(g)}: no cutter is long enough to cut through ${fmt(S.thickness, 2)} mm. Use thinner material, or ask a technician.`]);
    }
    if (isMill() && throughCuts()) p.push(['warn', 'under', `Through-cuts go ${fmt(MS().through, 2)} mm below the material. It must sit on parallels or a scrap plate so the cutter never reaches the vice or table.`]);
    for (const w of S.warnings || []) p.push([w.level === 'error' ? 'error' : 'warn', 'plan', w.text]);
  }
  return p;
}
const blocking = step => problems(step).filter(x => x[0] === 'error');

/* ---------- toolpaths and files ---------- */
const RANK = { engrave: 0, vcarve: 0, chamfer: 0, pocket: 1, inside: 2, outside: 3 };
function finishOn() { const f = MS().finish; return f === 'on' || (f === 'auto' && !!(MATERIALS.find(m => m.id === S.material) || {}).finish); }
function jobFor(c) {
  const f = feedsFor(S.mid, S.material, c), ms = MS(), [ox, oy] = partOff();
  return {
    bitType: c.type, toolD: c.dia, tipD: c.type === 'vbit' ? c.tipD : 0, angle: c.angle, thickness: S.thickness, through: ms.through,
    stepdown: f.stepdown, stepover: f.stepover, feed: f.feed, plungeFeed: f.plunge, rpm: f.rpm, rampAngle: f.ramp, ramp: true,
    tabs: { on: ms.tabCount > 0, count: ms.tabCount, height: Math.min(ms.tabHeight, S.thickness / 2), width: ms.tabWidth },
    finish: { on: finishOn() && c.type === 'flat', leave: mat().leave || 0.15 }, offsetX: ox, offsetY: oy, conventional: ms.conventional, f
  };
}
function invalidate() { S.stale = true; S.results = []; S.warnings = []; }
function compute() {
  if (!S.stale) return;
  S.err = null; S.warnings = [];
  try {
    ensureOps();
    const pick = autoCutters(), ms = MS(), byCutter = new Map();
    for (const s of S.shapes) { const id = pick[s.id]; if (!id || S.ops[s.id].type === 'none') continue; if (!byCutter.has(id)) byCutter.set(id, {}); byCutter.get(id)[s.id] = S.ops[s.id]; }
    const res = [];
    for (const [id, ops] of byCutter) {
      const c = cutterById(id), j = jobFor(c), plan = CNC.planToolpaths(S.shapes, ops, j);
      S.warnings.push(...plan.warnings);
      if (plan.groups.length) res.push({ cutter: c, plan, job: j, rank: Math.max(...plan.groups.map(g => RANK[g.type])) });
    }
    res.sort((a, b) => a.rank - b.rank || a.cutter.dia - b.cutter.dia);
    const m = mat(), [sw, sh] = stockSize();
    res.forEach((r, i) => {
      const j = r.job;
      const meta = [`Made with CoreCAM ${APP_VERSION}`, `File ${i + 1} of ${res.length}: ${cutterDesc(r.cutter)}`, `Part: ${S.fileName}`, `Machine: ${MD().name}`, `Material: ${m.name}, ${S.thickness} mm thick`,
        `Speed: ${speedText(S.mid, j.f)}. Feed ${j.feed} mm/min, plunge ${j.plungeFeed} mm/min, depth per pass ${j.stepdown} mm`,
        `Zero: X0 Y0 = ${originText()}. Z0 = top of the material. Material at least ${fmt(sw, 0)} x ${fmt(sh, 0)} mm`];
      if (res.length > 1) meta.push(i === 0 ? 'Keep the same X/Y zero for every file of this job' : 'Fit this cutter and set Z zero again on the top of the material. Do not change X or Y zero');
      r.out = CNC.generate(r.plan, j, { post: MD().post, safeZ: ms.safeZ, spindleControl: ms.spindleControl, spinupSec: ms.spinup, rapid: ms.rapid, accel: ms.accel, jd: ms.jd }, meta);
      r.index = i;
    });
    S.results = res; S.stale = false;
  } catch (e) { console.error(e); S.err = 'The toolpaths could not be worked out: ' + e.message; S.results = []; S.stale = false; }
}
const totals = () => S.results.reduce((a, r) => a + r.out.minutes, 0);
function safeName(s) { return String(s || 'part').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 24) || 'part'; }
function fileName(r) {
  const n = S.results.length, c = r.cutter;
  const tool = c.type === 'vbit' ? `V${fmt(c.angle, 0)}` : `${String(fmt(c.dia, 2)).replace('.', 'p')}mm`;
  return `${safeName(S.fileName)}_${r.index + 1}of${n}_${tool}${MD().ext}`;
}
const fileList = () => S.results.map(r => ({ filename: fileName(r), data: r.out.gcode }));
