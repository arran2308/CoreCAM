const G = require('./grbl.js');
const CNC = require('./core.js');
const fs = require('fs');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await wait(20); } return true; };

(async () => {
  // a real CoreCAM program
  const doc = CNC.parseDXF(fs.readFileSync(__dirname + '/bracket-sample.dxf', 'utf8'));
  const { shapes } = CNC.buildShapes(CNC.flatten(doc, 1, 0.01).paths, 0.1, 1);
  const ops = {}; for (const s of shapes) ops[s.id] = !s.closed ? { type: 'engrave', depth: 0.5 } : s.depth % 2 ? { type: 'inside' } : { type: 'outside' };
  const job = { bitType: 'flat', toolD: 3.175, thickness: 3, through: 0.5, stepdown: 1.2, stepover: 1.2, tabs: { on: true, count: 4, height: 1, width: 6 }, feed: 1500, plungeFeed: 300, rpm: 18000, offsetX: 15, offsetY: 15, rampAngle: 8, finish: { on: true, leave: 0.2 } };
  const out = CNC.generate(CNC.planToolpaths(shapes, ops, job), job, { safeZ: 5, rapid: 2000, accel: 20 }, ['test']);
  const prog = G.parseProgram(out.gcode);
  ok(prog.lines.length > 500, `parsed ${prog.lines.length} lines, ${prog.moves.length} moves`);
  ok(Math.abs(prog.bounds[2] + 3.5) < 1e-6, 'program depth -3.5');

  // arcs from other CAM
  const arc = G.parseProgram('G21 G90\nG0 X10 Y0\nG2 X-10 Y0 I-10 J0 F500\nG3 X10 Y0 R10');
  ok(arc.moves.length > 20 && Math.abs(Math.min(...arc.moves.map(m => m.y)) + 10) < 0.05 && arc.moves.slice(1).every(m => Math.abs(Math.hypot(m.x, m.y) - 10) < 0.02), 'arcs parsed: points on the circle, G2 clockwise through Y-10');

  const sim = new G.SimMachine({ speed: 60 });
  const c = new G.Controller();
  const log = []; c.on('console', (l, k) => log.push(k + ' ' + l));
  let welcome = 0; c.on('welcome', () => welcome++);
  await c.connect(sim);
  ok(await until(() => welcome === 1), 'welcome received');
  ok(await until(() => c.status.state === 'Alarm'), 'boots in Alarm (homing enabled)');
  let r = await c.cmd('G0 X1').then(() => 'ok', e => e.code);
  ok(r === 9, 'motion refused in alarm (error:9)');
  await c.cmd('$H');
  ok(c.status.state !== 'Alarm' || await until(() => c.status.state === 'Idle'), 'homing clears alarm');
  await until(() => c.status.state === 'Idle');
  ok(Math.hypot(...c.status.mpos) < 0.01, 'homed to machine 0,0,0');
  // jog and zero
  await c.cmd('$J=G91 G21 X-250 Y-200 Z-30 F2000');
  ok(await until(() => c.status.state === 'Idle' && Math.abs(c.status.mpos[0] + 250) < 0.01), 'jog completed');
  await c.cmd('G10 L20 P1 X0 Y0 Z0');
  await until(() => Math.hypot(...c.status.wpos) < 0.001, 2000);
  ok(Math.hypot(...c.status.wpos) < 0.001, 'zeroed work coordinates');
  // continuous jog cancel
  sim.speed = 1; c.cmd('$J=G91 X50 F1000');
  await until(() => c.status.state === 'Jog', 2000);
  await wait(50); c.jogCancel();
  ok(await until(() => c.status.state === 'Idle', 2000) && c.status.wpos[0] < 49, 'jog cancel stops the jog at X' + c.status.wpos[0].toFixed(2)); sim.speed = 60;
  await c.cmd('G90 G0 X0 Y0');
  await until(() => c.status.state === 'Idle');

  // stream a full program
  const t0 = Date.now(); let progress = 0; c.on('progress', j => progress = j.acked);
  let jobState = null; c.on('job', j => jobState = j.state);
  c.startJob(prog.lines, { name: 'bracket' });
  await wait(300);
  c.pause();
  ok(await until(() => c.status.state.startsWith('Hold'), 3000), 'feed hold pauses');
  const pausedAt = c.status.wpos.slice(); await wait(300);
  ok(Math.hypot(...c.status.wpos.map((v, i) => v - pausedAt[i])) < 0.001, 'no motion while paused');
  c.resume();
  ok(await until(() => jobState === 'done', 120000), `job finished, ${progress}/${prog.lines.length} lines acked in ${Date.now() - t0} ms`);
  ok(sim.stats.overflow === 0 && sim.stats.maxRx <= 128, `RX buffer never overflowed (max ${sim.stats.maxRx} bytes)`);
  ok(Math.abs(c.status.wpos[0]) < 0.01 && Math.abs(c.status.wpos[1]) < 0.01, 'ended back at X0 Y0');

  // stop mid-job keeps position (no alarm)
  c.startJob(prog.lines, { name: 'bracket' });
  await wait(400);
  await c.stop();
  ok(await until(() => welcome === 2, 3000), 'stop resets GRBL buffer');
  await wait(300);
  ok(!c.status.state.startsWith('Alarm') && jobState === 'stopped', `stop during hold is safe: state ${c.status.state}`);
  ok(c.inflight.length === 0 && c.pending.length === 0, 'queues cleared after stop');

  // probe
  let prb = null; c.on('probe', p => prb = p);
  await c.cmd('G90 G0 Z5');
  await until(() => c.status.state === 'Idle');
  await c.cmd('G38.2 Z-60 F300');
  ok(prb && prb.ok && Math.abs(prb.mpos[2] - sim.surface(c.status.wpos[0], c.status.wpos[1])) < 0.05, 'probe reports contact');
  // error mid-job pauses
  const bad = G.parseProgram('G0 Z5\nG1 X5 F500\nG5 X1\nG1 X10\nG0 X0');
  let errPaused = false; c.on('job', j => { if (j.state === 'paused' && j.errorPause) errPaused = true; });
  await c.cmd('$X').catch(() => {});
  c.startJob(bad.lines, { name: 'bad' });
  ok(await until(() => errPaused, 5000), 'error in job pauses with error reported');
  await c.stop(); await until(() => welcome >= 3, 3000);

  // height map interpolation and compensation
  const hm = { x0: 0, y0: 0, x1: 100, y1: 50, nx: 3, ny: 2, z: [0, 0.2, 0.4, 0.1, 0.3, 0.5] };
  ok(Math.abs(G.hmInterp(hm, 50, 25) - 0.25) < 1e-9, 'height map bilinear interpolation');
  const comp = G.applyHeightMap(G.parseProgram('G21 G90\nG0 Z1\nG1 X100 Y0 Z-1 F500').lines, hm, 5);
  const last = comp[comp.length - 1].text;
  ok(comp.length > 20 && /Z-0\.600/.test(last), 'compensated line ends at Z-1+0.4: ' + last);

  await c.disconnect();
  ok(c.status.state === 'Disconnected', 'disconnect');
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
