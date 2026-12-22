/* DXF reading. Every curve becomes a path of short straight lines no further than `tol` from the true curve. */
const DXF_UNITS = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };
const UNIT_MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

function readDXF(text) {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('This is a binary DXF. Export it again as an ASCII (text) DXF.');
  // a DXF is pairs of lines: a whole-number code, then its value
  const codes = [], values = [], n = text.length;
  let at = 0;
  const line = () => { let e = at; while (e < n) { const c = text.charCodeAt(e); if (c === 10 || c === 13) break; e++; } const s = text.slice(at, e); at = e + (text.charCodeAt(e) === 13 && text.charCodeAt(e + 1) === 10 ? 2 : 1); return s.trim(); };
  while (at < n) { const c = line(); if (!/^-?\d+$/.test(c)) continue; codes.push(+c); values.push(at < n ? line() : ''); }
  if (codes.length < 4) throw new Error('This file is empty or is not a DXF drawing.');

  const sections = {}; let open = null;
  for (let i = 0; i < codes.length; i++) if (codes[i] === 0) {
    if (values[i] === 'SECTION' && codes[i + 1] === 2) open = [values[i + 1], i + 2];
    else if (values[i] === 'ENDSEC' && open) { sections[open[0]] = [open[1], i]; open = null; }
  }
  const records = range => { // [{type, c: codes, v: values}]
    const out = []; if (!range) return out;
    for (let i = range[0]; i < range[1]; i++) {
      if (codes[i] === 0) out.push({ type: values[i].toUpperCase(), c: [], v: [] });
      else if (out.length) { const r = out[out.length - 1]; r.c.push(codes[i]); r.v.push(values[i]); }
    }
    return out;
  };
  if (open && !sections[open[0]]) sections[open[0]] = [open[1], codes.length]; // file cut short
  if (!sections.ENTITIES) { if (Object.keys(sections).length) throw new Error('No drawing was found in this file.'); sections.ENTITIES = [0, codes.length]; }

  let units = 0;
  if (sections.HEADER) for (let i = sections.HEADER[0]; i < sections.HEADER[1]; i++) if (codes[i] === 9 && values[i] === '$INSUNITS') units = parseInt(values[i + 1], 10) || 0;
  const hidden = new Set();
  for (const r of records(sections.TABLES)) if (r.type === 'LAYER' && (num(r, 62, 7) < 0 || num(r, 70, 0) & 1)) hidden.add(str(r, 2));
  const blocks = {}; let block = null;
  for (const r of records(sections.BLOCKS)) {
    if (r.type === 'BLOCK') blocks[str(r, 2)] = block = { x: num(r, 10), y: num(r, 20), items: [] };
    else if (r.type === 'ENDBLK') block = null;
    else if (block) block.items.push(r);
  }
  return { units: DXF_UNITS[units] || null, hidden, blocks, items: records(sections.ENTITIES) };
}
const num = (r, code, def = 0) => { const i = r.c.indexOf(code); if (i < 0) return def; const v = parseFloat(r.v[i]); return Number.isFinite(v) ? v : def; };
const str = (r, code, def = '') => { const i = r.c.indexOf(code); return i < 0 ? def : r.v[i]; };
const nums = (r, code) => { const o = []; for (let i = 0; i < r.c.length; i++) if (r.c[i] === code) o.push(parseFloat(r.v[i])); return o; };

function arcDivisions(r, sweep, tol) { const a = r > tol ? 2 * Math.acos(1 - tol / r) : Math.PI / 4; return Math.max(2, Math.ceil(Math.abs(sweep) / Math.min(a, Math.PI / 18))); }
function addArc(out, cx, cy, r, a0, sweep, tol, skipFirst) {
  const n = arcDivisions(r, sweep, tol);
  for (let i = skipFirst ? 1 : 0; i <= n; i++) { const a = a0 + sweep * i / n; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
}
function addBulge(out, x1, y1, bulge, tol) { // from the last point to (x1, y1); bulge = tan(sweep / 4)
  const x0 = out[out.length - 2], y0 = out[out.length - 1], dx = x1 - x0, dy = y1 - y0, chord = Math.hypot(dx, dy);
  if (Math.abs(bulge) > 1e-9 && chord > 1e-12) {
    const sweep = 4 * Math.atan(bulge), r = chord / (2 * Math.sin(Math.abs(sweep) / 2)), h = r * Math.cos(Math.abs(sweep) / 2) * Math.sign(sweep);
    const cx = (x0 + x1) / 2 - h * dy / chord, cy = (y0 + y1) / 2 + h * dx / chord;
    addArc(out, cx, cy, r, Math.atan2(y0 - cy, x0 - cx), sweep, tol, true);
    out.length -= 2;
  }
  out.push(x1, y1);
}
function spline(r, tol) {
  const xs = nums(r, 10), ys = nums(r, 20), out = [];
  if (xs.length < 2) { // only fit points: a smooth curve through them
    const fx = nums(r, 11), fy = nums(r, 21), n = fx.length; if (n < 3) { for (let i = 0; i < n; i++) out.push(fx[i], fy[i]); return out; }
    const P = i => { const k = Math.max(0, Math.min(n - 1, i)); return [fx[k], fy[k]]; };
    for (let i = 0; i < n - 1; i++) { const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      for (let s = i ? 1 : 0; s <= 16; s++) { const t = s / 16, q = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); out.push(q(0), q(1)); } }
    return out;
  }
  const n = xs.length, deg = Math.min(Math.max(1, num(r, 71, 3)), n - 1), w0 = nums(r, 41), w = w0.length === n ? w0 : null;
  let k = nums(r, 40);
  if (k.length !== n + deg + 1) { k = []; for (let i = 0; i <= n + deg; i++) k.push(Math.max(0, Math.min(n - deg, i - deg))); }
  const dx = new Float64Array(deg + 1), dy = new Float64Array(deg + 1), dw = new Float64Array(deg + 1);
  const point = (span, t) => { // de Boor
    for (let j = 0; j <= deg; j++) { const i = span - deg + j, q = w ? w[i] : 1; dx[j] = xs[i] * q; dy[j] = (ys[i] || 0) * q; dw[j] = q; }
    for (let s = 1; s <= deg; s++) for (let j = deg; j >= s; j--) { const i = span - deg + j, den = k[i + deg - s + 1] - k[i], a = den ? (t - k[i]) / den : 0; dx[j] += (dx[j - 1] - dx[j]) * (1 - a); dy[j] += (dy[j - 1] - dy[j]) * (1 - a); dw[j] += (dw[j - 1] - dw[j]) * (1 - a); }
    out.push(dx[deg] / dw[deg], dy[deg] / dw[deg]);
  };
  for (let span = deg; span < n; span++) {
    if (k[span + 1] - k[span] < 1e-12) continue;
    let hull = 0; for (let j = span - deg + 1; j <= span; j++) hull += Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]);
    const steps = Math.max(4, Math.min(400, Math.ceil(Math.sqrt(Math.PI * hull / (8 * tol)))));
    for (let s = out.length ? 1 : 0; s <= steps; s++) point(span, k[span] + (k[span + 1] - k[span]) * s / steps);
  }
  return out;
}

/* Returns { paths: [{ xy, closed }], left: { TYPE: count }, hidden: count } in millimetres. */
function toPaths(doc, unit, tol = 0.01) {
  const paths = [], left = {}; let hiddenCount = 0;
  const S = UNIT_MM[unit] || 1;
  const drop = type => { left[type] = (left[type] || 0) + 1; };
  const verts = (list, closed, t) => { // [[x, y, bulge]]
    if (list.length < 2) return null;
    const out = [list[0][0], list[0][1]], n = list.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const q = list[(i + 1) % n]; addBulge(out, q[0], q[1], list[i][2], t); }
    if (closed) out.length -= 2;
    return out;
  };
  // m = [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
  const walk = (items, m, layer, depth) => {
    const scale = Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])) || 1, t = tol / scale;
    const emit = (xy, closed, mirror) => {
      if (!xy || xy.length < 4 || xy.some(v => !Number.isFinite(v))) return;
      const o = new Float64Array(xy.length);
      for (let i = 0; i < xy.length; i += 2) { const x = mirror ? -xy[i] : xy[i], y = xy[i + 1]; o[i] = m[0] * x + m[2] * y + m[4]; o[i + 1] = m[1] * x + m[3] * y + m[5]; }
      paths.push({ xy: o, closed });
    };
    for (let i = 0; i < items.length; i++) {
      const r = items[i], type = r.type, own = str(r, 8, '0'), on = own === '0' && layer ? layer : own;
      if (type === 'VERTEX' || type === 'SEQEND') continue;
      const list = [];
      if (type === 'POLYLINE') while (i + 1 < items.length && (items[i + 1].type === 'VERTEX' || items[i + 1].type === 'SEQEND')) { const v = items[++i]; if (v.type === 'SEQEND') break; if (!(num(v, 70) & 16)) list.push([num(v, 10), num(v, 20), num(v, 42)]); }
      if (num(r, 67) === 1) continue;                                    // paper space
      if (doc.hidden.has(on) || on.toUpperCase() === 'DEFPOINTS' || num(r, 60) === 1) { hiddenCount++; continue; }
      const mirror = num(r, 230, 1) < 0;                                 // drawn from behind
      switch (type) {
        case 'LINE': emit([num(r, 10), num(r, 20), num(r, 11), num(r, 21)], false); break;
        case 'CIRCLE': { const q = num(r, 40), o = []; if (q > 0) { addArc(o, num(r, 10), num(r, 20), q, 0, TAU, t); o.length -= 2; emit(o, true, mirror); } break; }
        case 'ARC': { const q = num(r, 40), o = []; let a = num(r, 50), b = num(r, 51); while (b <= a) b += 360; if (q > 0) { addArc(o, num(r, 10), num(r, 20), q, a * Math.PI / 180, (b - a) * Math.PI / 180, t); emit(o, false, mirror); } break; }
        case 'ELLIPSE': { // stored in world coordinates; the minor axis follows the drawing direction
          const cx = num(r, 10), cy = num(r, 20), mx = num(r, 11), my = num(r, 21), k = num(r, 40, 1) * (mirror ? -1 : 1), a = num(r, 41); let b = num(r, 42, TAU);
          while (b <= a + 1e-9) b += TAU;
          const full = Math.abs(b - a - TAU) < 1e-6, n = arcDivisions(Math.hypot(mx, my), b - a, t), o = [];
          for (let j = 0; j <= (full ? n - 1 : n); j++) { const u = a + (b - a) * j / n, c = Math.cos(u), s = Math.sin(u) * k; o.push(cx + mx * c - my * s, cy + my * c + mx * s); }
          emit(o, full); break;
        }
        case 'LWPOLYLINE': { for (let j = 0; j < r.c.length; j++) { const v = parseFloat(r.v[j]); if (r.c[j] === 10) list.push([v, 0, 0]); else if (list.length && r.c[j] === 20) list[list.length - 1][1] = v; else if (list.length && r.c[j] === 42) list[list.length - 1][2] = v; } const c = !!(num(r, 70) & 1); emit(verts(list, c, t), c, mirror); break; }
        case 'POLYLINE': { const f = num(r, 70); if (f & 80) { drop('3D MESH'); break; } emit(verts(list, !!(f & 1), t), !!(f & 1), mirror && !(f & 8)); break; }
        case 'SPLINE': { const o = spline(r, t), n = o.length; let c = !!(num(r, 70) & 1); if (n > 4 && Math.hypot(o[0] - o[n - 2], o[1] - o[n - 1]) < t) { c = true; o.length -= 2; } emit(o, c); break; }
        case 'INSERT': {
          const b = doc.blocks[str(r, 2)]; if (!b || depth > 8) break;
          const sx = num(r, 41, 1), sy = num(r, 42, 1), a = num(r, 50) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), g = mirror ? -1 : 1;
          const cols = Math.min(500, Math.max(1, num(r, 70, 1))), rows = Math.min(500, Math.max(1, num(r, 71, 1)));
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const u = x * num(r, 44) - b.x * sx, v = y * num(r, 45) - b.y * sy;
            const q = [g * cs * sx, sn * sx, -g * sn * sy, cs * sy, g * (num(r, 10) + u * cs - v * sn), num(r, 20) + u * sn + v * cs];
            walk(b.items, [m[0] * q[0] + m[2] * q[1], m[1] * q[0] + m[3] * q[1], m[0] * q[2] + m[2] * q[3], m[1] * q[2] + m[3] * q[3], m[0] * q[4] + m[2] * q[5] + m[4], m[1] * q[4] + m[3] * q[5] + m[5]], on, depth + 1);
          }
          break;
        }
        case 'POINT': case 'ATTRIB': case 'ATTDEF': case 'VIEWPORT': break;
        default: drop(type);
      }
    }
  };
  walk(doc.items, [S, 0, 0, S, 0, 0], null, 0);
  return { paths, left, hidden: hiddenCount };
}
