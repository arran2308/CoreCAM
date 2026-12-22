// Engine tests. The G-code text is read back by a separate simulator (test/simulate.js) that shares no code with the
// engine, and the finished block is compared with the drawing: nothing extra cut, nothing left behind.
const fs = require('fs'), path = require('path'), CORE = require('../scripts/bundle-core.js').load(), { simulate, WORDS } = require('./simulate.js');
let failed = 0, passed = 0; const ok = (c, m) => { if (c) passed++; else { failed++; console.log('FAIL ' + m); } };
const TAU = Math.PI * 2, poly = pts => Float64Array.from(pts.flat());
const rect = (x, y, w, h) => ({ xy: poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), closed: true });
const circle = (x, y, r, n = 96) => ({ xy: poly(Array.from({ length: n }, (_, i) => [x + r * Math.cos(i * TAU / n), y + r * Math.sin(i * TAU / n)])), closed: true });
const star = (x, y, R, r, n = 5) => ({ xy: poly(Array.from({ length: 2 * n }, (_, i) => { const a = i * Math.PI / n, q = i & 1 ? r : R; return [x + q * Math.cos(a), y + q * Math.sin(a)]; })), closed: true });
const E5 = { id: 'e5', type: 'flat', dia: 5, flutes: 2, len: 15, cm: 'carbide' }, E3 = { id: 'e3', type: 'flat', dia: 3, flutes: 4, len: 12, cm: 'carbide' };
const V60 = { id: 'v60', type: 'vbit', dia: 6, angle: 60, tipD: 0, flutes: 2, len: 6, cm: 'carbide' }, V90 = { id: 'v90', type: 'vbit', dia: 10, angle: 90, tipD: 0, flutes: 2, len: 6, cm: 'hss' };
const MACHINES = {
  grbl: { post: 'grbl', safeZ: 5, through: 0.5, spindleControl: false, dial: [6500, 10000, 14000, 18000, 26000, 30000], minRpm: 6500, maxRpm: 30000, spinup: 4, maxFeed: 2000, maxPlunge: 400, rapid: 2000, accel: 20, jd: 0.01, tabCount: 4, tabWidth: 6, tabHeight: 2, conventional: true },
  ddcs: { post: 'ddcs', safeZ: 5, through: 0.5, spindleControl: true, dial: [], minRpm: 100, maxRpm: 4500, spinup: 3, maxFeed: 2000, maxPlunge: 300, rapid: 3000, accel: 150, jd: 0.01, tabCount: 4, tabWidth: 6, tabHeight: 2, conventional: true }
};
const WOOD = { c3: 0.035, c6: 0.07, doc: 1, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, vc: { hss: 300, carbide: 600 } };
const job = (paths, cuts, o = {}) => {
  const { shapes } = CORE.buildShapes(paths), full = {};
  shapes.slice().sort((a, b) => a.level - b.level).forEach(s => { const c = typeof cuts === 'function' ? cuts(s) : cuts[s.id]; full[s.id] = Object.assign({ type: CORE.defaultCut(s, s.parent < 0 ? undefined : full[s.parent].type), depth: 0.5, chamfer: 0, cutter: null }, c); });
  return Object.assign({ shapes, cuts: full, cutters: [E5, E3], machine: MACHINES[o.post || 'grbl'], material: WOOD, thickness: 6, leave: 0, origin: [0, 0], labels: {}, cutNames: { outside: 'Cut out', inside: 'Hole', pocket: 'Pocket', engrave: 'Engrave', vcarve: 'V-carve', chamfer: 'Chamfer' }, text: { version: 'test', part: 'test', machine: 'test', material: 'wood', stock: '-', zero: 'corner' } }, o);
};
const verify = (name, j) => { // plan, read the G-code back, compare with the drawing
  const r = CORE.planJob(j), errors = r.issues.filter(i => i.level === 'error');
  if (errors.length) return Object.assign(r, { errors });
  const v = simulate(r.files, j); for (const e of v.problems) ok(false, `${name}: ${e}`); if (!v.problems.length) passed++;
  return Object.assign(r, { errors, v });
};
const codes = r => r.issues.map(i => i.code).join();

// ---- every cut, both machines, with and without a finishing pass, corner and centre zero
for (const [post, leave, origin] of [['grbl', 0, [0, 0]], ['grbl', 0.2, [-40, -25]], ['ddcs', 0.2, [0, 0]], ['ddcs', 0, [-40, -25]]]) {
  const tag = `${post} finish ${leave} zero ${origin}`;
  const plate = [rect(0, 0, 80, 50), circle(15, 25, 4), circle(40, 25, 11), rect(58, 10, 14, 30)];
  const by = f => s => f[s.id] || {};
  verify('plate ' + tag, job(plate, {}, { post, leave, origin }));
  verify('pocket ' + tag, job(plate, { 2: { type: 'pocket', depth: 2.5 }, 3: { type: 'pocket', depth: 4 } }, { post, leave, origin }));
  verify('counterbore ' + tag, job([rect(0, 0, 60, 40), circle(30, 20, 9), circle(30, 20, 4)], { 1: { type: 'pocket', depth: 2 }, 2: { type: 'inside' } }, { post, leave, origin }));
  verify('raised letter ' + tag, job([rect(0, 0, 60, 40), rect(6, 6, 48, 28), circle(30, 20, 6)], { 1: { type: 'pocket', depth: 2 }, 2: { type: 'island' } }, { post, leave, origin }));
  verify('v-carve ' + tag, job([rect(0, 0, 60, 40), rect(10, 10, 40, 20), circle(30, 20, 4)], { 1: { type: 'vcarve', depth: 1.5 }, 2: { type: 'island' } }, { post, leave, origin, cutters: [E5, E3, V60, V90] }));
  verify('chamfer ' + tag, job(plate, { 0: { chamfer: 1 }, 2: { chamfer: 1.5 } }, { post, leave, origin, cutters: [E5, E3, V60, V90] }));
  verify('part in a hole ' + tag, job([rect(0, 0, 80, 80), circle(40, 40, 32), circle(40, 40, 20), circle(40, 40, 8)], {}, { post, leave, origin }));
}
// ---- cutter choice
{
  const dia = r => r.files.map(f => f.cutter.id).join();
  ok(dia(verify('large', job([rect(0, 0, 80, 50), rect(20, 15, 20, 20)], {}))) === 'e5', 'large features use the 5 mm cutter only');
  ok(dia(verify('small', job([rect(0, 0, 80, 50), rect(20, 15, 20, 20), rect(55, 20, 4, 4)], {}))) === 'e3', 'a 4 mm hole: the 3 mm cutter does the whole job');
  const notch = { xy: poly([[0, 0], [40, 0], [40, 30], [22, 30], [22, 15], [18, 15], [18, 30], [0, 30]]), closed: true };
  let r = verify('notch', job([notch], {})); ok(dia(r) === 'e3' && !r.issues.length, 'a 4 mm notch in an outline is cut with the 3 mm cutter');
  r = CORE.planJob(job([notch], { 0: { cutter: 'e5' } })); ok(codes(r) === 'narrow', 'a notch the chosen cutter cannot enter is reported: ' + codes(r));
  r = verify('close', job([rect(0, 0, 30, 20), rect(34, 0, 30, 20)], {})); ok(dia(r) === 'e3', 'parts 4 mm apart use the 3 mm cutter');
  r = CORE.planJob(job([rect(0, 0, 30, 20), rect(32, 0, 30, 20)], {})); ok(codes(r).includes('close') && !r.files.length, 'parts 2 mm apart are refused');
  r = CORE.planJob(job([rect(0, 0, 60, 40), rect(40, 10, 50, 20)], {})); ok(codes(r).includes('cross') && !r.files.length, 'crossing outlines are refused: ' + codes(r));
  r = CORE.planJob(job([rect(0, 0, 60, 40), circle(30, 20, 1)], {})); ok(codes(r) === 'small', 'a 2 mm hole is refused: ' + codes(r));
  r = CORE.planJob(job([rect(0, 0, 60, 40)], {}, { thickness: 18 })); ok(codes(r) === 'short', '18 mm material needs a longer cutter: ' + codes(r));
  r = CORE.planJob(job([rect(0, 0, 60, 40), circle(30, 20, 8)], { 1: { type: 'vcarve', depth: 1 } })); ok(codes(r) === 'none', 'V-carve without a V-bit is refused');
  r = verify('thin', job([rect(0, 0, 60, 40)], {}, { thickness: 1.5 })); ok(!r.errors.length, 'thin sheet');
  r = verify('disc', job([circle(0, 0, 4)], {})); ok(r.files[0].paths.length === 1, 'an 8 mm disc still gets tabs');
}
// ---- V-carve and chamfer sizes
{
  const T = Math.tan(Math.PI / 6);
  const thin = verify('thin stroke', job([rect(0, 0, 30, 1.2)], { 0: { type: 'vcarve', depth: 3 } }, { cutters: [V60] }));
  ok(Math.abs(-thin.v.lowest - 0.6 / T) < 0.12, `a 1.2 mm stroke is ${(-thin.v.lowest).toFixed(2)} mm deep (${(0.6 / T).toFixed(2)} at most)`);
  const wide = verify('wide', job([rect(0, 0, 30, 14)], { 0: { type: 'vcarve', depth: 2 } }, { cutters: [V60] }));
  const ridge = Math.max(...[[15, 7], [10, 6.95], [20, 7.05], [12, 5.5], [14.03, 6.4], [17.07, 8.1]].map(p => wide.v.height(p[0], p[1]))); ok(ridge < -1.8, `V-carve floor is flat: highest ridge ${(2 + ridge).toFixed(2)} mm`);
  const c = verify('bevel', job([rect(0, 0, 40, 30)], { 0: { chamfer: 1.5 } }, { cutters: [E5, V90] }));
  ok(Math.abs(c.v.height(0.75, 15) + 0.75) < 0.12 && c.v.height(1.8, 15) > -0.02 && c.files.length === 2 && c.files[1].cutter === E5, 'a 1.5 mm chamfer is 45 degrees and 1.5 mm wide, then the part is cut out');
}
// ---- order, speeds, words
{
  const r = verify('order', job([rect(0, 0, 80, 50), circle(20, 25, 6), rect(40, 10, 30, 30)], { 1: { type: 'inside' }, 2: { type: 'vcarve', depth: 1 } }, { cutters: [E5, V60] }));
  ok(r.files.map(f => f.cutter.id).join() === 'v60,e5', 'V-carving comes before cutting out');
  const g = r.files[1].gcode; ok(g.indexOf('(Hole') < g.indexOf('(Cut out') && g.indexOf('(Hole') > 0, 'holes before the outline');
  const f = CORE.feedsFor(MACHINES.grbl, WOOD, E5); ok(f.dial >= 1 && f.feed <= 1500 && f.stepdown === 1 && f.stepover === 2, `5 mm in wood on the router: ${JSON.stringify(f)}`);
}
// ---- offsets on awkward outlines: every point of the result is exactly the cutter radius from the line
{
  let seed = 7, worst = 0, count = 0, lost = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 400; k++) {
    const n = 5 + Math.floor(rnd() * 60), p = poly(Array.from({ length: n }, (_, i) => { const r = 12 + rnd() * (k % 3 ? 10 : 22), a = i / n * TAU; return [r * Math.cos(a), r * Math.sin(a)]; }));
    for (const d of [2.5, -1.5, -3.1]) { const o = CORE.offset([p], d); count++; if (!o.length) lost++; for (const l of o) for (let i = 0; i < l.length; i += 10) worst = Math.max(worst, Math.abs(CORE.distanceTo(p, true, l[i], l[i + 1]) - Math.abs(d))); }
  }
  ok(worst < 0.012 && !lost, `${count} random offsets: worst error ${worst.toFixed(4)} mm, ${lost} lost`);
}
// ---- drawings
{
  const read = f => { const d = CORE.readDXF(fs.readFileSync(f, 'utf8')); return { d, ...CORE.toPaths(d, d.units || 'mm') }; };
  const files = ['samples', 'test/fuzz'].flatMap(d => fs.readdirSync(path.join(__dirname, '..', d)).map(f => path.join(__dirname, '..', d, f)));
  for (const f of files) for (const mode of ['cut', 'pocket']) {
    const name = path.basename(f) + ' ' + mode; let p; try { p = read(f); } catch (e) { ok(/empty|not a DXF|No drawing/.test(e.message), name + ': ' + e.message); continue; }
    if (!p.paths.length) { passed++; continue; }
    const r = verify(name, job(p.paths, s => mode === 'pocket' && s.closed && s.level % 2 ? { type: 'pocket', depth: 2 } : {}, { leave: mode === 'cut' ? 0.2 : 0 }));
    if (r.errors.length) console.log(`     ${name}: refused, ${codes(r)}`);
  }
  const ent = s => CORE.toPaths(CORE.readDXF('0\nSECTION\n2\nTABLES\n0\nTABLE\n0\nLAYER\n2\nOFF\n62\n-3\n70\n0\n0\nLAYER\n2\nICE\n62\n3\n70\n1\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nB\n10\n0\n20\n0\n0\nCIRCLE\n8\n0\n10\n5\n20\n0\n40\n1\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n' + s + '0\nENDSEC\n0\nEOF\n'), 'mm');
  const line = l => `0\nLINE\n8\n${l}\n10\n0\n20\n0\n11\n10\n21\n0\n`;
  let r = ent(line('0') + line('OFF') + line('ICE')); ok(r.paths.length === 1 && r.hidden === 2, 'lines on hidden and frozen layers are left out');
  r = ent('0\nELLIPSE\n8\n0\n10\n10\n20\n20\n11\n5\n21\n0\n40\n0.5\n41\n0\n42\n1.5707963\n210\n0\n220\n0\n230\n-1\n'); const e = r.paths[0].xy; ok(Math.abs(e[0] - 15) < 1e-6 && Math.abs(e[e.length - 1] - 17.5) < 1e-3, 'an ellipse arc drawn from behind stays in place');
  r = ent('0\nINSERT\n8\n0\n2\nB\n10\n100\n20\n50\n41\n2\n42\n2\n50\n90\n'); const b = CORE.bounds(r.paths[0].xy); ok(Math.abs((b[0] + b[2]) / 2 - 100) < 0.01 && Math.abs((b[1] + b[3]) / 2 - 60) < 0.01 && Math.abs(b[2] - b[0] - 4) < 0.02, 'a scaled, turned block lands in the right place');
}
console.log(failed ? `${failed} FAILED, ${passed} passed` : `ALL PASS (${passed} checks)`); process.exitCode = failed ? 1 : 0;
module.exports = { WORDS };
