const CNC = require('./core.js');
const fs = require('fs');
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
const near = (a, b, t) => Math.abs(a - b) <= t;

// --- offset tests
const sq = [[0, 0], [100, 0], [100, 60], [0, 60]];
let o = CNC.offsetRegion([sq], 3);
ok(o.length === 1, 'outside offset gives 1 loop');
ok(near(CNC.area(o[0]), 106 * 66 - (4 - Math.PI) * 9, 0.5), 'outside offset area ' + CNC.area(o[0]).toFixed(2));
o = CNC.offsetRegion([sq], -3);
ok(o.length === 1 && near(CNC.area(o[0]), 94 * 54, 0.01), 'inside offset area ' + (o[0] && CNC.area(o[0]).toFixed(2)));
// L shape concave corner inward/outward
const L = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]];
o = CNC.offsetRegion([L], 3);
ok(o.length === 1, 'L outward 1 loop, area ' + CNC.area(o[0]).toFixed(1));
o = CNC.offsetRegion([L], -3);
ok(o.length === 1, 'L inward 1 loop, area ' + CNC.area(o[0]).toFixed(1) + ' expect ~' + (2000 + 40 * 20 - 0 - (60 + 60 + 40 + 40 + 20 + 20) * 3 + 0).toFixed(0));
// dumbbell: narrow neck splits into two when shrunk
const db = [[0, 0], [40, 0], [40, 18], [60, 18], [60, 0], [100, 0], [100, 40], [60, 40], [60, 22], [40, 22], [40, 40], [0, 40]];
o = CNC.offsetRegion([db], -3);
ok(o.length === 2, 'dumbbell shrinks into 2 loops: ' + o.length);
// too small
o = CNC.offsetRegion([[[0, 0], [4, 0], [4, 4], [0, 4]]], -3);
ok(o.length === 0, 'tiny hole vanishes');
// region with island
const isl = [[40, 20], [40, 40], [60, 40], [60, 20]]; // CW
o = CNC.offsetRegion([sq, isl], -3);
ok(o.length === 2 && CNC.area(o[0]) * CNC.area(o[1]) < 0, 'pocket with island gives outer + hole');
// circle-ish many points shrink
const circ = []; for (let i = 0; i < 360; i++) circ.push([50 + 30 * Math.cos(i * Math.PI / 180), 50 + 30 * Math.sin(i * Math.PI / 180)]);
const t0 = Date.now();
for (let k = 0; k < 10; k++) o = CNC.offsetRegion([circ], -3 - k * 2.4);
ok(o.length === 1 && near(CNC.area(o[0]), Math.PI * (30 - 3 - 9 * 2.4) ** 2, 1), 'circle shrink ok, 10 offsets in ' + (Date.now() - t0) + 'ms');

// --- DXF test
function dxf(ents, units = 4) {
  return ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', String(units), '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ents.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
}
const line = (x1, y1, x2, y2) => ['0', 'LINE', '8', '0', '10', x1, '20', y1, '11', x2, '21', y2].map(String);
const circle = (x, y, r) => ['0', 'CIRCLE', '8', '0', '10', x, '20', y, '40', r].map(String);
const lw = (pts, closed) => ['0', 'LWPOLYLINE', '8', '0', '90', pts.length, '70', closed ? 1 : 0, ...pts.flatMap(p => ['10', p[0], '20', p[1], ...(p[2] ? ['42', p[2]] : [])])].map(String);
const text = ['0', 'TEXT', '8', '0', '10', '5', '20', '5', '40', '5', '1', 'Hi'];
const ents = [
  line(0, 0, 120, 0), line(120, 0, 120, 80), line(120, 80, 0, 80), line(0, 80, 0, 0.05), line(0, 0, 120, 0), // dup + tiny gap
  circle(30, 40, 10), circle(90, 60, 2),
  lw([[60, 10, 0], [100, 10, 0.4142], [110, 20, 0], [110, 40, 0], [60, 40, 0]], true),
  lw([[10, 70], [40, 70], [40, 75]], false),
  text,
];
fs.writeFileSync(__dirname + '/sample_test.dxf', dxf(ents));
const doc = CNC.parseDXF(dxf(ents));
ok(doc.insunits === 4, 'units read mm');
const fl = CNC.flatten(doc, 1, 0.01);
ok(fl.skipped.TEXT === 1, 'TEXT reported as skipped');
const { shapes, notes } = CNC.buildShapes(fl.paths, 0.1, 1);
console.log(notes.map(n => n.text).join('\n'));
ok(shapes.length === 5, 'shape count 5: ' + shapes.length);
const outer = shapes.find(s => s.depth === 0 && s.closed);
ok(outer && near(outer.area, 9600, 1), 'outer rect joined area ' + (outer && outer.area));
ok(shapes.filter(s => s.depth === 1).length === 4, 'four children');
const ops = {};
for (const s of shapes) ops[s.id] = !s.closed ? { type: 'engrave', depth: 1 } : s.depth % 2 ? { type: 'inside' } : { type: 'outside' };
const poly = shapes.find(s => s.closed && s.depth === 1 && s.pts.length > 6 && s.bb[2] > 100);
ops[poly.id] = { type: 'pocket', depth: 5 };
const job = { bitType: 'flat', rampAngle: 5, toolD: 6, thickness: 12, through: 0.3, stepdown: 3, stepover: 2.4, tabs: { on: true, count: 4, height: 3, width: 6 }, feed: 1500, plungeFeed: 400, rpm: 16000, offsetX: 10, offsetY: 10 };
const plan = CNC.planToolpaths(shapes, ops, job);
console.log(plan.warnings.map(w => w.text));
ok(plan.warnings.length === 1, 'small hole warning');
ok(plan.groups[plan.groups.length - 1].type === 'outside', 'cut-out is last');
const machine = { safeZ: 5, spindleControl: true, rapid: 3000 };
const out = CNC.generate(plan, job, machine, ['Test']);
fs.writeFileSync(__dirname + '/out_test.nc', out.gcode);
ok(out.tabsUsed === 4, 'tabs used ' + out.tabsUsed);
const zs = out.moves.map(m => m.z);
ok(near(Math.min(...zs), -12.3, 1e-6), 'deepest Z = -12.3');
const xs = out.moves.filter(m => !m.rapid).map(m => m.x);
ok(Math.min(...xs) >= 10 - 3 - 1e-6, 'tool path offset by origin');
// no rapid below 0 except above cleared floor in pockets
const badRapid = []; let prev = null;
const pockets = plan.groups.filter(g => g.type === 'pocket').map(g => g.clear.map(L => L.map(p => [p[0] + 10, p[1] + 10])));
for (const m of out.moves) { if (m.rapid && prev && (m.x !== prev.x || m.y !== prev.y) && m.z < 0) { const mid = [(m.x + prev.x) / 2, (m.y + prev.y) / 2]; if (!pockets.some(ls => ls.some(L => CNC.inside([m.x, m.y], L) && CNC.inside([prev.x, prev.y], L) && CNC.inside(mid, L)))) badRapid.push(m); } prev = m; }
ok(badRapid.length === 0, 'sideways rapids below the surface only inside cleared pockets');
console.log('lines', out.gcode.split('\n').length, 'minutes', out.minutes.toFixed(1));
process.exit(failures ? 1 : 0);
