/* Geometry on flat coordinate lists: a path is a Float64Array [x0, y0, x1, y1, ...] in millimetres.
   Closed paths do not repeat their first point. Counter-clockwise area is positive. */
const TAU = Math.PI * 2;
const flat = points => { const a = new Float64Array(points.length * 2); points.forEach((p, i) => { a[2 * i] = p[0]; a[2 * i + 1] = p[1]; }); return a; };

function area(p) {
  let s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
  return s / 2;
}
function bounds(p, b = [Infinity, Infinity, -Infinity, -Infinity]) {
  for (let i = 0; i < p.length; i += 2) {
    if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[2]) b[2] = p[i];
    if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[3]) b[3] = p[i + 1];
  }
  return b;
}
function pathLength(p, closed) {
  let s = 0;
  for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  if (closed && p.length > 2) s += Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]);
  return s;
}
function contains(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const yi = p[i + 1], yj = p[j + 1];
    if ((yi > y) !== (yj > y) && x < (p[j] - p[i]) * (y - yi) / (yj - yi) + p[i]) c = !c;
  }
  return c;
}
function reversed(p) {
  const n = p.length, o = new Float64Array(n);
  for (let i = 0; i < n; i += 2) { o[i] = p[n - 2 - i]; o[i + 1] = p[n - 1 - i]; }
  return o;
}
function startAt(p, i) { // same closed path, starting at point i
  if (!i) return p;
  const o = new Float64Array(p.length); o.set(p.subarray(2 * i)); o.set(p.subarray(0, 2 * i), p.length - 2 * i); return o;
}
function nearestPoint(p, x, y) {
  let k = 0, best = Infinity;
  for (let i = 0; i < p.length; i += 2) { const d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2; if (d < best) { best = d; k = i / 2; } }
  return k;
}
function segmentDistance2(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
}
function distanceTo(p, closed, x, y) {
  let best = Infinity;
  for (let i = closed ? 0 : 2, j = closed ? p.length - 2 : 0; i < p.length; j = i, i += 2) {
    const d = segmentDistance2(x, y, p[j], p[j + 1], p[i], p[i + 1]); if (d < best) best = d;
  }
  return Math.sqrt(best);
}
/* Remove repeated points and points that lie on a straight run (within tol). Skipped points are all re-checked,
   so a finely divided curve never drifts away from its true shape. */
function simplify(p, closed, tol = 1e-4) {
  const n = p.length / 2, out = [];
  let last = -1;
  for (let i = 0; i < n; i++) {
    const x = p[2 * i], y = p[2 * i + 1];
    if (last >= 0 && Math.abs(x - p[2 * last]) < tol && Math.abs(y - p[2 * last + 1]) < tol) continue;
    out.push(i); last = i;
  }
  while (closed && out.length > 1 && Math.abs(p[2 * out[0]] - p[2 * out[out.length - 1]]) < tol && Math.abs(p[2 * out[0] + 1] - p[2 * out[out.length - 1] + 1]) < tol) out.pop();
  const m = out.length;
  if (m < 3) return pick(p, out);
  const keep = [out[0]];
  let a = 0;
  for (let c = 2; c <= m; c++) { // can everything between a and c be dropped?
    if (c === m && !closed) { keep.push(out[m - 1]); break; }
    const A = out[a], C = out[c % m], ax = p[2 * A], ay = p[2 * A + 1], cx = p[2 * C], cy = p[2 * C + 1];
    let ok = c - a < 60;
    for (let k = a + 1; ok && k < c; k++) if (segmentDistance2(p[2 * out[k]], p[2 * out[k] + 1], ax, ay, cx, cy) > tol * tol) ok = false;
    if (!ok) { a = c - 1; keep.push(out[a]); }
  }
  return keep.length >= (closed ? 3 : 2) ? pick(p, keep) : pick(p, out);
}
function crosses(p, q) { // do two closed paths cross?
  const n = p.length, m = q.length, b = bounds(q);
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ax = p[j], ay = p[j + 1], rx = p[i] - ax, ry = p[i + 1] - ay;
    if (Math.max(ax, p[i]) < b[0] || Math.min(ax, p[i]) > b[2] || Math.max(ay, p[i + 1]) < b[1] || Math.min(ay, p[i + 1]) > b[3]) continue;
    for (let k = 0, l = m - 2; k < m; l = k, k += 2) {
      const sx = q[k] - q[l], sy = q[k + 1] - q[l + 1], d = rx * sy - ry * sx; if (Math.abs(d) < 1e-12) continue;
      const wx = q[l] - ax, wy = q[l + 1] - ay, u = (wx * sy - wy * sx) / d, v = (wx * ry - wy * rx) / d;
      if (u > 1e-9 && u < 1 - 1e-9 && v > 1e-9 && v < 1 - 1e-9) return true;
    }
  }
  return false;
}
function pick(p, idx) { const o = new Float64Array(idx.length * 2); idx.forEach((k, i) => { o[2 * i] = p[2 * k]; o[2 * i + 1] = p[2 * k + 1]; }); return o; }
