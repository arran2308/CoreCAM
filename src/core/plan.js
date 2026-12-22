/* From shapes and chosen cuts to cutter paths.
   cut = { type, depth, chamfer, cutter }; types: outside, inside, pocket, island, engrave, vcarve, none.
   Problems are returned as { level: 'error' | 'warn', code, shape, ... }; the interface puts them into words. */
const THROUGH = { outside: 1, inside: 1 };
// The likely cut for a new shape: in solid material (or a pocket) it is a hole, in empty space it is a part, in V-carving it is left raised.
const defaultCut = (s, parentType) => !s.closed ? 'engrave' : parentType === 'vcarve' ? 'island' : parentType === undefined || parentType === 'inside' ? 'outside' : 'inside';
const coneDepth = c => (c.dia - (c.tipD || 0)) / 2 / Math.tan(c.angle * Math.PI / 360);      // deepest a V-bit can go
const slope = c => Math.tan(c.angle * Math.PI / 360);

// The outline as the cutter sees it: what the wall path must clear, islands included. Null when nothing fits.
function wallPath(job, s, cut, extra, c) {
  const r = c.dia / 2 + extra;
  if (cut.type === 'outside') return offset([s.xy], r);
  if (cut.type === 'inside') return offset([s.xy], -r);
  return offset(pocketRegion(job, s), -r);
}
const childrenOf = (job, s) => job.children[s.id] || [];
// Only shapes marked "leave raised" (or cut out in their own right) stand up inside a pocket; holes and skipped lines are cleared over.
function pocketRegion(job, s) { return [s.xy, ...childrenOf(job, s).filter(o => o.closed && (job.cuts[o.id].type === 'island' || job.cuts[o.id].type === 'outside')).map(o => reversed(o.xy))]; }

/* What would go wrong cutting shape s with this end mill? An empty list means it suits the job. */
function checkCutter(job, s, c) {
  const cut = job.cuts[s.id], full = job.thickness + job.machine.through, r = c.dia / 2, out = [];
  const need = cut.type === 'pocket' ? Math.min(cut.depth, full) : full;
  if (c.len < need - 1e-6) out.push({ level: 'error', code: 'short', shape: s.id, cutter: c.id, need });
  const key = [cut.type, c.dia, s.area.toFixed(3), s.length.toFixed(3), (s.box[2] - s.box[0]).toFixed(3), (s.box[3] - s.box[1]).toFixed(3)].join();
  const plain = cut.type !== 'pocket' || pocketRegion(job, s).length === 1;
  let fit = plain && job.memo.get(key);
  const wall = fit && !job.crowded[s.id] ? null : wallPath(job, s, cut, 0, c);
  if (!fit) {
    fit = { ok: wall.length > 0, gap: 0 };
    if (fit.ok) { // does the cutter reach every part of the outline? A plain corner always leaves a little.
      const n = s.xy.length / 2, step = Math.max(1, Math.floor(n / 500));
      for (let i = 0; i < n; i += step) { let d = Infinity; for (const p of wall) d = Math.min(d, distanceTo(p, true, s.xy[2 * i], s.xy[2 * i + 1])); fit.gap = Math.max(fit.gap, d - r); }
    }
    if (plain) job.memo.set(key, fit);
  }
  if (!fit.ok) out.push({ level: 'error', code: 'small', shape: s.id, cutter: c.id });
  else if (fit.gap > r * 1.5) out.push({ level: 'warn', code: 'narrow', shape: s.id, cutter: c.id, gap: fit.gap });
  if (fit.ok && THROUGH[cut.type]) for (const o of job.crowded[s.id] || []) { // would the cutter run into a neighbour?
    if (crosses(s.xy, o.xy)) { out.push({ level: 'error', code: 'cross', shape: s.id, other: o.id }); break; }
    let d = wall.some(p => crosses(p, o.xy)) ? 0 : Infinity;
    for (const p of wall) { for (let i = 0; i < p.length && d > 0; i += 2) d = Math.min(d, distanceTo(o.xy, true, p[i], p[i + 1])); for (let i = 0; i < o.xy.length; i += 2) d = Math.min(d, distanceTo(p, true, o.xy[i], o.xy[i + 1])); }
    if (d < r - 0.02) { out.push({ level: 'error', code: 'close', shape: s.id, other: o.id, cutter: c.id, need: c.dia }); break; }
  }
  return out;
}
/* Shapes near enough for a through-cut around one to touch the material kept by another. */
function findCrowded(job) {
  const reach = Math.max(0, ...job.cutters.filter(c => c.type === 'flat').map(c => c.dia)) + 0.1, res = {};
  const cl = job.shapes.filter(s => s.closed && THROUGH[job.cuts[s.id].type]);
  for (const s of cl) {
    const near = [], t = job.cuts[s.id].type, up = s.parent >= 0 ? job.shapes[s.parent] : null;
    if (t === 'outside') {
      for (const o of cl) if (o !== s && o.parent === s.parent && job.cuts[o.id].type === 'outside' && o.box[0] < s.box[2] + reach && o.box[2] > s.box[0] - reach && o.box[1] < s.box[3] + reach && o.box[3] > s.box[1] - reach) near.push(o);
      if (up && job.cuts[up.id].type === 'inside') near.push(up);
    } else for (const o of childrenOf(job, s)) if (o.closed && job.cuts[o.id].type === 'outside') near.push(o);
    if (near.length) res[s.id] = near;
  }
  return res;
}

/* Pick a cutter for every shape: as few as possible, the largest that does the job properly. */
function chooseCutters(job) {
  const flats = job.cutters.filter(c => c.type === 'flat').sort((a, b) => b.dia - a.dia), vs = job.cutters.filter(c => c.type === 'vbit');
  const near = a => vs.slice().sort((p, q) => Math.abs(p.angle - a) - Math.abs(q.angle - a))[0] || null;
  const pick = {}, issues = {}, milled = [];
  const score = l => l.reduce((n, i) => n + (i.level === 'error' ? 100 : 1), 0);
  const checks = new Map(), check = (s, c) => { const k = s.id + ':' + c.id; if (!checks.has(k)) checks.set(k, checkCutter(job, s, c)); return checks.get(k); };
  for (const s of job.shapes) {
    const cut = job.cuts[s.id], own = cut.cutter && job.cutters.find(c => c.id === cut.cutter);
    if (cut.type === 'none' || cut.type === 'island') continue;
    if (own) { pick[s.id] = own; if (own.type === 'flat' && cut.type !== 'engrave') issues[s.id] = check(s, own); continue; }
    if (cut.type === 'engrave') pick[s.id] = vs.slice().sort((a, b) => a.angle - b.angle)[0] || flats[flats.length - 1] || null;
    else if (cut.type === 'vcarve') pick[s.id] = near(60);
    else milled.push(s);
  }
  const single = flats.find(c => milled.every(s => !check(s, c).length));
  if (single) for (const s of milled) pick[s.id] = single;
  else {
    const best = milled.map(s => flats.reduce((a, c) => { const n = score(check(s, c)); return !a || n < a.n || (n && n === a.n) ? { c, n } : a; }, null)); // equal problems: the smaller cutter copes better
    const used = [...new Set(best.filter(Boolean).map(b => b.c))], least = used.sort((a, b) => a.dia - b.dia)[0];
    const one = used.length > 1 && milled.every((s, i) => score(check(s, least)) <= best[i].n);              // one cutter for everything beats a tool change
    milled.forEach((s, i) => { pick[s.id] = one ? least : best[i] && best[i].c; });
  }
  // engraving with an end mill needs the smallest one: if that can also do everything else, save the tool change
  const fine = flats[flats.length - 1];
  if (fine && job.shapes.some(s => job.cuts[s.id].type === 'engrave' && pick[s.id] === fine) && milled.length && milled.every(s => score(check(s, fine)) <= score(check(s, pick[s.id] || fine)))) for (const s of milled) pick[s.id] = fine;
  for (const s of milled) if (pick[s.id]) issues[s.id] = check(s, pick[s.id]);
  const list = [];
  for (const s of job.shapes) { const t = job.cuts[s.id].type; if (t !== 'none' && t !== 'island' && !pick[s.id]) list.push({ level: 'error', code: 'none', shape: s.id, cut: t }); else if (issues[s.id]) list.push(...issues[s.id]); }
  const bevel = near(90);
  for (const s of job.shapes) if (job.cuts[s.id].chamfer > 0 && s.closed && (THROUGH[job.cuts[s.id].type] || job.cuts[s.id].type === 'pocket') && !bevel) list.push({ level: 'error', code: 'none', shape: s.id, cut: 'chamfer' });
  return { pick, bevel, issues: list };
}

/* All the paths for one cutter. group = { type, shape, level, depth, top, loops, finish, clear, rings, tabs } */
function pathsFor(job, c, shapes, bevels, feeds) {
  const conv = job.machine.conventional !== false, full = job.thickness + job.machine.through, r = c.dia / 2, leave = job.leave && c.type === 'flat' ? job.leave : 0;
  const issues = [], groups = [], pocketed = new Set(shapes.filter(s => job.cuts[s.id].type === 'pocket').map(s => s.id));
  const cw = l => l.map(p => conv ? reversed(p) : p), ccw = l => l.map(p => conv ? p : reversed(p)); // inside and outside walls run opposite ways round
  const loops = l => l.map(xy => ({ xy, closed: true }));
  for (const s of shapes) {
    const cut = job.cuts[s.id], g = { type: cut.type, shape: s.id, level: s.level, depth: THROUGH[cut.type] ? full : Math.min(cut.depth, full), top: 0, loops: [] };
    const up = s.parent >= 0 && pocketed.has(s.parent) ? job.cuts[s.parent] : null;
    if (up && (THROUGH[cut.type] || cut.type === 'pocket') && up.depth < g.depth) g.top = up.depth; // the pocket has already been cleared this deep, by this cutter
    if (cut.type === 'engrave') {
      if (c.type === 'vbit' && g.depth > coneDepth(c) + 1e-6) { g.depth = coneDepth(c); issues.push({ level: 'warn', code: 'depth', shape: s.id, cutter: c.id, limit: g.depth }); }
      g.loops.push({ xy: s.xy, closed: s.closed });
    } else if (cut.type === 'vcarve') {
      const t = slope(c), tip = (c.tipD || 0) / 2; let z = Math.min(g.depth, coneDepth(c));
      if (z < g.depth - 1e-6) issues.push({ level: 'warn', code: 'depth', shape: s.id, cutter: c.id, limit: z });
      // Rings step inwards from the outline. The V-bit goes as deep as it can without passing the line, so walls slope at
      // the bit's angle and thin strokes stay shallow. At full depth the rings close up so the floor is flat to 0.1 mm.
      const region = pocketRegion(job, s), wide = tip + z * t, step = Math.max(0.05, Math.min(0.2, c.dia * 0.03)), floor = Math.max(0.08, 1.8 * tip + 0.2 * t);
      g.rings = []; g.depth = 0; g.gap = Math.max(step, floor);
      for (let d = Math.max(step, tip), k = 0; k < 4000; k++) {
        const l = offset(region, -d); if (!l.length) break;
        const q = Math.min(z, Math.max(0, d - tip) / t);
        if (q > 0.01) { const set = cw(l); g.rings.push({ z: q, loops: set }); g.loops.push(...loops(set)); g.depth = Math.max(g.depth, q); }
        d += d < wide - 1e-9 ? Math.min(step, Math.max(1e-3, wide - d)) : floor;
      }
      g.region = region;
      if (!g.rings.length) { issues.push({ level: 'error', code: 'small', shape: s.id, cutter: c.id }); continue; }
    } else if (cut.type === 'pocket') {
      const region = pocketRegion(job, s), rings = [];
      for (let k = 0; k < 4000; k++) { const l = offset(region, -(r + leave + k * feeds.stepover)); if (!l.length) break; rings.push(l); }
      if (!rings.length && leave) { const l = offset(region, -r); if (l.length) rings.push(l); } else if (leave) g.finish = loops(cw(offset(region, -r)));
      for (let k = rings.length - 1; k >= 0; k--) g.loops.push(...loops(cw(rings[k])));
      g.clear = rings[0];
    } else {
      const wind = cut.type === 'outside' ? ccw : cw, wall = wallPath(job, s, cut, 0, c), rough = leave ? wallPath(job, s, cut, leave, c) : wall;
      g.loops = loops(wind(rough.length ? rough : wall));
      if (leave && rough.length) g.finish = loops(wind(wall));
      const slug = Math.min(s.box[2] - s.box[0], s.box[3] - s.box[1]) - 2 * c.dia;
      g.tabs = job.machine.tabCount > 0 && (cut.type === 'outside' || slug >= 15); // a large offcut is held too, so it can't jam the cutter
    }
    if (g.loops.length) groups.push(g);
  }
  for (const s of bevels) { // the point of the V-bit runs just outside the edge, so the flank cuts the bevel
    const t = slope(c), tip = (c.tipD || 0) / 2, clear = 0.4 * t, most = r - tip - clear, w = Math.min(job.cuts[s.id].chamfer, most), out = job.cuts[s.id].type === 'outside';
    const path = w > 0.05 ? offset([s.xy], (out ? 1 : -1) * (tip + clear)) : [];
    if (!path.length) { issues.push({ level: 'error', code: 'bevel', shape: s.id, cutter: c.id }); continue; }
    if (w < job.cuts[s.id].chamfer - 1e-6) issues.push({ level: 'warn', code: 'bevelwidth', shape: s.id, cutter: c.id, limit: w });
    groups.push({ type: 'chamfer', shape: s.id, level: s.level, depth: Math.min((w + clear) / t, full), top: 0, loops: loops(out ? ccw(path) : cw(path)) });
  }
  // surface work, then pockets (outer ones first), then through-cuts from the innermost out, so parts stay held to the last
  const rank = g => g.type === 'pocket' ? 100 + g.level : THROUGH[g.type] ? 1000 - g.level : 0;
  groups.sort((a, b) => rank(a) - rank(b));
  const ordered = []; let x = 0, y = 0;
  for (let i = 0; i < groups.length;) {
    let j = i; while (j < groups.length && rank(groups[j]) === rank(groups[i])) j++;
    const band = groups.slice(i, j); i = j;
    while (band.length) {
      let k = 0, best = Infinity;
      band.forEach((g, n) => { const p = g.loops[0].xy, d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best) { best = d; k = n; } });
      const g = band.splice(k, 1)[0]; ordered.push(g);
      const l = g.loops[0]; if (l.closed && g.type !== 'pocket' && g.type !== 'vcarve') l.xy = startAt(l.xy, nearestPoint(l.xy, x, y));
      const e = g.loops[g.loops.length - 1], q = e.closed ? 0 : e.xy.length - 2; x = e.xy[q]; y = e.xy[q + 1];
    }
  }
  return { groups: ordered, issues };
}

/* The whole job: one file per cutter, in the order to run them. */
function planJob(input) {
  const job = Object.assign({}, input, { memo: new Map(), children: {} });
  for (const s of job.shapes) if (s.parent >= 0) (job.children[s.parent] = job.children[s.parent] || []).push(s);
  job.crowded = findCrowded(job);
  const { pick, bevel, issues } = chooseCutters(job);
  for (const s of job.shapes) if (job.cuts[s.id].type === 'engrave' && s.parent >= 0 && job.cuts[s.parent].type === 'pocket') issues.push({ level: 'warn', code: 'lost', shape: s.id, other: s.parent });
  const chosen = Object.fromEntries(Object.entries(pick).map(([k, c]) => [k, c ? c.id : null]));
  if (issues.some(i => i.level === 'error')) return { files: [], issues, pick: chosen };
  const files = [];
  for (const c of job.cutters) {
    const shapes = job.shapes.filter(s => pick[s.id] === c), bevels = c === bevel ? job.shapes.filter(s => s.closed && job.cuts[s.id].chamfer > 0 && (THROUGH[job.cuts[s.id].type] || job.cuts[s.id].type === 'pocket')) : [];
    if (!shapes.length && !bevels.length) continue;
    const feeds = feedsFor(job.machine, job.material, c), plan = pathsFor(job, c, shapes, bevels, feeds);
    issues.push(...plan.issues);
    if (plan.groups.length) files.push({ cutter: c, feeds, groups: plan.groups, last: Math.max(...plan.groups.map(g => THROUGH[g.type] ? 1000 - g.level : g.type === 'pocket' ? 1 : 0)) });
  }
  files.sort((a, b) => a.last - b.last || a.cutter.dia - b.cutter.dia);
  files.forEach((f, i) => {
    Object.assign(f, writeProgram(job, f, i, files.length)); f.index = i;
    issues.push(...f.loose.map(shape => ({ level: 'warn', code: 'tabs', shape }))); delete f.loose;
    f.cuts = {}; for (const g of f.groups) f.cuts[g.type] = (f.cuts[g.type] || 0) + 1;
    f.paths = f.groups.flatMap(g => (g.finish || []).concat(g.loops)); delete f.groups; delete f.last;
  });
  return { files, issues, pick: chosen };
}
