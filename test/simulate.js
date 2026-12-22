// An independent check of finished G-code. It reads the text as a controller would, cuts a cloud of test points, and
// compares them with the drawing. It deliberately shares no code with the engine.
const WORDS = { grbl: 'G0 G1 G4 G17 G21 G90 G94 M2 M3 M5 X Y Z F S P', ddcs: 'G0 G1 G4 G17 G21 G40 G49 G54 G80 G90 M3 M5 M30 X Y Z F S P' };
function read(gcode, post) {
  const allowed = new Set(WORDS[post].split(' ')), bad = new Set(), moves = []; let x = 0, y = 0, z = null, g = 0, f = 0, end = false;
  for (const raw of gcode.split('\n')) {
    if (/[^\x20-\x7e]/.test(raw)) bad.add('non-ASCII text');
    const line = raw.replace(/\([^)]*\)/g, '').trim(); if (!line) continue;
    const dwell = /G4/.test(line); let move = false;
    for (const m of line.matchAll(/([A-Z])\s*(-?\d*\.?\d+)/g)) {
      const w = m[1] === 'G' || m[1] === 'M' ? m[1] + (+m[2]) : m[1], v = +m[2]; if (!allowed.has(w)) bad.add(w);
      if (w === 'G0' || w === 'G1') g = v; else if (w === 'X') { x = v; move = true; } else if (w === 'Y') { y = v; move = true; } else if (w === 'Z') { z = v; move = true; } else if (w === 'F') f = v; else if (w === 'M2' || w === 'M30') end = true;
    }
    if (move && !dwell) { if (g === 1 && !f) bad.add('cutting move without a feed'); if (z === null) bad.add('sideways move before Z is known'); moves.push([x, y, z, g ? f : 0]); }
  }
  if (!end) bad.add('no program end');
  return { moves, bad: [...bad] };
}
const dist2 = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0; return [(ax + dx * t - px) ** 2 + (ay + dy * t - py) ** 2, t]; };
const edge = (s, x, y) => { let b = Infinity; const p = s.xy, n = p.length; for (let i = s.closed ? 0 : 2, j = s.closed ? n - 2 : 0; i < n; j = i, i += 2) b = Math.min(b, dist2(x, y, p[j], p[j + 1], p[i], p[i + 1])[0]); return Math.sqrt(b); };
const within = (s, x, y) => { let w = 0; const p = s.xy, n = p.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, l = (p[j] - p[i]) * (y - p[i + 1]) - (x - p[i]) * (p[j + 1] - p[i + 1]); if (p[i + 1] <= y) { if (p[j + 1] > y && l > 0) w++; } else if (p[j + 1] <= y && l < 0) w--; } return w !== 0; };

function simulate(files, job) {
  const problems = [], T = job.thickness, full = T + job.machine.through, [ox, oy] = job.origin, closed = job.shapes.filter(s => s.closed), cut = s => job.cuts[s.id];
  const say = m => { if (problems.length < 6 && !problems.includes(m)) problems.push(m); };
  let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of job.shapes) b = [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])];
  const M = 12, W = b[2] - b[0] + 2 * M, H = b[3] - b[1] + 2 * M, step = Math.max(0.37, Math.sqrt(W * H / 30000)), pts = [];
  for (let y = b[1] - M; y < b[3] + M; y += step) for (let x = b[0] - M; x < b[2] + M; x += step) pts.push({ x, y, h: 0 });
  // points a hair outside each wall that a cutter of the right size must have reached
  const flat = files.map(f => f.cutter).filter(c => c.type === 'flat'), walls = [];
  for (const s of closed) {
    const t = cut(s).type; if (t !== 'outside' && t !== 'inside') continue;
    const r = Math.max(0, ...files.filter(f => f.cuts[t]).map(f => f.cutter.dia / 2)), sign = t === 'outside' ? 1 : -1, n = s.xy.length, every = Math.max(2, 2 * Math.floor(n / 400));
    for (let i = 0; i < n; i += every) {
      const j = (i + 2) % n, l = Math.hypot(s.xy[j] - s.xy[i], s.xy[j + 1] - s.xy[i + 1]); if (l < 0.05) continue;
      for (let q = 0.5; q < Math.max(1, l / 2); q++) { const u = q / Math.max(1, l / 2), nx = (s.xy[j + 1] - s.xy[i + 1]) / l * sign, ny = -(s.xy[j] - s.xy[i]) / l * sign, x = s.xy[i] + (s.xy[j] - s.xy[i]) * u, y = s.xy[i + 1] + (s.xy[j + 1] - s.xy[i + 1]) * u;
        if (edge(s, x + nx * r, y + ny * r) < r - 0.03) continue; // a corner the round cutter cannot fill
        const p = { x: x + nx * 0.05, y: y + ny * 0.05, h: 0, wall: s }; pts.push(p); walls.push(p); }
    }
  }
  const B = 3, cols = Math.ceil(W / B) + 2, grid = new Map(); for (const p of pts) { const k = Math.floor((p.x - b[0] + M) / B) + cols * Math.floor((p.y - b[1] + M) / B); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
  let lowest = 0; const all = [];
  for (const f of files) {
    const { moves, bad } = read(f.gcode, job.machine.post), c = f.cutter, r = c.dia / 2; if (bad.length) say('not allowed: ' + bad.join(', '));
    const cone = c.type === 'vbit', rise = cone ? 1 / Math.tan(c.angle * Math.PI / 360) : 0, tip = (c.tipD || 0) / 2; let at = null;
    for (const m of moves) {
      const q = [m[0] - ox, m[1] - oy, m[2], m[3]], a = at || [q[0], q[1], job.machine.safeZ]; at = q; lowest = Math.min(lowest, q[2]);
      if (a[2] >= 0 && q[2] >= 0) continue; all.push([c, a, q]);
      const cx0 = Math.floor((Math.min(a[0], q[0]) - r - b[0] + M) / B), cx1 = Math.floor((Math.max(a[0], q[0]) + r - b[0] + M) / B), cy0 = Math.floor((Math.min(a[1], q[1]) - r - b[1] + M) / B), cy1 = Math.floor((Math.max(a[1], q[1]) + r - b[1] + M) / B);
      for (let gy = cy0; gy <= cy1; gy++) for (let gx = cx0; gx <= cx1; gx++) for (const p of grid.get(gx + cols * gy) || []) {
        const [d2, t] = dist2(p.x, p.y, a[0], a[1], q[0], q[1]); if (d2 >= r * r) continue;
        const flatMove = a[0] === q[0] && a[1] === q[1], d = Math.sqrt(d2), z = (flatMove ? Math.min(a[2], q[2]) : a[2] + (q[2] - a[2]) * t) + (cone ? Math.max(0, d - tip) * rise : 0);
        if (z >= p.h - 1e-9) continue;
        if (!q[3] && p.h - z > 0.02) say(`rapid move into material at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`);
        if (!cone && d < r * 0.35 && p.h - z > f.feeds.stepdown + 0.05) say(`cut ${(p.h - z).toFixed(2)} mm deep in one go (limit ${f.feeds.stepdown})`);
        p.h = z;
      }
    }
  }
  const order = closed.slice().sort((p, q) => q.area - p.area), lines = job.shapes.filter(s => cut(s).type === 'engrave'), big = Math.max(0, ...flat.map(c => c.dia));
  for (const p of pts) {
    if (p.wall) continue;
    let kept = false, floor = 0, owner = null, near = Infinity;
    for (const s of order) { const d = edge(s, p.x, p.y); near = Math.min(near, d); if (!within(s, p.x, p.y)) continue; const t = cut(s).type; if (t === 'outside') { kept = true; floor = 0; owner = null; } else if (t === 'inside') kept = false; else if (t === 'pocket') { floor = Math.min(floor, -cut(s).depth); owner = s; } else if (t === 'island') { floor = 0; owner = null; } else if (t === 'vcarve') { owner = s; } }
    if (near < 0.03 || lines.some(s => edge(s, p.x, p.y) < 3.2)) continue;
    if (order.some(s => cut(s).chamfer > 0 && edge(s, p.x, p.y) < cut(s).chamfer + 0.05)) continue;
    if (owner && cut(owner).type === 'vcarve') { const f = files.find(q => q.cuts.vcarve), lim = -Math.min(cut(owner).depth, near / Math.tan(f.cutter.angle * Math.PI / 360)); if (p.h < lim - 0.06) say(`V-carve cut past the outline (${p.h.toFixed(2)} at ${near.toFixed(2)} from the line)`); continue; }
    if (kept && p.h < floor - 0.02) say(`cut into the part at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}: ${p.h.toFixed(2)} instead of ${floor}, ${near.toFixed(2)} mm from a line`);
    if (kept && floor && near >= big / 2 + 0.02 && p.h > floor + 0.02) say(`pocket floor left at ${p.h.toFixed(2)} instead of ${floor} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`);
    if (!kept && !owner && near > big + 1 && p.h < -0.02 && !order.some(s => within(s, p.x, p.y))) say('cut into the waste away from any line');
  }
  const tab = -(T - Math.min(job.machine.tabHeight, T / 2)), tabbed = new Map();
  for (const p of walls) { if (p.h > -full + 0.02) { if (cut(p.wall).chamfer > 0 && p.h < -T) continue; if (Math.abs(p.h - tab) < 0.02) tabbed.set(p.wall.id, (tabbed.get(p.wall.id) || 0) + 1); else if (p.h > tab) say(`wall not cut through at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}: ${p.h.toFixed(2)}`); } }
  for (const s of closed) if (cut(s).type === 'outside' && s.length > 30 && !tabbed.get(s.id)) say(`no tabs on a part ${s.length.toFixed(0)} mm round`);
  const height = (x, y) => { let h = 0; for (const [c, a, q] of all) { const [d2, t] = dist2(x, y, a[0], a[1], q[0], q[1]); if (d2 >= c.dia * c.dia / 4) continue; h = Math.min(h, (a[0] === q[0] && a[1] === q[1] ? Math.min(a[2], q[2]) : a[2] + (q[2] - a[2]) * t) + (c.type === 'vbit' ? Math.max(0, Math.sqrt(d2) - (c.tipD || 0) / 2) / Math.tan(c.angle * Math.PI / 360) : 0)); } return h; };
  return { problems, lowest, height };
}
module.exports = { simulate, read, WORDS };
