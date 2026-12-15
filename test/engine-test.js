// Engine tests: same output as the proven engine for every existing cut type, V-carve geometry,
// and every program readable by a GRBL parser with only the words each controller accepts.
const CNC = require('../src/engine.js');
const OLD = require('/home/claude/rr/core.js');
const G = require('./grbl-sim.js');
const fs = require('fs'), crypto = require('crypto');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const h = s => crypto.createHash('md5').update(s).digest('hex').slice(0, 10);
const load = (E, f) => { const doc = E.parseDXF(fs.readFileSync(f, 'utf8')); return E.buildShapes(E.flatten(doc, 1, 0.01).paths, 0.1, 1).shapes; };
const job = (o = {}) => Object.assign({ bitType: 'flat', toolD: 3.175, thickness: 6, through: 0.5, stepdown: 1, stepover: 1.2, tabs: { on: true, count: 4, height: 2, width: 6 }, feed: 1200, plungeFeed: 300, rpm: 18000, offsetX: 0, offsetY: 0, rampAngle: 5, finish: { on: false } }, o);
const M = { safeZ: 5, rapid: 2000, accel: 20, jd: 0.01 };

// 1. parity with the previous engine for the cut types it already had
const files = ['bracket-sample.dxf', 'keyring-sample.dxf'].map(f => __dirname + '/../samples/' + f).concat(fs.readdirSync(__dirname + '/fuzz').filter(f => f.endsWith('.dxf')).map(f => __dirname + '/fuzz/' + f));
let same = 0, total = 0;
for (const f of files) {
  let shapesN, shapesO; try { shapesN = load(CNC, f); shapesO = load(OLD, f); } catch (e) { continue; }
  for (const mode of ['profile', 'pocket', 'engrave', 'chamfer']) {
    const mk = shapes => { const ops = {}; for (const s of shapes) ops[s.id] = mode === 'engrave' || !s.closed ? { type: 'engrave', depth: 0.5 } : mode === 'pocket' ? { type: 'pocket', depth: 2 } : mode === 'chamfer' ? { type: 'chamfer', width: 1 } : { type: s.depth % 2 ? 'inside' : 'outside' }; return ops; };
    const j = mode === 'chamfer' ? job({ bitType: 'vbit', toolD: 6, angle: 90, tipD: 0 }) : job({ finish: { on: mode === 'profile', leave: 0.2 } });
    const a = CNC.generate(CNC.planToolpaths(shapesN, mk(shapesN), j), j, M, ['t']).gcode;
    const b = OLD.generate(OLD.planToolpaths(shapesO, mk(shapesO), j), j, M, ['t']).gcode;
    total++; if (h(a) === h(b)) same++; else console.log('  differs:', f.split('/').pop(), mode);
  }
}
ok(same === total && total > 30, `identical G-code to the proven engine: ${same} of ${total} drawing/cut combinations`);

// 2. V-carve: a 30 x 12 mm bar with a 10 x 4 mm hole (like a letter), 60 degree pointed V-bit, 2 mm max depth
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const outer = { id: 0, pts: rect(0, 0, 30, 12), closed: true, depth: 0, parentId: null, bb: [0, 0, 30, 12] };
const hole = { id: 1, pts: rect(10, 4, 20, 8), closed: true, depth: 1, parentId: 0, bb: [10, 4, 20, 8] };
const vj = job({ bitType: 'vbit', toolD: 6, angle: 60, tipD: 0, stepdown: 0.8, thickness: 6 });
const plan = CNC.planToolpaths([outer, hole], { 0: { type: 'vcarve', depth: 2 }, 1: { type: 'none' } }, vj);
const g = plan.groups[0];
ok(g && g.type === 'vcarve' && g.vrings.length > 5, `V-carve planned: ${g ? g.vrings.length : 0} rings`);
const tan30 = Math.tan(Math.PI / 6);
ok(g.vrings.every(r => r.z <= 2 + 1e-9), 'no ring deeper than the 2 mm limit');
// ring depth matches its inset: the cone just reaches the outline
const dist = (p, poly) => { let m = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let u = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; u = Math.max(0, Math.min(1, u)); m = Math.min(m, Math.hypot(a[0] + dx * u - p[0], a[1] + dy * u - p[1])); } return m; };
const slope = g.vrings.filter(r => r.z < 2 - 1e-6).flatMap(r => r.loops.map(L => ({ z: r.z, d: Math.min(dist(L[0], outer.pts), dist(L[0], hole.pts)) })));
ok(slope.length > 3 && slope.every(q => Math.abs(q.z - q.d / tan30) < 0.05), 'sloped rings: depth = inset / tan(30°) (walls at the bit angle)');
const vout = CNC.generate(plan, vj, M, ['v']);
const zs = vout.moves.map(m => m.z);
ok(Math.abs(Math.min(...zs) + 2) < 1e-6, `deepest cut ${Math.min(...zs).toFixed(3)} mm`);
// no point of the cut path outside the bar or inside the hole
const insideBar = p => p[0] > -1e-6 && p[0] < 30 + 1e-6 && p[1] > -1e-6 && p[1] < 12 + 1e-6 && !(p[0] > 10 + 1e-6 && p[0] < 20 - 1e-6 && p[1] > 4 + 1e-6 && p[1] < 8 - 1e-6);
ok(vout.moves.filter(m => !m.rapid && m.z < 0).every(m => insideBar([m.x, m.y])), 'every V-carve cut stays inside the letter shape');
// a narrow stroke carves shallower than its maximum
const thin = { id: 0, pts: rect(0, 0, 30, 1.2), closed: true, depth: 0, parentId: null, bb: [0, 0, 30, 1.2] };
const tp = CNC.planToolpaths([thin], { 0: { type: 'vcarve', depth: 3 } }, vj).groups[0];
ok(tp && tp.depth < 1.1 && tp.depth > 0.8, `1.2 mm wide stroke carves only ${tp ? tp.depth.toFixed(2) : '?'} mm deep (half-width / tan 30°)`);
// depth-per-pass is respected: no single plunge deeper than the previous level + stepdown
let prev = 0, worst = 0;
for (const m of vout.moves) { if (!m.rapid && m.z < prev - 1e-9 && prev <= 0.2 + 1e-9) worst = Math.max(worst, prev - m.z); prev = m.z; }
ok(worst <= 0.8 + 0.2 + 1e-6, `largest plunge into material ${worst.toFixed(2)} mm (depth per pass 0.8, from 0.2 mm above the last level)`);

// 3. every program parses as GRBL, stays inside its expected depth, and uses only the words each controller supports
const s0 = load(CNC, __dirname + '/../samples/bracket-sample.dxf');
const ops = {}; for (const s of s0) ops[s.id] = !s.closed ? { type: 'engrave', depth: 0.5 } : s.depth % 2 ? { type: 'inside' } : { type: 'outside' };
for (const post of ['grbl', 'ddcs']) {
  const j = job({ offsetX: 15, offsetY: 15, thickness: 3 });
  const out = CNC.generate(CNC.planToolpaths(s0, ops, j), j, Object.assign({ post, spindleControl: post === 'ddcs', spinupSec: 3 }, M), ['x']);
  const p = G.parseProgram(out.gcode);
  ok(p.lines.length > 100 && Math.abs(p.bounds[2] + 3.5) < 1e-6, `${post}: parsed, deepest Z -3.5`);
  const words = new Set(out.gcode.split('\n').filter(l => l && !l.startsWith('(')).flatMap(l => l.match(/[A-Z]-?[\d.]+/g) || []).map(w => w[0] + (/[GM]/.test(w[0]) ? w.slice(1) : '')));
  const allowed = post === 'ddcs' ? ['G0', 'G1', 'G4', 'G17', 'G21', 'G40', 'G49', 'G54', 'G80', 'G90', 'M3', 'M5', 'M30', 'X', 'Y', 'Z', 'F', 'S', 'P'] : ['G0', 'G1', 'G4', 'G17', 'G21', 'G90', 'G94', 'M2', 'M3', 'M5', 'X', 'Y', 'Z', 'F', 'S', 'P'];
  const bad = [...words].filter(w => !allowed.includes(w));
  ok(!bad.length, `${post}: only supported words used${bad.length ? ' (found ' + bad.join(' ') + ')' : ''}`);
  if (post === 'ddcs') ok(/^G4 P3000$/m.test(out.gcode) && /^M30$/m.test(out.gcode), 'ddcs: dwell in ms, M30 at end');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
