/* Join loose lines into shapes, drop lines drawn twice, and work out which shape sits inside which.
   shape = { id, closed, xy, box, area, length, level, parent, gap } ; level 0 = outermost, parent = id or -1 */
function buildShapes(paths, { join = 0.1, close = 1 } = {}) {
  const report = { repeated: 0, closed: 0, open: 0 };
  const seen = new Set(), solid = [], loose = [];
  for (const p of paths) {
    const xy = simplify(p.xy, p.closed);
    if (xy.length < (p.closed ? 6 : 4)) continue;
    const key = signature(xy, p.closed);
    if (seen.has(key)) { report.repeated++; continue; }
    seen.add(key); (p.closed ? solid : loose).push(xy);
  }
  // chain loose pieces end to end, nearest end first
  const cell = Math.max(join, 1e-3) * 2, ends = new Map(), used = new Uint8Array(loose.length);
  const slot = (x, y) => Math.floor(x / cell) + ':' + Math.floor(y / cell);
  loose.forEach((q, i) => { for (const e of [0, q.length - 2]) { const k = slot(q[e], q[e + 1]); (ends.get(k) || ends.set(k, []).get(k)).push([i, e]); } });
  const next = (x, y) => {
    let hit = null, best = join;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [i, e] of ends.get(slot(x + a * cell, y + b * cell)) || []) {
      if (used[i]) continue; const d = Math.hypot(loose[i][e] - x, loose[i][e + 1] - y); if (d <= best) { best = d; hit = [i, e]; }
    }
    return hit;
  };
  const shapes = solid.map(xy => ({ closed: true, xy }));
  for (let i = 0; i < loose.length; i++) {
    if (used[i]) continue; used[i] = 1;
    let chain = Array.from(loose[i]);
    for (let side = 0; side < 2; side++) {
      for (;;) {
        const n = chain.length, x = chain[n - 2], y = chain[n - 1];
        if (n > 4 && Math.hypot(chain[0] - x, chain[1] - y) <= join) break;
        const h = next(x, y); if (!h) break;
        used[h[0]] = 1; const q = h[1] ? reversed(loose[h[0]]) : loose[h[0]];
        for (let k = 2; k < q.length; k++) chain.push(q[k]);
      }
      chain = Array.from(reversed(chain));
    }
    const xy = Float64Array.from(chain), n = xy.length, gap = Math.hypot(xy[0] - xy[n - 2], xy[1] - xy[n - 1]);
    if (n > 4 && gap <= join) shapes.push({ closed: true, xy: simplify(xy, true) });
    else if (n > 4 && gap <= close && pathLength(xy, false) > gap * 20) { shapes.push({ closed: true, xy: simplify(xy, true), gap }); report.closed++; }
    else shapes.push({ closed: false, xy: simplify(xy, false) });
  }
  const list = shapes.filter(s => s.closed ? s.xy.length >= 6 && Math.abs(area(s.xy)) > 1e-4 : s.xy.length >= 4 && pathLength(s.xy, false) > 1e-3);
  list.forEach((s, i) => {
    let a = s.closed ? area(s.xy) : 0; if (a < 0) { s.xy = reversed(s.xy); a = -a; }
    s.id = i; s.area = a; s.box = bounds(s.xy); s.length = pathLength(s.xy, s.closed); if (!s.closed) report.open++;
  });
  // parent = the smallest closed shape around it
  const byArea = list.filter(s => s.closed).sort((a, b) => a.area - b.area);
  for (const s of list) {
    s.parent = -1;
    const n = s.xy.length / 2, probe = [0, Math.floor(n / 3), Math.floor(2 * n / 3)];
    for (const o of byArea) {
      if (o === s || o.area <= s.area || s.box[0] < o.box[0] - 1e-6 || s.box[1] < o.box[1] - 1e-6 || s.box[2] > o.box[2] + 1e-6 || s.box[3] > o.box[3] + 1e-6) continue;
      if (probe.filter(k => contains(o.xy, s.xy[2 * k], s.xy[2 * k + 1])).length >= 2) { s.parent = o.id; break; }
    }
  }
  for (const s of list) { s.level = 0; for (let p = s.parent; p >= 0; p = list[p].parent) s.level++; }
  return { shapes: list, report };
}
function signature(xy, closed) { // the same for the same line drawn from either end or any starting point
  let len = 0, mx = 0, my = 0, mm = 0; const n = xy.length;
  for (let i = closed ? 0 : 2, j = closed ? n - 2 : 0; i < n; j = i, i += 2) { const l = Math.hypot(xy[i] - xy[j], xy[i + 1] - xy[j + 1]), x = (xy[i] + xy[j]) / 2, y = (xy[i + 1] + xy[j + 1]) / 2; len += l; mx += x * l; my += y * l; mm += x * y * l; }
  const r = v => Math.round(v * 50), e = closed ? '' : [r(xy[0]) + '/' + r(xy[1]), r(xy[n - 2]) + '/' + r(xy[n - 1])].sort().join();
  return [closed, r(len), r(mx / len), r(my / len), Math.round(mm / len * 5), ...bounds(xy).map(r), e].join('|');
}
