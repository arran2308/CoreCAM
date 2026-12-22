const cutterText = c => c.type === 'vbit' ? `${+c.angle.toFixed(1)}° V-bit, ${+c.dia.toFixed(3)} mm wide${c.tipD > 0 ? `, ${+c.tipD.toFixed(2)} mm tip` : ''}` : `${+c.dia.toFixed(3)} mm end mill, ${c.flutes} flute${c.flutes === 1 ? '' : 's'}`;
const speedText = f => { const r = Math.round(f.rpm).toLocaleString('en-GB'); return f.dial ? `dial ${f.dial} (${r} rpm)` : `${r} rpm`; };
function fileNotes(job, file, i, count) {
  const f = file.feeds, t = job.text, out = [`Made with CoreCAM ${t.version}`, `File ${i + 1} of ${count}: ${cutterText(file.cutter).replace('°', ' degree')}`, `Part: ${t.part}`, `Machine: ${t.machine}`, `Material: ${t.material}, ${job.thickness} mm thick, at least ${t.stock}`,
    `Speed: ${speedText(f)}. Feed ${f.feed} mm/min, plunge ${f.plunge} mm/min, depth per pass ${f.stepdown} mm`, `Zero: X0 Y0 = ${t.zero}. Z0 = top of the material`];
  if (count > 1) out.push(i ? 'Fit this cutter and set Z zero again on top of the material. Do not change X or Y zero' : 'Keep the same X and Y zero for every file of this job');
  return out;
}

/* G-code for one cutter, with the same moves as numbers for the preview, and a run-time estimate.
   moves = Float64Array [x, y, z, feed] per move (feed 0 = rapid); times = minutes at the end of each move. */
function writeProgram(job, file, index, count) {
  const m = job.machine, c = file.cutter, F = file.feeds, [ox, oy] = job.origin, safe = m.safeZ, ddcs = m.post === 'ddcs';
  const lines = []; let moves = new Float64Array(16384), n = 0, X = 0, Y = 0, Z = safe, last = -1;
  const fmt = v => { // millimetres with up to three decimals
    let k = Math.round(v * 1000); if (!k) return '0'; let s = ''; if (k < 0) { s = '-'; k = -k; }
    const f = k % 1000; s += (k - f) / 1000; return f ? s + '.' + (f % 100 ? f % 10 ? String(f).padStart(3, '0') : String(f / 10).padStart(2, '0') : f / 100) : s;
  };
  const go = (x, y, z, feed) => {
    let s = feed ? 'G1' : 'G0'; const l = s.length; x += ox; y += oy;
    if (Math.abs(x - X) > 1e-6) { s += ' X' + fmt(x); X = x; }
    if (Math.abs(y - Y) > 1e-6) { s += ' Y' + fmt(y); Y = y; }
    if (Math.abs(z - Z) > 1e-6) { s += ' Z' + fmt(z); Z = z; }
    if (s.length === l) return;
    if (feed && (feed = Math.round(feed)) !== last) { s += ' F' + feed; last = feed; }
    lines.push(s);
    if (n + 4 > moves.length) { const b = new Float64Array(moves.length * 2); b.set(moves); moves = b; }
    moves[n++] = X; moves[n++] = Y; moves[n++] = Z; moves[n++] = feed;
  };
  const px = () => X - ox, py = () => Y - oy, up = z => go(px(), py(), z, 0), over = (x, y) => go(x, y, Z, 0), down = z => go(px(), py(), z, F.plunge);
  const rampTan = Math.tan(Math.max(1, Math.min(45, F.ramp || 5)) * Math.PI / 180);

  const ruler = xy => { const k = xy.length / 2, cum = new Float64Array(k + 1); for (let i = 1; i <= k; i++) { const a = 2 * (i - 1), b = 2 * (i % k); cum[i] = cum[i - 1] + Math.hypot(xy[b] - xy[a], xy[b + 1] - xy[a + 1]); } return { xy, n: k, cum, L: cum[k] }; };
  const at = (R, s) => { let lo = 0, hi = R.n; while (hi - lo > 1) { const q = (lo + hi) >> 1; if (R.cum[q] <= s) lo = q; else hi = q; } return lo; };

  /* Go round a closed path from distance s: slope down from z0 to z1, then one full lap at z1. Over a tab the cutter
     lifts to tabZ. Returns the distance it stopped at. */
  const lap = (R, s, z0, z1, tabs, tabZ, straight) => {
    const drop = z0 - z1; let ramp = 0;
    if (drop > 1e-6) { if (straight) go(px(), py(), z1, F.plunge); else ramp = Math.min(drop / rampTan, 2 * R.L); }
    const total = ramp + R.L, slow = ramp ? Math.max(20, Math.min(F.feed * 0.7, F.plunge * Math.hypot(ramp, drop) / drop)) : 0;
    let done = 0, i = at(R, s);
    while (done < total - 1e-7) {
      let step = R.cum[i + 1] - s; if (step < 1e-9) { i++; if (i >= R.n) { i = 0; s = 0; } continue; }
      if (done < ramp - 1e-9) step = Math.min(step, ramp - done);
      step = Math.min(step, total - done);
      let inTab = false;
      if (tabs) for (const [a, b] of tabs) for (const e of [a, b]) { const d = ((e - s) % R.L + R.L) % R.L; if (d > 1e-7 && d < step) step = d; }
      if (tabs) { const mid = s + step / 2; for (const [a, b] of tabs) if ((mid > a && mid < b) || (mid + R.L > a && mid + R.L < b) || (mid - R.L > a && mid - R.L < b)) inTab = true; }
      const za = done < ramp ? z0 - drop * done / ramp : z1, zb = done + step < ramp - 1e-9 ? z0 - drop * (done + step) / ramp : z1;
      const from = inTab ? Math.max(za, tabZ) : za, to = inTab ? Math.max(zb, tabZ) : zb;
      if (from > Z + 1e-6) go(px(), py(), from, F.feed); else if (from < Z - 1e-6) down(from);
      s += step; done += step;
      const t = (s - R.cum[i]) / (R.cum[i + 1] - R.cum[i]), a = 2 * i, b = 2 * ((i + 1) % R.n);
      go(R.xy[a] + (R.xy[b] - R.xy[a]) * t, R.xy[a + 1] + (R.xy[b + 1] - R.xy[a + 1]) * t, to, done <= ramp + 1e-9 ? slow : F.feed);
      if (s >= R.cum[i + 1] - 1e-9) { i++; if (i >= R.n) { i = 0; s = 0; } }
    }
    return s;
  };
  // tabs: evenly spaced, each moved to the straightest nearby stretch, where it is easiest to clean off
  const placeTabs = R => {
    let w = m.tabWidth + c.dia, k = Math.min(m.tabCount, Math.floor(R.L / (w * 2.5)));
    if (k < 2) { w = Math.min(m.tabWidth, 3) + c.dia; k = Math.min(m.tabCount, 2, Math.floor(R.L / (w * 2))); }
    const turn = new Float64Array(R.n);
    for (let i = 0; i < R.n; i++) { const a = 2 * ((i + R.n - 1) % R.n), b = 2 * i, e = 2 * ((i + 1) % R.n), p = R.xy; turn[i] = Math.abs(Math.atan2((p[b] - p[a]) * (p[e + 1] - p[b + 1]) - (p[b + 1] - p[a + 1]) * (p[e] - p[b]), (p[b] - p[a]) * (p[e] - p[b]) + (p[b + 1] - p[a + 1]) * (p[e + 1] - p[b + 1]))); }
    const bend = (a, b) => { let t = 0; for (let i = at(R, a) + 1; i < R.n && R.cum[i] < b; i++) t += turn[i]; return t; };
    const out = [];
    for (let q = 0; q < k; q++) {
      const mid = R.L * (q + 0.5) / k, room = Math.max(0, R.L / k / 2 - w); let best = mid, least = Infinity;
      for (let j = 0; j <= 12; j++) { const d = (j & 1 ? 1 : -1) * Math.ceil(j / 2) / 6 * room, t = bend(mid + d - w / 2, mid + d + w / 2) + Math.abs(d) * 1e-4; if (t < least - 1e-9) { least = t; best = mid + d; } }
      out.push([best - w / 2, best + w / 2]);
    }
    return out;
  };
  const project = (R, x, y) => { let s = 0, best = Infinity; for (let i = 0; i < R.n; i++) { const a = 2 * i, b = 2 * ((i + 1) % R.n), dx = R.xy[b] - R.xy[a], dy = R.xy[b + 1] - R.xy[a + 1], l = dx * dx + dy * dy; let t = l ? ((x - R.xy[a]) * dx + (y - R.xy[a + 1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t)); const d = (R.xy[a] + dx * t - x) ** 2 + (R.xy[a + 1] + dy * t - y) ** 2; if (d < best) { best = d; s = R.cum[i] + t * Math.sqrt(l); } } return s; };
  const pointAt = (R, s) => { s = (s % R.L + R.L) % R.L; const i = at(R, s), t = (s - R.cum[i]) / (R.cum[i + 1] - R.cum[i] || 1), a = 2 * i, b = 2 * ((i + 1) % R.n); return [R.xy[a] + (R.xy[b] - R.xy[a]) * t, R.xy[a + 1] + (R.xy[b + 1] - R.xy[a + 1]) * t]; };

  const strip = t => String(t).replace(/[^\x20-\x7E]/g, '').replace(/[()]/g, '');
  lines.push(ddcs ? '(CoreCAM - G-code for DDCS Expert)' : '(CoreCAM - GRBL G-code)', '');
  for (const t of fileNotes(job, file, index, count)) lines.push('(' + strip(t) + ')');
  lines.push(ddcs ? 'G21 G90 G17 G40 G49 G80' : 'G21 G90 G94 G17'); if (ddcs) lines.push('G54');
  lines.push('G0 Z' + fmt(safe));
  if (m.spindleControl) lines.push('M3 S' + Math.round(F.rpm), 'G4 P' + (ddcs ? Math.round(m.spinup * 1000) : m.spinup));

  const tabZ = -(job.thickness - Math.min(m.tabHeight, job.thickness / 2)), loose = [];
  const passes = (top, depth) => { const k = Math.max(1, Math.ceil((depth - top) / F.stepdown - 1e-9)); return Array.from({ length: k }, (_, i) => top + (depth - top) * (i + 1) / k); };
  const finish = (g, roughs) => { // one light lap at full depth, entered and left through the slot that is already cut
    for (const l of g.finish || []) {
      const W = ruler(l.xy); let from = null, best = Infinity;
      for (const q of roughs) { const d = distanceTo(q.R.xy, true, l.xy[0], l.xy[1]); if (d < best) { best = d; from = q; } }
      const k = from.tabs ? 0 : nearestPoint(from.R.xy, l.xy[0], l.xy[1]), inX = from.R.xy[2 * k], inY = from.R.xy[2 * k + 1], s = project(W, inX, inY) % W.L;
      const own = from.tabs && from.tabs.map(([a, b]) => { const q = project(W, ...pointAt(from.R, (a + b) / 2)), h = (b - a) / 2; return [q - h, q + h]; });
      up(safe); over(inX, inY); up(-g.top + 0.5); down(-g.depth);
      const p = pointAt(W, s); go(p[0], p[1], Z, F.feed); lap(W, s, Z, Z, own, tabZ); go(inX, inY, Z, F.feed);
    }
  };
  for (const g of file.groups) {
    lines.push(`(${job.cutNames[g.type]}, ${strip(job.labels[g.shape] || 'shape')}, ${fmt(g.depth)} mm deep)`);
    if (g.type === 'vcarve') {
      let done = 0;
      for (const level of passes(0, g.depth)) {
        let on = false;
        for (const q of g.rings) {
          if (q.z <= done + 1e-6) continue;
          const z = -Math.min(q.z, level);
          for (const raw of q.loops) {
            const xy = startAt(raw, on ? nearestPoint(raw, px(), py()) : 0);
            if (on && Math.hypot(xy[0] - px(), xy[1] - py()) < g.gap * 4 && isClear(g.region, px(), py(), xy[0], xy[1])) go(xy[0], xy[1], z, F.feed);
            else { up(Math.min(safe, 1)); over(xy[0], xy[1]); if (done > 0.2) up(-done + 0.2); down(z); }
            for (let i = 2; i <= xy.length; i += 2) go(xy[i % xy.length], xy[(i + 1) % xy.length], z, F.feed);
            on = true;
          }
        }
        done = level;
      }
    } else if (g.type === 'pocket') {
      let floor = g.top;
      for (const d of passes(g.top, g.depth)) {
        let on = false;
        for (const l of g.loops) {
          const xy = startAt(l.xy, on ? nearestPoint(l.xy, px(), py()) : 0), clear = on && isClear(g.clear, px(), py(), xy[0], xy[1]);
          if (clear && Math.hypot(xy[0] - px(), xy[1] - py()) < F.stepover * 1.6) { go(xy[0], xy[1], -d, F.feed); lap(ruler(xy), 0, -d, -d); }
          else { up(clear ? Math.min(safe, -floor + 1) : safe); over(xy[0], xy[1]); up(-floor + 0.5); down(-floor); lap(ruler(xy), 0, -floor, -d); }
          on = true;
        }
        floor = d;
      }
      finish(g, g.clear.map(xy => ({ R: ruler(xy) })));
    } else { const roughs = []; for (const l of g.loops) {
      up(safe); over(l.xy[0], l.xy[1]); up(-g.top + 0.5);
      if (!l.closed) { // an open line is cut back and forth
        let xy = l.xy;
        for (const d of passes(0, g.depth)) { down(-d); for (let i = 2; i < xy.length; i += 2) go(xy[i], xy[i + 1], -d, F.feed); xy = reversed(xy); }
        continue;
      }
      const R = ruler(l.xy); let tabs = null, s = 0, z = -g.top;
      if (g.tabs) { tabs = placeTabs(R); if (!tabs.length) { tabs = null; if (g.type === 'outside') loose.push(g.shape); } }
      down(z);
      for (const d of passes(g.top, g.depth)) { s = lap(R, s, z, -d, tabs, tabZ); z = -d; }
      roughs.push({ R, tabs });
    } if (roughs.length) finish(g, roughs); }
    up(safe);
  }
  if (m.spindleControl) lines.push('M5');
  if (Math.abs(X) > 1e-6 || Math.abs(Y) > 1e-6) go(-ox, -oy, Z, 0);
  lines.push(ddcs ? 'M30' : 'M2');
  moves = moves.slice(0, n);
  const times = estimate(moves, safe, m), minutes = (times.length ? times[times.length - 1] : 0) + (m.spindleControl ? m.spinup / 60 : 0), sec = Math.round(minutes * 60);
  lines[1] = `(Estimated run time ${Math.floor(sec / 60)} min ${sec % 60} s)`;
  return { gcode: lines.join('\n') + '\n', moves, times, minutes, loose };
}

// Can the cutter go straight from a to b without leaving the area it is allowed in?
function isClear(region, ax, ay, bx, by) {
  if (!region || !region.length) return false;
  let w = 0; const x = (ax + bx) / 2, y = (ay + by) / 2;
  for (const p of region) {
    if (contains(p, x, y)) w += area(p) > 0 ? 1 : -1;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const cx = p[j], cy = p[j + 1], dx = p[i] - cx, dy = p[i + 1] - cy, d = (bx - ax) * dy - (by - ay) * dx; if (Math.abs(d) < 1e-12) continue;
      const u = ((cx - ax) * dy - (cy - ay) * dx) / d, v = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
      if (u > 1e-4 && u < 1 - 1e-4 && v >= 0 && v <= 1) return false;
    }
  }
  return w > 0;
}

/* Run time the way GRBL plans it: limits per axis, slowing for corners, and never faster than it can stop from within
   the 15 moves it has read ahead (which is what slows down long runs of very short moves). */
function estimate(moves, safe, m) {
  const n = moves.length / 4, times = new Float64Array(n), ahead = 15, A = m.accel, V = m.rapid, jd = m.jd;
  const L = new Float64Array(n), ux = new Float64Array(n), uy = new Float64Array(n), uz = new Float64Array(n), vm = new Float64Array(n), ac = new Float64Array(n), vj = new Float64Array(n + 1);
  let x = 0, y = 0, z = safe;
  const axis = (v, a, b, c) => v / Math.max(Math.abs(a), Math.abs(b), Math.abs(c), 1e-9);
  for (let i = 0; i < n; i++) {
    const k = 4 * i, dx = moves[k] - x, dy = moves[k + 1] - y, dz = moves[k + 2] - z, l = Math.hypot(dx, dy, dz) || 1e-9, f = moves[k + 3];
    x = moves[k]; y = moves[k + 1]; z = moves[k + 2]; L[i] = l; ux[i] = dx / l; uy[i] = dy / l; uz[i] = dz / l;
    const most = axis(V, ux[i], uy[i], uz[i]); vm[i] = (f ? Math.min(f, most) : most) / 60; ac[i] = axis(A, ux[i], uy[i], uz[i]);
    if (i) {
      const cos = -(ux[i - 1] * ux[i] + uy[i - 1] * uy[i] + uz[i - 1] * uz[i]); let v = 0;
      if (cos < -0.999999) v = Infinity;
      else if (cos < 0.999999) { const a = ux[i] - ux[i - 1], b = uy[i] - uy[i - 1], c = uz[i] - uz[i - 1], q = Math.hypot(a, b, c), s = Math.sqrt(0.5 * (1 - cos)); v = Math.sqrt(axis(A, a / q, b / q, c / q) * jd * s / (1 - s)); }
      vj[i] = Math.min(v, vm[i], vm[i - 1]);
    }
  }
  let v0 = 0, t = 0;
  for (let i = 0; i < n; i++) {
    let v = 0; for (let j = Math.min(n - 1, i + ahead - 1); j > i; j--) v = Math.min(vj[j], Math.sqrt(v * v + 2 * ac[j] * L[j]));
    const a = ac[i], l = L[i], v1 = Math.min(v, Math.sqrt(v0 * v0 + 2 * a * l)), top = Math.sqrt((2 * a * l + v0 * v0 + v1 * v1) / 2);
    if (top <= vm[i]) t += Math.max(0, top - v0) / a + Math.max(0, top - v1) / a;
    else t += Math.max(0, vm[i] - v0) / a + Math.max(0, vm[i] - v1) / a + Math.max(0, l - (2 * vm[i] ** 2 - v0 * v0 - v1 * v1) / (2 * a)) / vm[i];
    times[i] = t / 60; v0 = v1;
  }
  return times;
}
