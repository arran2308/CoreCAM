/* CoreCAM - geometry and G-code engine (no dependencies). All lengths in mm after import. */
const CNC = (() => {
  'use strict';
  const TAU = Math.PI * 2;

  /* ---------------- DXF reading ---------------- */
  function readPairs(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const out = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = parseInt(lines[i].trim(), 10);
      if (isNaN(code)) { i -= 1; continue; } // resync on junk
      out.push([code, lines[i + 1].trim()]);
    }
    return out;
  }

  // Split a run of pairs into entity records: {type, g:[[code,val],...]}
  function toRecords(pairs, from, to) {
    const recs = [];
    let cur = null;
    for (let i = from; i < to; i++) {
      const [c, v] = pairs[i];
      if (c === 0) { cur = { type: v.toUpperCase(), g: [] }; recs.push(cur); }
      else if (cur) cur.g.push([c, v]);
    }
    return recs;
  }
  const num = (g, code, def = 0) => { for (const [c, v] of g) if (c === code) return parseFloat(v); return def; };
  const str = (g, code, def = '') => { for (const [c, v] of g) if (c === code) return v; return def; };
  const all = (g, code) => g.filter(p => p[0] === code).map(p => parseFloat(p[1]));

  function parseDXF(text) {
    if (/^AutoCAD Binary DXF/.test(text)) throw new Error('This is a binary DXF. Please export it again as an ASCII (text) DXF.');
    const pairs = readPairs(text);
    let insunits = 0, section = null, secStart = 0;
    const sections = {};
    for (let i = 0; i < pairs.length; i++) {
      const [c, v] = pairs[i];
      if (c === 0 && v === 'SECTION' && pairs[i + 1] && pairs[i + 1][0] === 2) { section = pairs[i + 1][1]; secStart = i + 2; i++; continue; }
      if (c === 0 && v === 'ENDSEC') { if (section) sections[section] = [secStart, i]; section = null; continue; }
      if (section === 'HEADER' && c === 9 && v === '$INSUNITS') { const n = pairs[i + 1]; if (n) insunits = parseInt(n[1], 10) || 0; }
    }
    if (!sections.ENTITIES) {
      if (pairs.length < 4) throw new Error('This file is empty or is not a DXF drawing.');
      // some exporters omit sections: treat whole file as entities
      sections.ENTITIES = [0, pairs.length];
    }
    // blocks
    const blocks = {};
    if (sections.BLOCKS) {
      const recs = toRecords(pairs, sections.BLOCKS[0], sections.BLOCKS[1]);
      let cur = null;
      for (const r of recs) {
        if (r.type === 'BLOCK') { cur = { name: str(r.g, 2), base: [num(r.g, 10), num(r.g, 20)], ents: [] }; blocks[cur.name] = cur; }
        else if (r.type === 'ENDBLK') cur = null;
        else if (cur) cur.ents.push(r);
      }
    }
    const ents = toRecords(pairs, sections.ENTITIES[0], sections.ENTITIES[1]);
    return { insunits, blocks, ents };
  }

  /* ---------------- Flattening entities into polylines ---------------- */
  function arcSteps(r, sweep, tol) {
    if (r <= 0) return 1;
    const a = r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / r)) : Math.PI / 4;
    return Math.max(2, Math.ceil(Math.abs(sweep) / Math.min(a, Math.PI / 18)));
  }
  function arcPts(cx, cy, r, a0, sweep, tol, out) {
    const n = arcSteps(r, sweep, tol);
    for (let i = 0; i <= n; i++) { const a = a0 + sweep * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  }
  function bulgeSeg(p, q, bulge, tol, out) { // appends points after p up to q
    if (Math.abs(bulge) < 1e-9) { out.push([q[0], q[1]]); return; }
    const sweep = 4 * Math.atan(bulge);
    const dx = q[0] - p[0], dy = q[1] - p[1], chord = Math.hypot(dx, dy);
    if (chord < 1e-12) return;
    const r = chord / (2 * Math.sin(Math.abs(sweep) / 2));
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const h = r * Math.cos(Math.abs(sweep) / 2); // centre distance from chord
    const s = Math.sign(sweep);
    const cx = mx - s * h * dy / chord, cy = my + s * h * dx / chord;
    const a0 = Math.atan2(p[1] - cy, p[0] - cx);
    const tmp = arcPts(cx, cy, r, a0, sweep, tol, []);
    for (let i = 1; i < tmp.length; i++) out.push(tmp[i]);
    out[out.length - 1] = [q[0], q[1]];
  }
  function nurbs(deg, knots, ctrl, weights, samples) {
    const n = ctrl.length;
    if (n < 2) return ctrl.slice();
    if (!knots || knots.length !== n + deg + 1) { // build clamped uniform
      knots = [];
      for (let i = 0; i <= deg; i++) knots.push(0);
      for (let i = 1; i < n - deg; i++) knots.push(i);
      for (let i = 0; i <= deg; i++) knots.push(Math.max(1, n - deg));
    }
    const w = weights && weights.length === n ? weights : ctrl.map(() => 1);
    const t0 = knots[deg], t1 = knots[n];
    const out = [];
    for (let s = 0; s <= samples; s++) {
      let t = t0 + (t1 - t0) * s / samples;
      if (s === samples) t = t1 - 1e-10 * (t1 - t0);
      let k = deg; while (k < n - 1 && t >= knots[k + 1]) k++;
      const d = [];
      for (let j = 0; j <= deg; j++) { const c = ctrl[k - deg + j], ww = w[k - deg + j]; d.push([c[0] * ww, c[1] * ww, ww]); }
      for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
        const i = k - deg + j, den = knots[i + deg - r + 1] - knots[i];
        const a = den === 0 ? 0 : (t - knots[i]) / den;
        for (let m = 0; m < 3; m++) d[j][m] = (1 - a) * d[j - 1][m] + a * d[j][m];
      }
      out.push([d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]);
    }
    return out;
  }

  // returns {paths:[{pts,closed}], skipped:{TYPE:count}}
  function flatten(doc, scale, tol) {
    const paths = [], skipped = {};
    const tolD = tol / scale;
    const emit = (pts, closed, xf) => {
      if (pts.length < 2) return;
      paths.push({ pts: pts.map(p => xf(p)), closed });
    };
    const ident = p => [p[0] * scale, p[1] * scale];
    function doEnts(ents, xf, depth) {
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i], g = e.g;
        const ext = num(g, 230, 1);
        const xfo = ext < 0 ? (p => xf([-p[0], p[1]])) : xf;
        switch (e.type) {
          case 'LINE': emit([[num(g, 10), num(g, 20)], [num(g, 11), num(g, 21)]], false, xf); break;
          case 'CIRCLE': {
            const r = num(g, 40); if (r <= 0) break;
            const p = arcPts(num(g, 10), num(g, 20), r, 0, TAU, tolD, []); p.pop();
            emit(p, true, xfo); break;
          }
          case 'ARC': {
            const r = num(g, 40); let a0 = num(g, 50), a1 = num(g, 51);
            while (a1 <= a0) a1 += 360;
            emit(arcPts(num(g, 10), num(g, 20), r, a0 * Math.PI / 180, (a1 - a0) * Math.PI / 180, tolD, []), false, xfo); break;
          }
          case 'ELLIPSE': {
            const cx = num(g, 10), cy = num(g, 20), mx = num(g, 11), my = num(g, 21), ratio = num(g, 40, 1);
            let t0 = num(g, 41, 0), t1 = num(g, 42, TAU);
            while (t1 <= t0) t1 += TAU;
            const full = Math.abs(t1 - t0 - TAU) < 1e-6;
            const R = Math.hypot(mx, my), n = arcSteps(R, t1 - t0, tolD);
            const pts = [];
            for (let k = 0; k <= n; k++) {
              const t = t0 + (t1 - t0) * k / n, c = Math.cos(t), s = Math.sin(t) * ratio;
              pts.push([cx + mx * c - my * s, cy + my * c + mx * s]);
            }
            if (full) pts.pop();
            emit(pts, full, ext < 0 ? xfo : xf); break;
          }
          case 'LWPOLYLINE': {
            const verts = []; let cur = null;
            for (const [c, v] of g) {
              if (c === 10) { cur = [parseFloat(v), 0, 0]; verts.push(cur); }
              else if (c === 20 && cur) cur[1] = parseFloat(v);
              else if (c === 42 && cur) cur[2] = parseFloat(v);
            }
            const closed = (num(g, 70) & 1) === 1;
            polyFromVerts(verts, closed, xfo); break;
          }
          case 'POLYLINE': {
            const flags = num(g, 70);
            const verts = []; let j = i + 1;
            for (; j < ents.length && ents[j].type === 'VERTEX'; j++) {
              const vg = ents[j].g; if (num(vg, 70) & 16) continue; // spline frame control point
              verts.push([num(vg, 10), num(vg, 20), num(vg, 42)]);
            }
            if (j < ents.length && ents[j].type === 'SEQEND') j++;
            i = j - 1;
            if (flags & (16 | 64)) { skipped['3D MESH'] = (skipped['3D MESH'] || 0) + 1; break; }
            polyFromVerts(verts, (flags & 1) === 1, xfo); break;
          }
          case 'SPLINE': {
            const deg = num(g, 71, 3), flags = num(g, 70);
            const knots = all(g, 40), xs = all(g, 10), ys = all(g, 20), wts = all(g, 41);
            const fx = all(g, 11), fy = all(g, 21);
            let pts;
            if (xs.length >= 2) {
              const ctrl = xs.map((x, k) => [x, ys[k] || 0]);
              let size = 0; for (let k = 1; k < ctrl.length; k++) size += Math.hypot(ctrl[k][0] - ctrl[k - 1][0], ctrl[k][1] - ctrl[k - 1][1]);
              const samples = Math.min(4000, Math.max(ctrl.length * 12, Math.ceil(size / Math.max(tolD * 20, 1e-6))));
              pts = nurbs(deg, knots, ctrl, wts, samples);
            } else pts = fx.map((x, k) => [x, fy[k] || 0]);
            let closed = (flags & 1) === 1;
            if (pts.length > 2) {
              const a = pts[0], b = pts[pts.length - 1];
              if (Math.hypot(a[0] - b[0], a[1] - b[1]) < tolD) { closed = true; pts.pop(); }
            }
            emit(pts, closed, xfo); break;
          }
          case 'INSERT': {
            const b = doc.blocks[str(g, 2)];
            if (!b || depth > 8) break;
            const ix = num(g, 10), iy = num(g, 20), sx = num(g, 41, 1), sy = num(g, 42, 1), rot = num(g, 50) * Math.PI / 180;
            const cs = Math.cos(rot), sn = Math.sin(rot);
            const cols = Math.max(1, num(g, 70, 1)), rows = Math.max(1, num(g, 71, 1)), dcx = num(g, 44), dry = num(g, 45);
            for (let rr = 0; rr < rows; rr++) for (let cc = 0; cc < cols; cc++) {
              const ox = cc * dcx, oy = rr * dry;
              const bx = p => {
                const x = (p[0] - b.base[0]) * sx + ox, y = (p[1] - b.base[1]) * sy + oy;
                return xfo([ix + x * cs - y * sn, iy + x * sn + y * cs]);
              };
              doEnts(b.ents, bx, depth + 1);
            }
            break;
          }
          case 'POINT': case 'VERTEX': case 'SEQEND': case 'ATTRIB': case 'ATTDEF': case 'VIEWPORT': break;
          case 'DIMENSION': case 'HATCH': case 'SOLID': case 'LEADER': case 'MLEADER':
            skipped[e.type] = (skipped[e.type] || 0) + 1; break;
          default: skipped[e.type] = (skipped[e.type] || 0) + 1;
        }
      }
      function polyFromVerts(verts, closed, xfx) {
        if (verts.length < 2) return;
        const pts = [[verts[0][0], verts[0][1]]];
        const n = verts.length;
        for (let k = 0; k < (closed ? n : n - 1); k++) {
          const p = verts[k], q = verts[(k + 1) % n];
          bulgeSeg([pts[pts.length - 1][0], pts[pts.length - 1][1]], q, p[2], tolD, pts);
        }
        if (closed) pts.pop();
        emit(pts, closed, xfx);
      }
    }
    doEnts(doc.ents, ident, 0);
    return { paths, skipped };
  }

  /* ---------------- Basic geometry ---------------- */
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function area(pts) { let s = 0; for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function bbox(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; }
  function pathLen(pts, closed) { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); if (closed && pts.length > 1) s += dist(pts[pts.length - 1], pts[0]); return s; }
  function inside(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function cleanPts(pts, closed, eps = 1e-4) {
    const out = [];
    for (const p of pts) if (!out.length || dist(out[out.length - 1], p) > eps) out.push(p);
    if (closed) while (out.length > 1 && dist(out[0], out[out.length - 1]) <= eps) out.pop();
    // drop collinear points
    let changed = true;
    while (changed && out.length > (closed ? 3 : 2)) {
      changed = false;
      for (let i = closed ? 0 : 1; i < (closed ? out.length : out.length - 1); i++) {
        const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
        const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const L = dist(a, c);
        if (L > 0 && Math.abs(cr) / L < 1e-5 && ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) >= 0) { out.splice(i, 1); changed = true; i--; if (out.length <= (closed ? 3 : 2)) break; }
      }
    }
    return out;
  }

  /* ---------------- Join loose lines into shapes ---------------- */
  function buildShapes(paths, joinTol, nearTol) {
    const notes = [];
    // remove exact duplicates (very common in school CAD exports)
    const seen = new Set(), uniq = [];
    let dups = 0;
    for (const p of paths) {
      const pts = cleanPts(p.pts, p.closed);
      if (pts.length < 2 || (p.closed && pts.length < 3)) continue;
      const r = q => q.map(v => (Math.round(v[0] * 100) / 100) + ',' + (Math.round(v[1] * 100) / 100));
      let k1 = r(pts), k2 = r(pts.slice().reverse());
      const key = (p.closed ? 'c' : 'o') + [k1.slice().sort().join(';'), k1.length].join('|');
      const keyO = p.closed ? key : 'o' + (k1.join(';') < k2.join(';') ? k1.join(';') : k2.join(';'));
      if (seen.has(keyO)) { dups++; continue; }
      seen.add(keyO); uniq.push({ pts, closed: p.closed });
    }
    if (dups) notes.push({ level: 'info', text: `Removed ${dups} duplicate line${dups > 1 ? 's' : ''} drawn on top of each other.` });
    const closed = uniq.filter(p => p.closed), open = uniq.filter(p => !p.closed).map(p => p.pts);
    // chain open pieces end-to-end
    const used = new Array(open.length).fill(false);
    const cell = Math.max(joinTol, 1e-3) * 2;
    const grid = new Map();
    const gk = (x, y) => Math.floor(x / cell) + ':' + Math.floor(y / cell);
    open.forEach((pts, i) => {
      for (const end of [0, 1]) {
        const p = end ? pts[pts.length - 1] : pts[0];
        const k = gk(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([i, end]);
      }
    });
    function findNear(p) {
      const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
      let best = null, bd = joinTol;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const l = grid.get((cx + dx) + ':' + (cy + dy)); if (!l) continue;
        for (const [i, end] of l) {
          if (used[i]) continue;
          const pts = open[i], q = end ? pts[pts.length - 1] : pts[0];
          const d = dist(p, q); if (d <= bd) { bd = d; best = [i, end]; }
        }
      }
      return best;
    }
    const chains = [];
    for (let i = 0; i < open.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      let chain = open[i].slice();
      for (let dir = 0; dir < 2; dir++) {
        for (;;) {
          const tail = chain[chain.length - 1];
          if (chain.length > 2 && dist(tail, chain[0]) <= joinTol) break;
          const f = findNear(tail); if (!f) break;
          used[f[0]] = true;
          const add = f[1] === 0 ? open[f[0]] : open[f[0]].slice().reverse();
          chain = chain.concat(add.slice(1));
        }
        chain.reverse();
      }
      chains.push(chain);
    }
    const shapes = closed.map(c => ({ pts: c.pts, closed: true }));
    let joined = 0, nearly = 0;
    for (const c of chains) {
      const gap = dist(c[0], c[c.length - 1]);
      if (c.length > 2 && gap <= joinTol) { shapes.push({ pts: cleanPts(c, true), closed: true }); joined++; }
      else if (c.length > 2 && gap <= nearTol && pathLen(c, false) > gap * 20) { shapes.push({ pts: cleanPts(c, true), closed: true, fixed: gap }); nearly++; }
      else shapes.push({ pts: cleanPts(c, false), closed: false });
    }
    if (nearly) notes.push({ level: 'warn', text: `${nearly} shape${nearly > 1 ? 's were' : ' was'} not quite closed (small gap). CoreCAM closed ${nearly > 1 ? 'them' : 'it'} for you. Check the preview looks right.` });
    const final = shapes.filter(s => s.pts.length >= (s.closed ? 3 : 2) && (s.closed ? Math.abs(area(s.pts)) > 1e-4 : pathLen(s.pts, false) > 1e-3));
    // orient closed CCW
    for (const s of final) if (s.closed && area(s.pts) < 0) s.pts.reverse();
    // nesting
    const cl = final.filter(s => s.closed);
    for (const s of final) { s.area = s.closed ? area(s.pts) : 0; s.bb = bbox(s.pts); s.len = pathLen(s.pts, s.closed); }
    for (const s of final) {
      let best = null;
      const probe = s.closed ? s.pts[0] : s.pts[Math.floor(s.pts.length / 2)];
      for (const o of cl) {
        if (o === s || o.area <= s.area) continue;
        const b = o.bb; if (s.bb[0] < b[0] - 1e-6 || s.bb[1] < b[1] - 1e-6 || s.bb[2] > b[2] + 1e-6 || s.bb[3] > b[3] + 1e-6) continue;
        if (inside(probe, o.pts) && (!best || o.area < best.area)) best = o;
      }
      s.parent = best;
    }
    for (const s of final) { let d = 0, p = s.parent; while (p) { d++; p = p.parent; } s.depth = d; }
    final.forEach((s, i) => s.id = i);
    for (const s of final) s.parentId = s.parent ? s.parent.id : -1;
    for (const s of final) delete s.parent;
    const openCount = final.filter(s => !s.closed).length;
    if (openCount) notes.push({ level: 'info', text: `${openCount} line${openCount > 1 ? 's are' : ' is'} not a closed shape, so ${openCount > 1 ? 'they' : 'it'} can only be engraved along the line.` });
    return { shapes: final, notes };
  }

  /* ---------------- Polygon offsetting ---------------- */
  // raw offset of one loop: positive d moves to the right of travel (outward for CCW)
  function rawOffset(loop, d, tol) {
    const n = loop.length, out = [];
    const ad = Math.abs(d);
    const step = ad > tol ? Math.min(2 * Math.acos(1 - tol / ad), Math.PI / 12) : Math.PI / 4;
    for (let i = 0; i < n; i++) {
      const a = loop[i], b = loop[(i + 1) % n], c = loop[(i + 2) % n];
      let ux = b[0] - a[0], uy = b[1] - a[1], L1 = Math.hypot(ux, uy);
      let vx = c[0] - b[0], vy = c[1] - b[1], L2 = Math.hypot(vx, vy);
      if (L1 < 1e-12 || L2 < 1e-12) continue;
      ux /= L1; uy /= L1; vx /= L2; vy /= L2;
      const n1 = [uy * d, -ux * d], n2 = [vy * d, -vx * d];
      out.push([b[0] + n1[0], b[1] + n1[1]]);
      const cr = ux * vy - uy * vx, dt = ux * vx + uy * vy;
      if (Math.abs(cr) < 1e-9 && dt > 0) continue;
      if (cr * d > 0) {
        const a0 = Math.atan2(n1[1], n1[0]);
        const sw = Math.atan2(n1[0] * n2[1] - n1[1] * n2[0], n1[0] * n2[0] + n1[1] * n2[1]);
        const k = Math.ceil(Math.abs(sw) / step);
        for (let j = 1; j < k; j++) { const t = a0 + sw * j / k; out.push([b[0] + ad * Math.cos(t), b[1] + ad * Math.sin(t)]); }
      } else out.push([b[0], b[1]]);
      out.push([b[0] + n2[0], b[1] + n2[1]]);
    }
    return out;
  }

  // Keep the boundary of the area where the winding number of all loops is > 0
  function unionPositive(loops) {
    const segs = [];
    for (const L of loops) for (let i = 0; i < L.length; i++) {
      const a = L[i], b = L[(i + 1) % L.length];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      segs.push({ a, b, cuts: [] });
    }
    if (!segs.length) return [];
    // y-bucket index for winding queries
    let y0 = Infinity, y1 = -Infinity;
    for (const s of segs) { y0 = Math.min(y0, s.a[1], s.b[1]); y1 = Math.max(y1, s.a[1], s.b[1]); }
    const NB = Math.max(1, Math.min(1024, Math.floor(segs.length / 4))), bh = (y1 - y0) / NB || 1;
    const buckets = Array.from({ length: NB }, () => []);
    for (const s of segs) {
      const lo = Math.max(0, Math.floor((Math.min(s.a[1], s.b[1]) - y0) / bh)), hi = Math.min(NB - 1, Math.floor((Math.max(s.a[1], s.b[1]) - y0) / bh));
      for (let k = lo; k <= hi; k++) buckets[k].push(s);
    }
    function winding(px, py) {
      const k = Math.floor((py - y0) / bh); if (k < 0 || k >= NB) return 0;
      let w = 0;
      for (const s of buckets[k]) {
        const a = s.a, b = s.b;
        if (a[1] <= py) { if (b[1] > py && (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]) > 0) w++; }
        else if (b[1] <= py && (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]) < 0) w--;
      }
      return w;
    }
    // intersections: segments are binned into a uniform grid and only segments sharing a cell are tested.
    // Each pair is tested once, in the cell holding the lower-left corner of the overlap of their boxes.
    let x0 = Infinity, x1 = -Infinity;
    for (const s of segs) { s.bx0 = Math.min(s.a[0], s.b[0]); s.bx1 = Math.max(s.a[0], s.b[0]); s.by0 = Math.min(s.a[1], s.b[1]); s.by1 = Math.max(s.a[1], s.b[1]); if (s.bx0 < x0) x0 = s.bx0; if (s.bx1 > x1) x1 = s.bx1; }
    const G = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(segs.length)))), cw = (x1 - x0) / G || 1, ch = (y1 - y0) / G || 1;
    const cx = x => Math.min(G - 1, Math.max(0, Math.floor((x - x0) / cw))), cy = y => Math.min(G - 1, Math.max(0, Math.floor((y - y0) / ch)));
    const grid = new Map();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i], i0 = cx(s.bx0), i1 = cx(s.bx1), j0 = cy(s.by0), j1 = cy(s.by1);
      for (let gx = i0; gx <= i1; gx++) for (let gy = j0; gy <= j1; gy++) { const k = gy * G + gx; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); }
    }
    const E = 1e-10;
    for (const [k, cell] of grid) {
      const gx = k % G, gy = (k - gx) / G;
      for (let p = 0; p < cell.length; p++) {
        const s = segs[cell[p]];
        for (let q = p + 1; q < cell.length; q++) {
          const t = segs[cell[q]];
          if (t.bx0 > s.bx1 || t.bx1 < s.bx0 || t.by0 > s.by1 || t.by1 < s.by0) continue;
          if (cx(Math.max(s.bx0, t.bx0)) !== gx || cy(Math.max(s.by0, t.by0)) !== gy) continue;
          // keep the original pair order (by left edge) so cut points are identical to a sweep
          const [S1, T1] = s.bx0 < t.bx0 || (s.bx0 === t.bx0 && cell[p] < cell[q]) ? [s, t] : [t, s];
          const rx = S1.b[0] - S1.a[0], ry = S1.b[1] - S1.a[1], qx = T1.b[0] - T1.a[0], qy = T1.b[1] - T1.a[1];
          const den = rx * qy - ry * qx;
          if (Math.abs(den) < 1e-14) continue;
          const wx = T1.a[0] - S1.a[0], wy = T1.a[1] - S1.a[1];
          const u = (wx * qy - wy * qx) / den, v = (wx * ry - wy * rx) / den;
          if (u < -E || u > 1 + E || v < -E || v > 1 + E) continue;
          const uEnd = u < E || u > 1 - E, vEnd = v < E || v > 1 - E;
          if (uEnd && vEnd) continue; // shared/touching endpoints
          let P;
          if (uEnd) P = u < 0.5 ? S1.a : S1.b; else if (vEnd) P = v < 0.5 ? T1.a : T1.b; else P = [S1.a[0] + rx * u, S1.a[1] + ry * u];
          if (!uEnd) S1.cuts.push([u, P]);
          if (!vEnd) T1.cuts.push([v, P]);
        }
      }
    }
    // split and classify
    const kept = [];
    for (const s of segs) {
      s.cuts.sort((p, q) => p[0] - q[0]);
      const pts = [s.a]; for (const c of s.cuts) if (c[1] !== pts[pts.length - 1]) pts.push(c[1]); pts.push(s.b);
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i], q = pts[i + 1];
        const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
        if (L < 1e-9) continue;
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, e = Math.min(1e-4, L * 0.01);
        const nx = dy / L * e, ny = -dx / L * e; // right
        const wr = winding(mx + nx, my + ny), wl = winding(mx - nx, my - ny);
        if (wl > 0 && wr <= 0) kept.push([p, q]);
      }
    }
    // chain into loops (endpoints share identical point objects or values)
    const key = p => p[0].toFixed(7) + ',' + p[1].toFixed(7);
    const starts = new Map();
    kept.forEach((s, i) => { const k = key(s[0]); if (!starts.has(k)) starts.set(k, []); starts.get(k).push(i); });
    const usedK = new Array(kept.length).fill(false), result = [];
    for (let i = 0; i < kept.length; i++) {
      if (usedK[i]) continue;
      const loop = []; let cur = i; const startKey = key(kept[i][0]);
      let guard = 0;
      while (cur !== -1 && !usedK[cur] && guard++ < kept.length + 5) {
        usedK[cur] = true; loop.push(kept[cur][0]);
        const ek = key(kept[cur][1]);
        if (ek === startKey) { cur = -2; break; }
        const cand = (starts.get(ek) || []).filter(j => !usedK[j]);
        if (!cand.length) { cur = -1; break; }
        if (cand.length > 1) { // pick sharpest right turn to keep loops simple
          const s0 = kept[cur], dx0 = s0[1][0] - s0[0][0], dy0 = s0[1][1] - s0[0][1];
          let best = cand[0], ba = Infinity;
          for (const j of cand) { const s1 = kept[j], dx1 = s1[1][0] - s1[0][0], dy1 = s1[1][1] - s1[0][1]; const ang = Math.atan2(dx0 * dy1 - dy0 * dx1, dx0 * dx1 + dy0 * dy1); if (ang < ba) { ba = ang; best = j; } }
          cur = best;
        } else cur = cand[0];
      }
      if (cur === -2 && loop.length >= 3) {
        const c = cleanPts(loop, true, 1e-5);
        if (c.length >= 3 && Math.abs(area(c)) > 1e-6) result.push(c);
      }
    }
    return result;
  }

  // region = list of loops with outer CCW, holes CW. d>0 grows, d<0 shrinks
  function offsetRegion(region, d, tol = 0.01) {
    if (Math.abs(d) < 1e-9) return region.map(l => l.slice());
    if (d < 0 && region.length) { // nothing is left once the shrink is more than half the narrowest width of the outline
      let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
      for (const p of region[0]) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > e) e = p[1]; }
      if (-d >= Math.min(b - a, e - c) / 2) return [];
    }
    const raws = region.map(l => rawOffset(l, d, tol)).filter(r => r.length >= 3);
    return unionPositive(raws);
  }

  /* ---------------- Toolpath planning ---------------- */
  const OPS = { outside: 'Profile outside', inside: 'Profile inside', engrave: 'Engrave', pocket: 'Pocket', chamfer: 'Chamfer', vcarve: 'V-carve', none: 'Ignore' };

  // geometry of a cone-shaped bit: returns depth needed for a given width etc.
  function chamferGeom(job, width) {
    const tanA = Math.tan(job.angle * Math.PI / 360), tipR = (job.tipD || 0) / 2;
    const clear = 0.5 * tanA; // tip sits this far outside the edge
    const o = tipR + clear;
    const maxW = job.toolD / 2 - tipR - clear;
    const w = Math.min(width, Math.max(0, maxW));
    return { o, depth: (w + clear) / tanA, w, maxW };
  }

  function planToolpaths(shapes, ops, job) {
    // job: {bitType, toolD, tipD, angle, thickness, through, stepdown, stepover, tabs, conventional}
    const r = job.toolD / 2, warnings = [], groups = [];
    const conv = job.conventional !== false;
    const cone = job.bitType === 'vbit' || job.bitType === 'chamfer';
    const full = job.thickness + job.through;
    const leave = job.finish && job.finish.on ? Math.max(0, job.finish.leave || 0) : 0;
    for (const s of shapes) {
      const op = ops[s.id]; if (!op || op.type === 'none') continue;
      let depth = op.type === 'outside' || op.type === 'inside' ? full : Math.min(op.depth || 1, full);
      const g = { shapeId: s.id, type: op.type, depth, loops: [], nest: s.depth, tabs: false };
      const isHole = s.depth % 2 === 1;
      if (op.type === 'engrave') {
        if (cone) {
          const maxD = (job.toolD / 2 - (job.tipD || 0) / 2) / Math.tan(job.angle * Math.PI / 360);
          if (depth > maxD + 1e-6) { warnings.push({ level: 'warn', shape: s.id, text: `Engrave depth on shape ${s.id + 1} reduced to ${maxD.toFixed(2)} mm, the deepest this bit can cut.` }); g.depth = depth = maxD; }
        }
        g.loops.push({ pts: s.pts.slice(), closed: s.closed });
      } else if (op.type === 'chamfer') {
        if (!s.closed) continue;
        const cg = chamferGeom(job, op.width || 1);
        if (cg.maxW <= 0.05) { warnings.push({ level: 'error', shape: s.id, text: 'This chamfer bit is too small to cut a chamfer.' }); continue; }
        if (cg.w < (op.width || 1) - 1e-6) warnings.push({ level: 'warn', shape: s.id, text: `Chamfer on shape ${s.id + 1} reduced to ${cg.w.toFixed(2)} mm wide, the most this bit can cut.` });
        g.depth = depth = Math.min(cg.depth, full);
        const res = offsetRegion([s.pts], isHole ? -cg.o : cg.o);
        if (!res.length) warnings.push({ level: 'error', shape: s.id, text: `Shape ${s.id + 1} is too small to chamfer with this bit.` });
        for (const L of res) g.loops.push({ pts: (isHole ? conv : !conv) ? L.slice().reverse() : L, closed: true });
        g.chamferW = cg.w;
      } else if (op.type === 'vcarve') {
        // V-carving: the V-bit follows rings inset from the outline. A ring inset by d is cut at the depth where
        // the bit's cone is d wide (radius), so walls slope at the bit's angle and narrow strokes stay shallow.
        // Below the maximum depth the floor is cleared flat with overlapping rings.
        if (!s.closed || !cone) continue;
        const tanA = Math.tan(job.angle * Math.PI / 360), tipR = (job.tipD || 0) / 2;
        const bitMax = (job.toolD / 2 - tipR) / tanA;
        let maxZ = Math.min(op.depth || 1, full, bitMax);
        if ((op.depth || 1) > bitMax + 1e-6) warnings.push({ level: 'warn', shape: s.id, text: `V-carve depth on shape ${s.id + 1} limited to ${bitMax.toFixed(2)} mm, the deepest this bit can cut.` });
        const islands = shapes.filter(o => o.parentId === s.id && o.closed && (ops[o.id] || {}).type !== 'vcarve').map(o => o.pts.slice().reverse());
        const region = [s.pts, ...islands];
        const dMax = tipR + maxZ * tanA, step = Math.max(0.05, Math.min(0.2, job.toolD * 0.03));
        const flatStep = Math.max(step, dMax * 0.9);
        const rings = [];
        let d = Math.max(step, tipR > 0 ? tipR : step) * 0.999;
        for (let k = 0; k < 4000; k++) {
          const res = offsetRegion(region, -d);
          if (!res.length) break;
          const z = Math.min(maxZ, Math.max(0, d - tipR) / tanA);
          if (z > 0.01) rings.push({ z, loops: res.map(L => conv ? L.slice().reverse() : L) });
          d += d < dMax - 1e-9 ? Math.min(step, Math.max(1e-3, dMax - d)) : flatStep;
        }
        if (!rings.length) { warnings.push({ level: 'error', shape: s.id, text: `Shape ${s.id + 1} is too small to V-carve with this bit.` }); continue; }
        g.depth = depth = Math.max(...rings.map(q => q.z));
        g.vrings = rings;
        for (const q of rings) for (const L of q.loops) g.loops.push({ pts: L, closed: true });
      } else if (op.type === 'outside') {
        const res = offsetRegion([s.pts], r + leave);
        for (const L of res) if (L.length) g.loops.push({ pts: conv ? L : L.slice().reverse(), closed: true });
        if (leave > 0) g.finish = offsetRegion([s.pts], r).map(L => ({ pts: conv ? L : L.slice().reverse(), closed: true }));
        g.tabs = !!(job.tabs && job.tabs.on);
      } else if (op.type === 'inside') {
        let res = offsetRegion([s.pts], -(r + leave));
        const fin = leave > 0 ? offsetRegion([s.pts], -r) : null;
        if (!res.length && fin && fin.length) res = fin; // too narrow to leave stock: single profile
        else if (fin) g.finish = fin.map(L => ({ pts: conv ? L.slice().reverse() : L, closed: true }));
        if (!res.length) warnings.push({ level: 'error', shape: s.id, text: `Shape ${s.id + 1} (${fmtSize(s.bb)}) is too small for a Ø${job.toolD} mm bit and will be skipped. Use a smaller bit or enlarge the feature.` });
        for (const L of res) g.loops.push({ pts: conv ? L.slice().reverse() : L, closed: true });
      } else if (op.type === 'pocket') {
        const islands = shapes.filter(o => o.parentId === s.id && o.closed && (ops[o.id] || {}).type !== 'pocket').map(o => o.pts.slice().reverse());
        const region = [s.pts, ...islands];
        g.islands = islands.length > 0;
        const rings = [];
        for (let k = 0; k < 2000; k++) {
          const res = offsetRegion(region, -(r + leave + k * job.stepover));
          if (!res.length) break;
          rings.push(res);
        }
        if (!rings.length) warnings.push({ level: 'error', shape: s.id, text: `Pocket on shape ${s.id + 1} (${fmtSize(s.bb)}) is too small for a Ø${job.toolD} mm bit and will be skipped.` });
        for (let k = rings.length - 1; k >= 0; k--) for (const L of rings[k]) g.loops.push({ pts: conv ? L.slice().reverse() : L, closed: true });
        g.clear = rings.length ? rings[0] : [];
        if (leave > 0 && rings.length) g.finish = offsetRegion(region, -r).map(L => ({ pts: conv ? L.slice().reverse() : L, closed: true }));
      }
      if (g.loops.length) groups.push(g);
    }
    // engrave, chamfer and pockets first, then profiles from innermost to outermost
    const rank = g => (g.type === 'outside' || g.type === 'inside' ? 1 : 0) * 1000 + (100 - g.nest);
    groups.sort((a, b) => rank(a) - rank(b));
    const out = []; let pos = [0, 0];
    let i = 0;
    while (i < groups.length) {
      let j = i; while (j < groups.length && rank(groups[j]) === rank(groups[i])) j++;
      const band = groups.slice(i, j);
      while (band.length) {
        let bi = 0, bd = Infinity;
        band.forEach((g, k) => { const d = dist(pos, g.loops[0].pts[0]); if (d < bd) { bd = d; bi = k; } });
        const g = band.splice(bi, 1)[0];
        if (g.type !== 'pocket' && g.type !== 'vcarve') for (const L of g.loops) if (L.closed) L.pts = rotateToNearest(L.pts, pos);
        if (g.finish) for (const L of g.finish) L.pts = rotateToNearest(L.pts, g.loops.length ? g.loops[g.loops.length - 1].pts[0] : pos);
        out.push(g); const last = g.loops[g.loops.length - 1]; pos = last.pts[last.closed ? 0 : last.pts.length - 1];
      }
      i = j;
    }
    return { groups: out, warnings };
  }
  function rotateToNearest(pts, p) {
    let bi = 0, bd = Infinity;
    pts.forEach((q, k) => { const d = dist(p, q); if (d < bd) { bd = d; bi = k; } });
    return pts.slice(bi).concat(pts.slice(0, bi));
  }
  function fmtSize(bb) { return `${(bb[2] - bb[0]).toFixed(1)} × ${(bb[3] - bb[1]).toFixed(1)} mm`; }

  /* ---------------- G-code ---------------- */
  function passDepths(depth, stepdown) {
    const n = Math.max(1, Math.ceil(depth / stepdown - 1e-9));
    return Array.from({ length: n }, (_, i) => depth * (i + 1) / n);
  }
  // true if the straight move a-b stays inside the cleared region bounded by loops (outer CCW, holes CW)
  function segInside(loops, a, b) {
    if (!loops || !loops.length) return false;
    const wind = p => loops.reduce((w, L) => w + (inside(p, L) ? (area(L) > 0 ? 1 : -1) : 0), 0);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) if (wind([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) <= 0) return false;
    for (const L of loops) for (let i = 0; i < L.length; i++) {
      const p = L[i], q = L[(i + 1) % L.length];
      const d = (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0])) / d, v = ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d;
      if (u > 1e-6 && u < 1 - 1e-6 && v >= 0 && v <= 1) return false;
    }
    return true;
  }
  function loopGeom(pts) {
    const P = pts.concat([pts[0]]), cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dist(P[i - 1], P[i]));
    return { P, cum, L: cum[cum.length - 1] };
  }
  function pointAt(G, s) {
    s = ((s % G.L) + G.L) % G.L;
    let lo = 0, hi = G.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (G.cum[m] <= s) lo = m; else hi = m; }
    const seg = G.cum[hi] - G.cum[lo], t = seg > 0 ? (s - G.cum[lo]) / seg : 0;
    return [G.P[lo][0] + (G.P[hi][0] - G.P[lo][0]) * t, G.P[lo][1] + (G.P[hi][1] - G.P[lo][1]) * t];
  }
  function tabIntervals(L, count, len) {
    const n = Math.min(count, Math.floor(L / (len * 3)));
    const ivs = [];
    for (let k = 0; k < n; k++) { const c = L * (k + 0.5) / n; ivs.push([c - len / 2, c + len / 2]); }
    return ivs;
  }

  function generate(plan, job, machine, meta) {
    const f = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3).replace(/\.?0+$/, '') || '0';
    const lines = [], moves = [];
    let X = 0, Y = 0, Z = machine.safeZ, F = null;
    const ox = job.offsetX, oy = job.offsetY;
    const safe = machine.safeZ, clear = Math.min(1, safe);
    function mv(cmd, x, y, z, fr) {
      let s = cmd;
      if (x !== undefined && Math.abs(x + ox - X) > 1e-6) { s += ' X' + f(x + ox); X = x + ox; }
      if (y !== undefined && Math.abs(y + oy - Y) > 1e-6) { s += ' Y' + f(y + oy); Y = y + oy; }
      if (z !== undefined && Math.abs(z - Z) > 1e-6) { s += ' Z' + f(z); Z = z; }
      if (s === cmd) return;
      if (cmd === 'G1' && fr !== F) { s += ' F' + Math.round(fr); F = fr; }
      lines.push(s); moves.push({ x: X, y: Y, z: Z, rapid: cmd === 'G0', feed: fr });
    }
    const rapid = (x, y, z) => mv('G0', x, y, z);
    const feed = (x, y, z, fr) => mv('G1', x, y, z, fr);
    const fz = job.plungeFeed, fxy = job.feed, fr = Math.round(job.feed * 0.7);
    const rampTan = Math.tan(Math.max(1, Math.min(45, job.rampAngle || 5)) * Math.PI / 180);
    const useRamp = job.ramp !== false;

    // cut a closed loop starting at distance s0, going from zFrom down to zTo and then one full lap
    function cutLoop(G, s0, zFrom, zTo, ivs, tabZ, plungeOnly, airTop = 0) {
      // move through air straight down to the top of the material before ramping
      if (zFrom > airTop + 1e-6 && zTo < airTop) { feed(undefined, undefined, airTop, fz); zFrom = airTop; }
      const drop = zFrom - zTo;
      let rampLen = 0;
      if (drop > 1e-6) {
        // in small loops (tight holes) limit the helix to two turns per pass
        if (useRamp && !plungeOnly) rampLen = Math.min(drop / rampTan, 2 * G.L);
        else { feed(undefined, undefined, zTo, fz); zFrom = zTo; }
      }
      const total = rampLen + G.L;
      const s0m = ((s0 % G.L) + G.L) % G.L;
      const bp = [0, total];
      if (rampLen > 0) bp.push(rampLen);
      const laps = Math.ceil(total / G.L) + 1;
      for (let k = 0; k <= laps; k++) {
        for (const c of G.cum) { const rel = c - s0m + k * G.L; if (rel > 1e-9 && rel < total - 1e-9) bp.push(rel); }
        if (ivs) for (const [a, b] of ivs) for (const e of [a, b]) { const rel = e - s0m + k * G.L; if (rel > 1e-9 && rel < total - 1e-9) bp.push(rel); }
      }
      bp.sort((a, b) => a - b);
      const zR = rel => rampLen > 0 && rel < rampLen ? zFrom - drop * rel / rampLen : zTo;
      const inTab = rel => { if (!ivs || !ivs.length) return false; const s = ((s0m + rel) % G.L + G.L) % G.L; return ivs.some(([a, b]) => s > a && s < b); };
      for (let i = 1; i < bp.length; i++) {
        const r0 = bp[i - 1], r1 = bp[i];
        if (r1 - r0 < 1e-7) continue;
        const tab = inTab((r0 + r1) / 2);
        const zs = tab ? Math.max(zR(r0), tabZ) : zR(r0), ze = tab ? Math.max(zR(r1), tabZ) : zR(r1);
        if (Math.abs(Z - zs) > 1e-6) feed(undefined, undefined, zs, fz);
        const p = pointAt(G, s0m + r1);
        feed(p[0], p[1], ze, r1 <= rampLen + 1e-9 ? fr : fxy);
      }
      return (s0m + total) % G.L;
    }

    // GRBL (Genmitsu) or DDCS Expert (Warco DNC18). DDCS: no G94, dwell P in milliseconds, M30 at the end,
    // and a clean modal state (no cutter or length compensation, no canned cycle, work offset G54)
    const ddcs = machine.post === 'ddcs';
    lines.push(ddcs ? '(CoreCAM - G-code for DDCS Expert)' : '(CoreCAM - GRBL G-code)');
    for (const m of meta) lines.push('(' + String(m).replace(/[()]/g, '').replace(/[^\x20-\x7E]/g, '') + ')');
    lines.push(ddcs ? 'G21 G90 G17 G40 G49 G80' : 'G21 G90 G94 G17');
    if (ddcs) lines.push('G54');
    lines.push('G0 Z' + f(safe));
    if (machine.spindleControl) { const sp = machine.spinupSec || 3; lines.push('M3 S' + Math.round(job.rpm)); lines.push('G4 P' + (ddcs ? Math.round(sp * 1000) : sp)); }
    Z = safe;
    let tabsUsed = 0;
    const tabZ = -Math.max(0.2, job.thickness - (job.tabs ? job.tabs.height : 0));
    const groupStarts = [];
    // one lap at full depth along the finished wall; only a thin sliver of material remains, so a plunge entry is used
    function emitFinish(g, withTabs) {
      if (!g.finish || !g.finish.length) return;
      lines.push(`(Finishing pass - shape ${g.shapeId + 1})`);
      for (const L of g.finish) {
        const G = loopGeom(L.pts);
        let ivs = null;
        if (withTabs) { ivs = tabIntervals(G.L, job.tabs.count, job.tabs.width + job.toolD); if (!ivs.length) ivs = null; }
        rapid(undefined, undefined, safe);
        rapid(L.pts[0][0], L.pts[0][1]);
        rapid(undefined, undefined, 0.5);
        const inTab0 = ivs && ivs.some(([a, b]) => 0 > a && 0 < b);
        cutLoop(G, 0, 0.5, inTab0 ? tabZ : -g.depth, ivs, tabZ, true);
        rapid(undefined, undefined, safe);
      }
    }
    for (const g of plan.groups) {
      groupStarts.push(moves.length);
      const depths = passDepths(g.depth, job.stepdown);
      lines.push(`(${OPS[g.type]} - shape ${g.shapeId + 1} - depth ${f(g.depth)} mm)`);
      if (g.type === 'pocket' && g.loops.length === 1) {
        // a single ring (small pocket or hole): cut continuously like a profile
        const L = g.loops[0], G = loopGeom(L.pts);
        rapid(undefined, undefined, safe); rapid(L.pts[0][0], L.pts[0][1]); rapid(undefined, undefined, 0.5);
        let s2 = 0, zPrev = 0.5;
        for (const d of depths) { s2 = cutLoop(G, s2, zPrev, -d, null, 0); zPrev = -d; }
        emitFinish(g, null);
        rapid(undefined, undefined, safe);
        continue;
      }
      if (g.type === 'vcarve') {
        // each pass goes no deeper than the depth per pass below the previous one; rings shallower than the
        // previous pass are finished already. Between rings of one shape the bit lifts just clear of the top.
        const low = Math.min(safe, 1);
        let prev = 0;
        for (const lev of depths) {
          for (const q of g.vrings) {
            if (q.z <= prev + 1e-6) continue;
            const z = Math.min(q.z, lev);
            for (const pts of q.loops) {
              const G = loopGeom(pts);
              rapid(undefined, undefined, low); rapid(pts[0][0], pts[0][1]);
              if (prev > 0.2) rapid(undefined, undefined, -prev + 0.2); // the groove above is already cut
              feed(undefined, undefined, -z, fz);
              for (let i = 1; i < G.P.length; i++) feed(G.P[i][0], G.P[i][1], undefined, fxy);
            }
          }
          prev = lev;
        }
        rapid(undefined, undefined, safe);
        continue;
      }
      if (g.type === 'pocket') {
        for (let di = 0; di < depths.length; di++) {
          const top = di === 0 ? 0 : -depths[di - 1];
          for (const L of g.loops) {
            const G = loopGeom(L.pts);
            // inside the pocket the previous level is already clear, so only lift just above it (unless islands stand up)
            const here = [X - ox, Y - oy], low = Math.min(safe, top + 1);
            const stayLow = !g.islands && !(di === 0 && L === g.loops[0]) && low < safe && segInside(g.clear, here, L.pts[0]);
            rapid(undefined, undefined, stayLow ? low : safe);
            rapid(L.pts[0][0], L.pts[0][1]);
            rapid(undefined, undefined, top + 0.5);
            cutLoop(G, 0, top + 0.5, -depths[di], null, 0, false, top);
          }
        }
        emitFinish(g, null);
        rapid(undefined, undefined, safe);
        continue;
      }
      for (const L of g.loops) {
        rapid(undefined, undefined, safe);
        rapid(L.pts[0][0], L.pts[0][1]);
        rapid(undefined, undefined, 0.5);
        if (!L.closed) {
          let forward = true;
          for (let pi = 0; pi < depths.length; pi++) {
            const seq = forward ? L.pts : L.pts.slice().reverse();
            feed(undefined, undefined, -depths[pi], fz);
            for (let i = 1; i < seq.length; i++) feed(seq[i][0], seq[i][1], undefined, fxy);
            forward = !forward;
          }
          rapid(undefined, undefined, safe);
          continue;
        }
        const G = loopGeom(L.pts);
        let ivs = null;
        if (g.tabs) { ivs = tabIntervals(G.L, job.tabs.count, job.tabs.width + job.toolD); if (ivs.length) tabsUsed += ivs.length; else ivs = null; }
        let s = 0, zPrev = 0.5;
        for (const d of depths) { s = cutLoop(G, s, zPrev, -d, ivs, tabZ); zPrev = -d; }
        rapid(undefined, undefined, safe);
      }
      emitFinish(g, g.tabs);
    }
    rapid(undefined, undefined, safe);
    if (machine.spindleControl) lines.push('M5');
    lines.push('G0 X0 Y0');
    moves.push({ x: 0, y: 0, z: Z, rapid: true });
    lines.push(ddcs ? 'M30' : 'M2');
    const est = estimateTime(moves, [0, 0, safe], { rapid: machine.rapid || 2000, accel: machine.accel || 20, jd: machine.jd || 0.01 });
    const dwell = machine.spindleControl ? (machine.spinupSec || 3) / 60 : 0;
    const perGroup = plan.groups.map((g, i) => {
      const a = groupStarts[i], b = i + 1 < groupStarts.length ? groupStarts[i + 1] : moves.length;
      return (est.cum[b - 1] - (a > 0 ? est.cum[a - 1] : 0));
    });
    const total = est.total + dwell;
    const mm = Math.floor(total), ss = Math.round((total - mm) * 60);
    lines.splice(1, 0, `(Estimated run time ${mm} min ${ss} s, cutting ${est.cut.toFixed(1)} min)`);
    return { gcode: lines.join('\n') + '\n', moves, minutes: total, cutMinutes: est.cut, rapidMinutes: est.rapid, cum: est.cum, dwell, perGroup, cutLen: est.cutLen, tabsUsed };
  }

  // GRBL-style time estimate: junction deviation cornering + trapezoidal acceleration
  // Time estimate that follows GRBL 1.1's planner: per-axis rate and acceleration limits, junction
  // deviation cornering, and look-ahead limited to the 15-block planner buffer (the machine must always be
  // able to stop by the end of what it has received, which slows long runs of very short moves).
  function estimateTime(moves, start, o) {
    const ax = v => Array.isArray(v) ? v : [v, v, v];
    const R = ax(o.rapid || 2000), A = ax(o.accel || 20), jd = o.jd || 0.01, W = o.buffer || 15;
    const lim = (V, u) => { let v = Infinity; for (let i = 0; i < 3; i++) if (Math.abs(u[i]) > 1e-9) v = Math.min(v, V[i] / Math.abs(u[i])); return v; };
    const seg = [], cum = [];
    let p = start;
    for (const m of moves) {
      const d = [m.x - p[0], m.y - p[1], m.z - p[2]], L = Math.hypot(...d), u = L > 0 ? d.map(v => v / L) : [0, 0, 0];
      seg.push({ L, u, vmax: Math.min(m.rapid ? Infinity : m.feed, lim(R, u)) / 60, acc: lim(A, u), rapid: m.rapid });
      p = [m.x, m.y, m.z];
    }
    const blocks = seg.map((s, i) => i).filter(i => seg[i].L > 1e-9), n = blocks.length;
    const B = blocks.map(i => seg[i]);
    const vj = new Array(n + 1).fill(0); // highest speed allowed at the junction before block k
    for (let k = 1; k < n; k++) {
      const P = B[k - 1], C = B[k], cos = -(P.u[0] * C.u[0] + P.u[1] * C.u[1] + P.u[2] * C.u[2]);
      let v = 0;
      if (cos < -0.999999) v = Infinity;
      else if (cos <= 0.999999) {
        const ju = C.u.map((x, i) => x - P.u[i]), jl = Math.hypot(...ju), ja = jl > 0 ? lim(A, ju.map(x => x / jl)) : C.acc, sh = Math.sqrt(0.5 * (1 - cos));
        v = Math.sqrt(ja * jd * sh / (1 - sh));
      }
      vj[k] = Math.min(v, P.vmax, C.vmax);
    }
    const ent = new Array(n + 1).fill(0);
    const dtOf = new Array(n).fill(0);
    for (let k = 0; k < n; k++) {
      // fastest exit that still lets the machine stop by the end of the blocks it has buffered
      let v = 0;
      for (let j = Math.min(n - 1, k + W - 1); j > k; j--) v = Math.min(vj[j], Math.sqrt(v * v + 2 * B[j].acc * B[j].L));
      const { L, vmax, acc } = B[k], v0 = ent[k], v1 = Math.min(v, Math.sqrt(v0 * v0 + 2 * acc * L));
      ent[k + 1] = v1;
      const vp = Math.sqrt((2 * acc * L + v0 * v0 + v1 * v1) / 2);
      let dt;
      if (vp <= vmax) dt = Math.max(0, (vp - v0) / acc) + Math.max(0, (vp - v1) / acc);
      else { const da = (vmax * vmax - v0 * v0) / (2 * acc), dd = (vmax * vmax - v1 * v1) / (2 * acc); dt = Math.max(0, vmax - v0) / acc + Math.max(0, vmax - v1) / acc + Math.max(0, L - da - dd) / vmax; }
      dtOf[k] = dt / 60;
    }
    let t = 0, cut = 0, rap = 0, cutLen = 0, k = 0;
    for (let i = 0; i < seg.length; i++) {
      let dt = 0;
      if (k < n && blocks[k] === i) dt = dtOf[k++];
      t += dt; cum.push(t);
      if (seg[i].rapid) rap += dt; else { cut += dt; cutLen += seg[i].L; }
    }
    return { total: t, cut, rapid: rap, cum, cutLen };
  }

  return { estimateTime, parseDXF, flatten, buildShapes, offsetRegion, planToolpaths, generate, chamferGeom, area, bbox, pathLen, inside, passDepths, OPS };
})();
if (typeof module !== 'undefined') module.exports = CNC;
