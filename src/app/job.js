/* The job being set up: machine, drawing, material, cuts, and the finished files. */
const STEPS = ['Machine', 'Drawing', 'Material', 'Cuts', 'Cutters', 'Preview', 'Save'];
const freshJob = () => ({ name: '', doc: null, unit: 'mm', fileUnit: null, turned: false, shapes: [], size: [0, 0], report: null, left: {}, hidden: 0, readError: '', cuts: {}, selected: 0 });
const J = Object.assign({ step: 0, reached: 0, machine: null, material: null, thickness: null, hold: null, zero: 'corner', plan: null, planning: false, saved: null }, freshJob());

const M = () => SETTINGS.machines[J.machine], kind = () => MACHINES[J.machine];
const materialInfo = () => MATERIALS.find(m => m.id === J.material);
const materialsFor = id => MATERIALS.filter(m => (SETTINGS.machines[id].materials[m.id] || {}).on);
const cutters = () => M().cutters.filter(c => c.on), hasVbit = () => cutters().some(c => c.type === 'vbit');
const cutterName = c => c.type === 'vbit' ? `${n1(c.angle)}° V-bit` : `${n1(c.dia, 3)} mm end mill`;
const zeroText = () => J.zero === 'centre' ? 'the centre of the part' : 'the front-left corner of the part';
const partOrigin = () => J.zero === 'centre' ? [-J.size[0] / 2, -J.size[1] / 2] : [0, 0];

/* ---- drawing ---- */
function openDrawing(text, name) {
  Object.assign(J, freshJob(), { name: String(name).replace(/\.dxf$/i, ''), reached: 1, plan: null, saved: null });
  try { J.doc = CORE.readDXF(text); J.fileUnit = J.doc.units; J.unit = J.doc.units || 'mm'; measure(); }
  catch (e) { J.doc = null; J.readError = e.message || 'The file could not be read.'; }
}
function measure() { // turn the drawing into shapes, with its bottom-left corner at 0, 0
  const r = CORE.toPaths(J.doc, J.unit);
  if (J.turned) for (const p of r.paths) for (let i = 0; i < p.xy.length; i += 2) { const x = p.xy[i]; p.xy[i] = -p.xy[i + 1]; p.xy[i + 1] = x; }
  const b = CORE.buildShapes(r.paths), box = b.shapes.reduce((q, s) => [Math.min(q[0], s.box[0]), Math.min(q[1], s.box[1]), Math.max(q[2], s.box[2]), Math.max(q[3], s.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  for (const s of b.shapes) { for (let i = 0; i < s.xy.length; i += 2) { s.xy[i] -= box[0]; s.xy[i + 1] -= box[1]; } s.box = [s.box[0] - box[0], s.box[1] - box[1], s.box[2] - box[0], s.box[3] - box[1]]; }
  Object.assign(J, { shapes: b.shapes, report: b.report, left: r.left, hidden: r.hidden, size: b.shapes.length ? [box[2] - box[0], box[3] - box[1]] : [0, 0], groups: null });
  J.cuts = {}; settleCuts();
}

/* ---- groups: identical shapes are listed and changed together ---- */
const isCircle = s => { const w = s.box[2] - s.box[0], h = s.box[3] - s.box[1]; return s.closed && Math.abs(w - h) < 0.03 && Math.abs(s.area - Math.PI * w * h / 4) < 0.02 * s.area; };
function groups() {
  if (J.groups) return J.groups;
  const m = new Map();
  for (const s of J.shapes) {
    const w = s.box[2] - s.box[0], h = s.box[3] - s.box[1], k = [s.closed, s.level, w.toFixed(1), h.toFixed(1), (s.closed ? s.area : s.length).toFixed(0), s.parent < 0 ? '' : (J.shapes[s.parent].area).toFixed(0)].join('|');
    if (!m.has(k)) m.set(k, { shape: s, ids: [], w, h }); m.get(k).ids.push(s.id);
  }
  J.groups = [...m.values()].sort((a, b) => a.shape.closed !== b.shape.closed ? (a.shape.closed ? -1 : 1) : a.shape.level - b.shape.level || b.shape.area - a.shape.area || b.shape.length - a.shape.length);
  J.groups.forEach((g, i) => { g.index = i; g.name = nameOf(g); });
  return J.groups;
}
function nameOf(g) {
  const s = g.shape;
  if (!s.closed) return `Line, ${n1(s.length, 0)} mm long`;
  if (isCircle(s)) return `Circle, ${n1(2 * Math.sqrt(s.area / Math.PI))} mm across`;
  return `${s.level ? 'Inner shape' : 'Outline'}, ${n1(g.w)} × ${n1(g.h)} mm`;
}
const groupOf = id => groups().find(g => g.ids.includes(id));

/* ---- cuts ---- */
const cutOf = g => J.cuts[g.ids[0]];
const parentCut = s => s.parent < 0 ? undefined : J.cuts[s.parent].type;
const cutChoices = s => Object.keys(CUTS).filter(k => { const c = CUTS[k], p = parentCut(s); return (s.closed || !c.closed) && (c.bit !== 'vbit' || hasVbit()) && (!c.inPocket || p === 'pocket' || p === 'vcarve'); });
const canChamfer = s => s.closed && hasVbit() && ['outside', 'inside', 'pocket'].includes(J.cuts[s.id].type) && parentCut(s) !== 'pocket' && parentCut(s) !== 'vcarve';
function usualDepth(type) { const t = J.thickness || 6; return type === 'pocket' ? Math.round(Math.min(t / 2, 5) * 10) / 10 : type === 'vcarve' ? Math.round(Math.min(t / 3, 2) * 10) / 10 : type === 'engrave' ? Math.round(Math.min(0.5, t / 4) * 100) / 100 : 0; }
/* Fill in a sensible cut for every shape the user has not decided on, and drop choices that no longer make sense. */
function settleCuts() {
  for (const s of J.shapes.slice().sort((a, b) => a.level - b.level)) {
    const c = J.cuts[s.id] = J.cuts[s.id] || { type: '', depth: 0, chamfer: 0, cutter: null, own: false };
    const usual = CORE.defaultCut(s, parentCut(s)), type = c.own && cutChoices(s).includes(c.type) ? c.type : usual;
    if (type !== c.type) { c.type = type; c.depth = 0; c.ownDepth = false; c.own = false; c.cutter = null; }
    if (CUTS[type].depth && !c.ownDepth) c.depth = usualDepth(type);
    if (c.chamfer && !canChamfer(s)) c.chamfer = 0;
    const tool = c.cutter && cutters().find(q => q.id === c.cutter); if (c.cutter && !(tool && suits(tool, type))) c.cutter = null;
  }
}
const suits = (c, type) => CUTS[type].bit === 'any' || CUTS[type].bit === c.type;
function setCut(g, change) { for (const id of g.ids) Object.assign(J.cuts[id], change); settleCuts(); }
const cutsThrough = () => J.shapes.some(s => ['outside', 'inside'].includes(J.cuts[s.id].type));

/* ---- material needed and how it is held ---- */
function layout() {
  const m = M(), [w, h] = J.size, [ox, oy] = partOrigin(), big = Math.max(0, ...cutters().filter(c => c.type === 'flat').map(c => c.dia));
  const edge = Math.max(m.margin, big + 2), grip = Math.max(edge, big + m.clampClear + m.clampPad), box = (x, y) => [ox - x, oy - y, ox + w + x, oy + h + y];
  if (J.hold === 'tape') return { rect: box(edge, edge), pads: [], side: '' };
  // clamps go on whichever pair of sides wastes less material; a vice always grips front and back
  const ends = J.hold !== 'vice' && (w + 2 * grip) * (h + 2 * edge) <= (w + 2 * edge) * (h + 2 * grip), rect = ends ? box(grip, edge) : box(edge, grip), [x0, y0, x1, y1] = rect, d = m.clampPad, pads = [];
  if (J.hold === 'vice') return { rect, pads: [[x0 - 6, y0 - 12, x1 + 6, y0], [x0 - 6, y1, x1 + 6, y1 + 12]], side: 'vice' };
  const spots = l => l >= 140 ? [0.2, 0.8] : l >= 70 ? [0.25, 0.75] : [0.5];
  if (ends) for (const f of spots(y1 - y0)) { const y = y0 + (y1 - y0) * f; pads.push([x0 - 8, y - 9, x0 + d, y + 9], [x1 - d, y - 9, x1 + 8, y + 9]); }
  else for (const f of spots(x1 - x0)) { const x = x0 + (x1 - x0) * f; pads.push([x - 9, y0 - 8, x + 9, y0 + d], [x - 9, y1 - d, x + 9, y1 + 8]); }
  return { rect, pads, side: ends ? 'ends' : 'sides' };
}
const stockSize = () => { const r = layout().rect; return [Math.ceil(r[2] - r[0] - 1e-6), Math.ceil(r[3] - r[1] - 1e-6)]; };
const holdText = () => { const l = layout(); return J.hold === 'vice' ? 'in the machine vice, gripped by the front and back edges, on parallels' : J.hold === 'tape' ? 'with double-sided tape, or screws in the waste well away from every cut' : `with ${l.pads.length} clamps, ${l.side === 'ends' ? 'at the left and right ends' : 'along the front and back edges'}`; };
const largestPart = id => { const m = SETTINGS.machines[id]; return [m.bedX - 2 * m.margin, m.bedY - 2 * m.margin]; };

/* ---- the plan: worked out in the background, always for the latest choices ---- */
let planner = null, plannerBusy = false, planId = 0, planKey = '';
function planInput() {
  const m = M(), info = materialInfo(), [w, h] = stockSize();
  return {
    shapes: J.shapes, cuts: J.cuts, cutters: cutters(), machine: Object.assign({ post: kind().post }, m, { photo: undefined, materials: undefined, cutters: undefined }), material: Object.assign({ vc: info.vc }, m.materials[J.material]),
    thickness: J.thickness, leave: m.finish === 'on' || (m.finish === 'auto' && info.finish) ? info.leave : 0, origin: partOrigin(), labels: Object.fromEntries(J.shapes.map(s => [s.id, groupOf(s.id).name])),
    cutNames: Object.assign({ chamfer: 'Chamfer' }, Object.fromEntries(Object.entries(CUTS).map(([k, c]) => [k, c.name]))),
    text: { version: APP_VERSION, part: J.name, machine: kind().name, material: info.name, stock: `${w} x ${h} mm`, zero: zeroText() }
  };
}
const workerBody = `
  onmessage = e => { const { id, job, rect, below } = e.data;
    try { const plan = CORE.planJob(job); postMessage({ id, plan });
      if (plan.files.length) postMessage({ id, shots: CORE.snapshots(rect, job.thickness, below, CORE.joinRuns(plan.files, job.machine.safeZ), 14) }); }
    catch (err) { postMessage({ id, error: String(err && err.message || err) }); } };`;
function startPlanner() {
  if (planner === false) return null; if (planner) return planner;
  try {
    const url = URL.createObjectURL(new Blob(['const CORE = (' + coreFactory + ')();' + workerBody], { type: 'text/javascript' }));
    planner = new Worker(url); planner.onmessage = e => { plannerBusy = !e.data.shots && !e.data.error && !!(e.data.plan && e.data.plan.files.length); receivePlan(e.data); };
    planner.onerror = () => { planner = false; planKey = ''; requestPlan(); };
  } catch (e) { planner = false; } // background work is not allowed here: do it on the page instead
  return planner || null;
}
function requestPlan() {
  if (!J.shapes.length || !J.material || !(J.thickness > 0) || problems(3).some(p => p.level === 'error' && !p.plan)) { J.plan = null; J.planning = false; planKey = ''; planId++; return; }
  const job = planInput(), rect = layout().rect, key = JSON.stringify([job.cuts, job.cutters, job.machine, job.material, job.thickness, job.leave, job.origin, rect, J.name, J.size, J.shapes.length, J.unit, J.turned]);
  if (key === planKey) return; planKey = key; J.plan = null; J.planning = true; J.saved = null; const id = ++planId, below = M().through;
  if (planner && plannerBusy) { planner.terminate(); planner = null; }
  const w = startPlanner(); if (w) { plannerBusy = true; w.postMessage({ id, job, rect, below }); return; }
  setTimeout(() => { if (id !== planId) return; try { receivePlan({ id, plan: CORE.planJob(job) }); } catch (e) { receivePlan({ id, error: e.message }); } }, 20);
}
function receivePlan(r) {
  if (r.id !== planId) return;
  if (r.shots) { if (J.plan) { J.plan.shots = r.shots; } return; }
  J.planning = false; J.plan = r.error ? { files: [], issues: [], pick: {}, error: r.error } : r.plan;
  J.plan.minutes = J.plan.files.reduce((a, f) => a + f.minutes, 0);
  refresh();
}
function fileName(f) {
  const part = J.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 24) || 'part';
  return `${part}_${f.index + 1}of${J.plan.files.length}_${f.cutter.type === 'vbit' ? 'V' + n1(f.cutter.angle, 0) : String(+f.cutter.dia.toFixed(2)).replace('.', 'p') + 'mm'}.nc`;
}

/* ---- what is wrong, in words. Errors stop the job moving past that step. ---- */
function problems(step) {
  const out = [], add = (level, text, more) => out.push(Object.assign({ level, text }, more));
  if (!J.machine) return out;
  const m = M(), [w, h] = J.size;
  if (step >= 1) {
    if (!J.doc) { add('error', 'Open a DXF drawing to carry on.', { quiet: true }); return out; }
    if (!J.shapes.length) { add('error', 'There are no lines in this drawing that can be cut.'); return out; }
    const [mw, mh] = largestPart(J.machine);
    if (w > mw || h > mh) {
      if (h <= mw && w <= mh) add('error', `The part is too long this way round. Turn it 90° to fit the ${kind().short}.`, { turn: true });
      else add('error', `The part is ${n1(w)} × ${n1(h)} mm. The ${kind().short} can cut up to ${mw} × ${mh} mm. Check the units, or make the drawing smaller.`);
    }
  }
  if (step >= 2) {
    if (!J.material) add('error', 'Choose the material.', { quiet: true });
    if (!(J.thickness > 0)) add('error', 'Measure the material and enter its thickness.', { quiet: true });
    else if (J.thickness > m.bedZ * 0.6) add('error', `${n1(J.thickness, 2)} mm is too thick for the ${kind().short}.`);
    if (!out.length && J.hold !== 'tape' && kind().holds.includes('tape')) { const [sw, sh] = stockSize(); if (sw > m.bedX || sh > m.bedY) add('warn', 'With clamps, the material is larger than the bed. Use tape or screws for this part.'); }
  }
  if (step >= 3 && !out.some(p => p.level === 'error')) {
    if (J.shapes.every(s => ['none', 'island'].includes(J.cuts[s.id].type))) add('error', 'Every shape is set to Skip. Choose a cut for at least one.');
    for (const g of groups()) {
      const c = cutOf(g); if (!CUTS[c.type].depth) continue;
      if (!(c.depth > 0)) add('error', 'Enter a depth.', { group: g.index });
      else if (c.depth >= J.thickness) add('error', `The depth must be less than the material (${n1(J.thickness, 2)} mm).${c.type === 'pocket' ? ' To go right through, choose Hole.' : ''}`, { group: g.index });
    }
    if (J.plan && J.plan.error) add('error', 'The toolpaths could not be worked out: ' + J.plan.error, { plan: true });
    const seen = new Set();
    for (const i of J.plan ? J.plan.issues : []) { const text = issueText(i), g = groupOf(i.shape).index, k = g + text; if (!seen.has(k)) { seen.add(k); add(i.level, text, { group: g, plan: true }); } }
  }
  return out;
}
function issueText(i) {
  const c = cutters().find(q => q.id === i.cutter), tool = c ? `the ${cutterName(c)}` : 'the cutter', other = i.other !== undefined ? groupOf(i.other).name.toLowerCase() : '', flat = cutters().filter(q => q.type === 'flat'), least = Math.min(...flat.map(q => q.dia));
  switch (i.code) {
    case 'small': return CUTS[J.cuts[i.shape].type].bit === 'vbit' ? 'Too small to V-carve with this V-bit.' : `Too small for ${tool}${c && c.dia <= least ? ', the smallest available' : ''}. Make it larger in the drawing, or choose Engrave or Skip.`;
    case 'narrow': return `Some parts are too narrow for ${tool} to reach. Up to ${n1(i.gap)} mm will be left uncut in the tightest corner.`;
    case 'close': return `Too close to the ${other}. ${tool[0].toUpperCase() + tool.slice(1)} needs a gap of at least ${n1(i.need, 2)} mm. Move them apart in the drawing.`;
    case 'cross': return `This crosses the ${other}. Outlines that are cut through must not overlap. Correct the drawing, or set one of them to Skip.`;
    case 'short': return `No cutter is long enough. This cut is ${n1(i.need)} mm deep. Use thinner material, or ask a technician.`;
    case 'none': return i.cut === 'chamfer' || i.cut === 'vcarve' ? 'This needs a V-bit, and none is set up for this machine. Ask a technician.' : 'No cutter is set up for this. Ask a technician.';
    case 'tabs': return 'Too small for holding tabs, so it will come loose. Stick it down with double-sided tape.';
    case 'depth': return `${tool[0].toUpperCase() + tool.slice(1)} can only cut ${n1(i.limit, 2)} mm deep, so the depth has been reduced.`;
    case 'bevel': return 'Too small to chamfer with this V-bit.';
    case 'bevelwidth': return `The chamfer has been reduced to ${n1(i.limit, 2)} mm, the widest ${tool} can cut.`;
    case 'lost': return `This is inside the ${other}, which is cut away as a pocket, so the engraving will disappear.`;
  }
  return i.code;
}
const stopsAt = step => problems(step).find(p => p.level === 'error');
