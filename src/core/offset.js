/* Cutter-radius offsets. A region is a list of closed paths: outer edges counter-clockwise, islands clockwise.
   offset(region, d) grows it (d > 0) or shrinks it (d < 0): each edge is moved, then only the boundary of the area
   with a positive winding number is kept. Winding is worked out once per stretch between crossings, not per line. */
const GRID = 1048576; // coordinates are snapped to about a millionth of a millimetre so equal points are exactly equal
const snap = v => Math.round(v * GRID) / GRID;

function moveEdges(p, d, tol) {
  const n = p.length, out = [], r = Math.abs(d), step = r > tol ? Math.min(2 * Math.acos(1 - tol / r), Math.PI / 12) : Math.PI / 4;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, k = (i + 4) % n, bx = p[j], by = p[j + 1];
    let ux = bx - p[i], uy = by - p[i + 1], vx = p[k] - bx, vy = p[k + 1] - by; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 1e-12 || lv < 1e-12) continue;
    ux /= lu; uy /= lu; vx /= lv; vy /= lv;
    const cross = ux * vy - uy * vx, dot = ux * vx + uy * vy, ax = uy * d, ay = -ux * d;
    out.push(bx + ax, by + ay);
    if (Math.abs(cross) < 1e-9 && dot > 0) continue;
    if (cross * d > 0) { // outside of a corner: arc round it
      const a0 = Math.atan2(ay, ax), sweep = Math.atan2(cross, dot), m = Math.ceil(Math.abs(sweep) / step);
      for (let q = 1; q < m; q++) { const a = a0 + sweep * q / m; out.push(bx + r * Math.cos(a), by + r * Math.sin(a)); }
    } else out.push(bx, by); // inside of a corner: back through the corner, removed below
    out.push(bx + vy * d, by - vx * d);
  }
  return out;
}

function offset(region, d, tol = 0.01) {
  if (Math.abs(d) < 1e-9) return region.slice();
  if (d < 0 && region.length) { const b = bounds(region[0]); if (-d >= Math.min(b[2] - b[0], b[3] - b[1]) / 2) return []; }
  for (let attempt = 0; attempt < 4; attempt++) { // a hair's difference in size clears up a rare unlucky crossing
    const res = positiveArea(region.map(p => moveEdges(p, d + attempt * 1.7e-4 * (attempt & 1 ? 1 : -1), tol)));
    if (res) return res;
  }
  return positiveArea(region.map(p => moveEdges(p, d, tol)), true);
}

function positiveArea(loops, force) {
  // 1. the lines, snapped, without zero lengths
  let total = 0; for (const l of loops) total += l.length / 2;
  const X = new Float64Array(total), Y = new Float64Array(total), next = new Int32Array(total), start = [];
  let m = 0;
  for (const l of loops) {
    const s = m;
    for (let i = 0; i < l.length; i += 2) { const x = snap(l[i]), y = snap(l[i + 1]); if (m > s && X[m - 1] === x && Y[m - 1] === y) continue; X[m] = x; Y[m] = y; next[m] = m + 1; m++; }
    while (m > s + 1 && X[m - 1] === X[s] && Y[m - 1] === Y[s]) m--;
    if (m - s < 3) { m = s; continue; }
    next[m - 1] = s; start.push(s);
  }
  if (!m) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < m; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }

  // 2. a grid of the lines (for crossings) and rows of the lines (for winding), as packed lists
  const G = Math.max(1, Math.min(300, Math.ceil(Math.sqrt(m)))), cw = (x1 - x0) / G || 1, ch = (y1 - y0) / G || 1;
  const kx = 1 / cw, ky = 1 / ch, R = Math.max(1, Math.min(2048, m >> 2)), rh = (y1 - y0) / R || 1, kr = 1 / rh;
  const gx = x => { const c = (x - x0) * kx | 0; return c < 0 ? 0 : c >= G ? G - 1 : c; }, gy = y => { const c = (y - y0) * ky | 0; return c < 0 ? 0 : c >= G ? G - 1 : c; };
  const ca = new Int16Array(m), cb = new Int16Array(m), cc = new Int16Array(m), cd = new Int16Array(m), ra = new Int16Array(m), rb = new Int16Array(m);
  const at = new Int32Array(G * G + 1), rowAt = new Int32Array(R + 1);
  for (let i = 0; i < m; i++) {
    const j = next[i], xa = X[i] < X[j] ? X[i] : X[j], xb = X[i] < X[j] ? X[j] : X[i], ya = Y[i] < Y[j] ? Y[i] : Y[j], yb = Y[i] < Y[j] ? Y[j] : Y[i];
    ca[i] = gx(xa); cb[i] = gx(xb); cc[i] = gy(ya); cd[i] = gy(yb);
    ra[i] = Math.min(R - 1, (ya - y0) * kr | 0); rb[i] = Math.min(R - 1, (yb - y0) * kr | 0);
    for (let q = cc[i]; q <= cd[i]; q++) for (let p = ca[i]; p <= cb[i]; p++) at[q * G + p + 1]++;
    for (let q = ra[i]; q <= rb[i]; q++) rowAt[q + 1]++;
  }
  for (let c = 0; c < G * G; c++) at[c + 1] += at[c];
  for (let c = 0; c < R; c++) rowAt[c + 1] += rowAt[c];
  const list = new Int32Array(at[G * G]), rowList = new Int32Array(rowAt[R]), fill = at.slice(), rowFill = rowAt.slice();
  for (let i = 0; i < m; i++) {
    for (let q = cc[i]; q <= cd[i]; q++) for (let p = ca[i]; p <= cb[i]; p++) list[fill[q * G + p]++] = i;
    for (let q = ra[i]; q <= rb[i]; q++) rowList[rowFill[q]++] = i;
  }
  const winding = (x, y) => {
    if (y < y0 || y > y1) return 0;
    let w = 0; const c = Math.min(R - 1, (y - y0) * kr | 0);
    for (let q = rowAt[c]; q < rowAt[c + 1]; q++) {
      const i = rowList[q], j = next[i], ya = Y[i], yb = Y[j];
      if (ya <= y ? yb > y : yb <= y) { const s = (X[j] - X[i]) * (y - ya) - (x - X[i]) * (yb - ya); if (ya <= y) { if (s > 0) w++; } else if (s < 0) w--; }
    }
    return w;
  };

  // 3. crossings: cuts[i] = [position along line i, x, y], corner[i] = another line touches the start of line i
  const cuts = new Map(), corner = new Uint8Array(m), E = 1e-9;
  const cut = (i, u, x, y) => { const c = cuts.get(i); if (c) c.push([u, x, y]); else cuts.set(i, [[u, x, y]]); };
  for (let c = 0; c < G * G; c++) {
    const from = at[c], to = at[c + 1]; if (to - from < 2) continue;
    const cx = c % G, cy = (c - cx) / G;
    for (let a = from; a < to; a++) {
      const i = list[a], i2 = next[i], ax = X[i], ay = Y[i], rx = X[i2] - ax, ry = Y[i2] - ay;
      const l0 = Math.min(ax, X[i2]), l1 = Math.max(ax, X[i2]), l2 = Math.min(ay, Y[i2]), l3 = Math.max(ay, Y[i2]);
      for (let b = a + 1; b < to; b++) {
        const j = list[b], j2 = next[j]; if (i2 === j || j2 === i) continue;
        const bx = X[j], by = Y[j], ex = X[j2], ey = Y[j2];
        const m0 = bx < ex ? bx : ex, m2 = by < ey ? by : ey;
        if (m0 > l1 || (bx > ex ? bx : ex) < l0 || m2 > l3 || (by > ey ? by : ey) < l2) continue;
        if ((ca[i] > ca[j] ? ca[i] : ca[j]) !== cx || (cc[i] > cc[j] ? cc[i] : cc[j]) !== cy) continue; // seen in another cell
        const qx = ex - bx, qy = ey - by, den = rx * qy - ry * qx;
        if (Math.abs(den) < 1e-14) continue;
        const wx = bx - ax, wy = by - ay, u = (wx * qy - wy * qx) / den, v = (wx * ry - wy * rx) / den;
        if (u < -E || u > 1 + E || v < -E || v > 1 + E) continue;
        const ue = u < E ? 0 : u > 1 - E ? 1 : -1, ve = v < E ? 0 : v > 1 - E ? 1 : -1;
        const pi = ue < 0 ? -1 : ue ? i2 : i, pj = ve < 0 ? -1 : ve ? j2 : j;
        const px = pi >= 0 ? X[pi] : pj >= 0 ? X[pj] : snap(ax + rx * u), py = pi >= 0 ? Y[pi] : pj >= 0 ? Y[pj] : snap(ay + ry * u);
        if (pi >= 0) corner[pi] = 1; else cut(i, u, px, py);
        if (pj >= 0) corner[pj] = 1; else cut(j, v, px, py);
      }
    }
  }

  // 4. walk each loop in stretches between crossings; keep the stretches with inside on the left and outside on the right
  const kept = [], stretch = (pts) => {
    let best = 0, k = 0; for (let i = 2; i < pts.length; i += 2) { const l = (pts[i] - pts[i - 2]) ** 2 + (pts[i + 1] - pts[i - 1]) ** 2; if (l > best) { best = l; k = i; } }
    if (!best) return false;
    const l = Math.sqrt(best), e = Math.min(1e-4, l * 0.01), dx = pts[k] - pts[k - 2], dy = pts[k + 1] - pts[k - 1], x = (pts[k] + pts[k - 2]) / 2, y = (pts[k + 1] + pts[k - 1]) / 2;
    return winding(x + dy / l * e, y - dx / l * e) <= 0 && winding(x - dy / l * e, y + dx / l * e) > 0;
  };
  const done = [];
  for (const s of start) {
    let first = -1; let i = s; do { if (corner[i] || cuts.has(i)) { first = i; break; } i = next[i]; } while (i !== s);
    if (first < 0) { const pts = []; i = s; do { pts.push(X[i], Y[i]); i = next[i]; } while (i !== s); pts.push(X[s], Y[s]); if (stretch(pts)) { pts.length -= 2; done.push(pts); } continue; }
    let pts = null, lead = null; // lead = the part before the first crossing, joined on at the end
    const close = (x, y) => { if (pts) { pts.push(x, y); if (stretch(pts)) kept.push(pts); } pts = [x, y]; };
    if (corner[first]) pts = [X[first], Y[first]]; else lead = [X[first], Y[first]];
    i = first;
    do {
      const c = cuts.get(i); if (c) { c.sort((a, b) => a[0] - b[0]); for (const q of c) { if (pts) close(q[1], q[2]); else { lead.push(q[1], q[2]); pts = [q[1], q[2]]; } } }
      i = next[i];
      if (i !== first) { if (corner[i]) close(X[i], Y[i]); else pts.push(X[i], Y[i]); }
    } while (i !== first);
    if (lead) { for (const v of lead) pts.push(v); } else pts.push(X[first], Y[first]);
    if (stretch(pts)) kept.push(pts);
  }

  // 5. join the kept stretches into loops; where several meet, turn as far right as possible
  const from = new Map(), key = (x, y) => x + ',' + y, taken = new Uint8Array(kept.length); let broken = 0;
  kept.forEach((p, i) => { const k = key(p[0], p[1]), l = from.get(k); if (l) l.push(i); else from.set(k, [i]); });
  for (let i = 0; i < kept.length; i++) {
    if (taken[i]) continue;
    const loop = [], home = key(kept[i][0], kept[i][1]); let cur = i;
    for (;;) {
      taken[cur] = 1; const p = kept[cur], n = p.length; for (let k = 0; k < n - 2; k++) loop.push(p[k]);
      const here = key(p[n - 2], p[n - 1]); if (here === home) { done.push(loop); break; }
      const dx = p[n - 2] - p[n - 4], dy = p[n - 1] - p[n - 3]; let best = -1, turn = Infinity;
      for (const j of from.get(here) || []) { if (taken[j]) continue; const q = kept[j], ex = q[2] - q[0], ey = q[3] - q[1], a = Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey); if (a < turn) { turn = a; best = j; } }
      if (best < 0) { broken += pathLength(Float64Array.from(loop), false); break; }
      cur = best;
    }
  }
  if (broken > 0.02 && !force) return null;
  const out = [];
  for (const l of done) { const p = simplify(Float64Array.from(l), true, 2e-4); if (p.length >= 6 && Math.abs(area(p)) > 1e-6) out.push(p); }
  return out;
}
