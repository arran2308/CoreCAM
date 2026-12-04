// Checks that the time estimate matches the simulated GRBL machine (same planner model), at several sim speeds.
const G = require('./grbl.js');
const CNC = require('./core.js');
const fs = require('fs');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 600000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await wait(20); } return true; };
const fmt = m => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;

(async () => {
  const doc = CNC.parseDXF(fs.readFileSync(__dirname + '/bracket-sample.dxf', 'utf8'));
  const { shapes } = CNC.buildShapes(CNC.flatten(doc, 1, 0.01).paths, 0.1, 1);
  const ops = {}; for (const s of shapes) ops[s.id] = !s.closed ? { type: 'engrave', depth: 0.5 } : s.depth % 2 ? { type: 'inside' } : { type: 'outside' };
  const big = shapes.find(s => s.closed && s.depth % 2 && s.bb[2] - s.bb[0] > 20); if (big) ops[big.id] = { type: 'pocket', depth: 2 };
  const speeds = process.argv.slice(2).map(Number); if (!speeds.length) speeds.push(10, 40);
  const job = { bitType: 'flat', toolD: 3.175, thickness: 3, through: 0.5, stepdown: 1, stepover: 1.27, tabs: { on: true, count: 4, height: 1, width: 6 }, feed: 1500, plungeFeed: 300, rpm: 26000, offsetX: 15, offsetY: 15, rampAngle: 8, ramp: true, finish: { on: true, leave: 0.2 } };
  const out = CNC.generate(CNC.planToolpaths(shapes, ops, job), job, { safeZ: 5, rapid: 2000, accel: 20, jd: 0.01, spindleControl: false }, ['t']);
  const prog = G.parseProgram(out.gcode);
  const est = CNC.estimateTime(prog.moves, [0, 0, 5], { rapid: 2000, accel: 20, jd: 0.01 }).total;
  const naive = prog.moves.reduce((a, m, i) => { const p = i ? prog.moves[i - 1] : { x: 0, y: 0, z: 5 }; return a + Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) / (m.rapid ? 2000 : m.feed); }, 0);
  console.log(`lines ${prog.lines.length}, moves ${prog.moves.length}`);
  console.log(`estimate (G-code file) ${fmt(out.minutes)} incl. dwells | motion estimate ${fmt(est)} | length/feed only ${fmt(naive)}`);
  for (const sp of speeds) {
    const sim = new G.SimMachine({ speed: sp }), c = new G.Controller();
    await c.connect(sim); await until(() => !!c.version, 5000);
    await c.cmd('$X'); await c.cmd('G10 L20 P1 X0 Y0 Z5');
    const b0 = sim.busy || 0, t0 = Date.now();
    c.startJob(prog.lines, { name: 'b' });
    const iv = process.env.DBG ? setInterval(() => console.log(c.job.state, c.job.acked, c.status.state, sim.q.length, sim.waiting.length, sim.cur && JSON.stringify({ l: sim.cur.left, d: sim.cur.dwell }), sim.v), 2000) : null;
    await until(() => c.job && c.job.state === 'done');
    await until(() => c.status.state === 'Idle', 5000);
    const simMin = ((sim.busy || 0) - b0) / 60, wallMin = (Date.now() - t0) / 60000;
    console.log(`sim ${sp}x: machine time ${fmt(simMin)} (${((simMin / est - 1) * 100).toFixed(1)}% vs estimate) | wall ${fmt(wallMin)} = ${(simMin / wallMin).toFixed(1)}x | errors ${c.job.errors.length}`);
    await c.disconnect();
  }
  process.exit(0);
})();
