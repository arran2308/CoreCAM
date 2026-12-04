const CNC = require('./core.js');
const circ = []; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; circ.push([20 + 2 * Math.cos(a), 20 + 2 * Math.sin(a)]); }
const shapes = [{ id: 0, pts: circ, closed: true, depth: 1, parentId: -1, bb: [18, 18, 22, 22], area: 12.5 }];
const job = { bitType: 'flat', toolD: 3.175, thickness: 6, through: 0.5, stepdown: 0.3, stepover: 0.6, tabs: { on: false }, feed: 600, plungeFeed: 100, rpm: 23500, offsetX: 15, offsetY: 15, rampAngle: 2, finish: { on: true, leave: 0.15 } };
for (const type of ['inside', 'pocket']) {
  const plan = CNC.planToolpaths(shapes, { 0: { type, depth: 6 } }, job);
  const out = CNC.generate(plan, job, { safeZ: 5, rapid: 2000, accel: 20 }, []);
  // count revolutions per depth pass: unwrap angle around hole centre while cutting
  let ang = 0, prev = null, perPass = [], lastZ = 0, rev = 0;
  for (const m of out.moves) {
    if (m.rapid) { prev = null; continue; }
    const a = Math.atan2(m.y - 35, m.x - 35);
    if (prev !== null) { let d = a - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; rev += Math.abs(d) / (2 * Math.PI); }
    prev = a;
  }
  console.log(type, 'total revolutions', rev.toFixed(1), 'minutes', out.minutes.toFixed(2), 'air descent per level:', type === 'pocket' ? '0.5 mm + 0.3 mm' : '0.3 mm');
}
