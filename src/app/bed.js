/* The drawing from above, on the machine bed, with millimetre rulers measured from the zero point. */
const Bed = (() => {
  const cv = $('#bed'), g = cv.getContext('2d'), RX = 34, RY = 26; // ruler sizes
  let k = 1, tx = 0, ty = 0, fitKey = '', W = 0, H = 0, waiting = 0, pointer = null, drag = null, hover = -1, paths = null, pathsFor = null;
  const X = x => x * k + tx, Y = y => ty - y * k, ink = '#16243d', muted = '#56657e';
  function area() { // what to show
    const [ox, oy] = partOrigin(), [w, h] = J.size;
    if (!J.shapes.length) return J.machine ? [0, 0, M().bedX, M().bedY] : [0, 0, 100, 100]; // the empty bed
    if (J.step < 2 || !J.material) return [ox, oy, ox + w, oy + h];
    const l = layout(); return l.pads.reduce((r, p) => [Math.min(r[0], p[0]), Math.min(r[1], p[1]), Math.max(r[2], p[2]), Math.max(r[3], p[3])], l.rect.slice());
  }
  function fit() { const r = area(), px = 64, py = 64, w = Math.max(1, r[2] - r[0]), h = Math.max(1, r[3] - r[1]); k = Math.min((W - RX - 2 * px) / w, (H - RY - 2 * py) / h); if (!(k > 0)) k = 1; tx = RX + (W - RX - w * k) / 2 - r[0] * k; ty = RY + (H - RY + h * k) / 2 + r[1] * k; }
  function size() { const d = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (w === W && h === H && cv.width === Math.round(w * d)) return; W = w; H = h; cv.width = Math.round(w * d); cv.height = Math.round(h * d); fitKey = ''; }
  const trace = (xy, closed) => { const p = new Path2D(); for (let i = 0; i < xy.length; i += 2) i ? p.lineTo(xy[i], xy[i + 1]) : p.moveTo(xy[0], xy[1]); if (closed) p.closePath(); return p; };
  const draw = () => { if (!waiting) waiting = requestAnimationFrame(() => { waiting = 0; paint(); }); };
  function paint() {
    size(); if (!W || !H || cv.hidden) return;
    const key = area().map(v => v.toFixed(1)).join() + (J.step >= 2); if (key !== fitKey) { fitKey = key; fit(); }
    const d = devicePixelRatio || 1; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    const unit = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(u => u * k >= 44) || 1000;
    g.lineWidth = 1; g.strokeStyle = '#d9e1ec'; g.beginPath();
    for (let x = Math.ceil((RX - tx) / k / unit) * unit; X(x) < W; x += unit) { g.moveTo(Math.round(X(x)) + 0.5, RY); g.lineTo(Math.round(X(x)) + 0.5, H); }
    for (let y = Math.ceil((ty - H) / k / unit) * unit; Y(y) > RY; y += unit) { g.moveTo(RX, Math.round(Y(y)) + 0.5); g.lineTo(W, Math.round(Y(y)) + 0.5); }
    g.stroke();
    if (J.shapes.length) { g.save(); g.beginPath(); g.rect(RX, RY, W, H); g.clip(); content(); g.restore(); }
    rulers(unit);
  }
  function content() {
    const [ox, oy] = partOrigin(), st = J.step, info = materialInfo();
    if (st >= 2 && info) {
      const l = layout(), r = l.rect; g.fillStyle = info.tint[0]; g.strokeStyle = info.tint[1]; g.lineWidth = 1.2; g.fillRect(X(r[0]), Y(r[3]), (r[2] - r[0]) * k, (r[3] - r[1]) * k); g.strokeRect(X(r[0]), Y(r[3]), (r[2] - r[0]) * k, (r[3] - r[1]) * k);
      for (const p of l.pads) { g.fillStyle = 'rgba(210,63,63,.86)'; g.fillRect(X(p[0]), Y(p[3]), (p[2] - p[0]) * k, (p[3] - p[1]) * k); }
      if (st === 2) { const low = Math.min(r[1], ...l.pads.map(p => p[1])), left = Math.min(r[0], ...l.pads.map(p => p[0])); measureLine(r[0], low, r[2], low, 0, 20, `${n1(Math.ceil(r[2] - r[0]), 0)} mm`); measureLine(left, r[1], left, r[3], -20, 0, `${n1(Math.ceil(r[3] - r[1]), 0)} mm`); }
    }
    if (pathsFor !== J.shapes) { paths = J.shapes.map(s => trace(s.xy, s.closed)); pathsFor = J.shapes; }
    g.save(); g.transform(k, 0, 0, -k, tx + ox * k, ty - oy * k); g.lineJoin = g.lineCap = 'round';
    const px = 1 / k, chosen = st === 3 && J.selected !== null && groups()[J.selected] ? new Set(groups()[J.selected].ids) : new Set(), over = st === 3 && hover >= 0 ? new Set(groupOf(hover).ids) : new Set();
    if (st === 4 && J.plan) for (const f of J.plan.files) { g.strokeStyle = fileColour(f.index); g.lineWidth = px; g.globalAlpha = 0.75; for (const p of f.paths) g.stroke(p.trace || (p.trace = trace(p.xy, p.closed))); g.globalAlpha = 1; }
    J.shapes.forEach((s, i) => {
      const c = J.cuts[s.id], colour = st >= 3 ? CUTS[c.type].colour : ink, p = paths[i];
      if (st === 3) { if (c.type === 'pocket' || c.type === 'vcarve') { g.fillStyle = colour + '40'; g.fill(p); } if (c.type === 'island') { g.fillStyle = info ? info.tint[0] : '#fff'; g.fill(p); } }
      if (chosen.has(s.id) || over.has(s.id)) { g.strokeStyle = chosen.has(s.id) ? 'rgba(255,176,32,.75)' : 'rgba(255,176,32,.4)'; g.lineWidth = 11 * px; g.stroke(p); }
      if (c.chamfer > 0 && st === 3) { g.strokeStyle = CHAMFER_COLOUR; g.lineWidth = 5 * px; g.stroke(p); }
      g.strokeStyle = colour; g.lineWidth = (st === 4 ? 1.2 : 2) * px; g.setLineDash(c.type === 'none' && st >= 3 ? [5 * px, 5 * px] : []); g.stroke(p); g.setLineDash([]);
    });
    g.restore();
    if (st === 1) { measureLine(ox, oy, ox + J.size[0], oy, 0, 24, `${n1(J.size[0])} mm`); measureLine(ox, oy, ox, oy + J.size[1], -24, 0, `${n1(J.size[1])} mm`); }
    zeroMark();
  }
  function zeroMark() {
    const x = X(0), y = Y(0), r = 8; g.lineWidth = 1.6; g.strokeStyle = ink; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 34, y); g.moveTo(x, y); g.lineTo(x, y - 34); g.stroke();
    g.fillStyle = ink; g.font = '600 13px Barlow, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('X', x + 38, y); g.textAlign = 'center'; g.fillText('Y', x, y - 42);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#ffb020'; for (const a of [-Math.PI / 2, Math.PI / 2]) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, a + Math.PI / 2); g.fill(); } g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  }
  function measureLine(x0, y0, x1, y1, dx, dy, text) {
    const a = X(x0) + dx, b = Y(y0) + dy, c = X(x1) + dx, e = Y(y1) + dy; g.strokeStyle = muted; g.lineWidth = 1; g.beginPath(); g.moveTo(a, b); g.lineTo(c, e);
    if (dy) { g.moveTo(a, b - 5); g.lineTo(a, b + 5); g.moveTo(c, e - 5); g.lineTo(c, e + 5); } else { g.moveTo(a - 5, b); g.lineTo(a + 5, b); g.moveTo(c - 5, e); g.lineTo(c + 5, e); } g.stroke();
    g.save(); g.translate((a + c) / 2, (b + e) / 2); if (!dy) g.rotate(-Math.PI / 2); g.font = '600 14px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(text).width + 12; g.fillStyle = '#eef2f8'; g.fillRect(-w / 2, -10, w, 20); g.fillStyle = ink; g.fillText(text, 0, 1); g.restore();
  }
  function rulers(unit) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, RY); g.fillRect(0, 0, RX, H); g.strokeStyle = '#c2cddb'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, RY + 0.5); g.lineTo(W, RY + 0.5); g.moveTo(RX + 0.5, 0); g.lineTo(RX + 0.5, H);
    const small = unit / (String(unit)[0] === '2' ? 4 : 5), n = Math.round(unit / small); g.font = '500 11.5px Barlow, sans-serif'; g.fillStyle = muted; g.textAlign = 'left'; g.textBaseline = 'top';
    for (let i = Math.floor((RX - tx) / k / small); X(i * small) < W; i++) { const x = Math.round(X(i * small)) + 0.5, big = !(i % n); if (x < RX) continue; g.moveTo(x, big ? 0 : RY - 6); g.lineTo(x, RY); if (big) g.fillText(n1(i * small), x + 4, 3); }
    for (let i = Math.floor((ty - H) / k / small); Y(i * small) > RY; i++) { const y = Math.round(Y(i * small)) + 0.5, big = !(i % n); if (y > H) continue; g.moveTo(big ? 0 : RX - 6, y); g.lineTo(RX, y); if (big) g.fillText(n1(i * small), 3, y + 3); }
    g.stroke();
    if (pointer) { g.fillStyle = '#ffb020'; g.fillRect(pointer[0] - 1, 0, 2, RY); g.fillRect(0, pointer[1] - 1, RX, 2); }
    g.fillStyle = '#fff'; g.fillRect(0, 0, RX, RY); g.fillStyle = muted; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('mm', RX / 2, RY / 2);
  }
  const place = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hit([sx, sy]) {
    const [ox, oy] = partOrigin(), x = (sx - tx) / k - ox, y = (ty - sy) / k - oy, near = 9 / k; let best = null, d = near;
    for (const s of J.shapes) { if (x < s.box[0] - near || y < s.box[1] - near || x > s.box[2] + near || y > s.box[3] + near) continue; const q = CORE.distanceTo(s.xy, s.closed, x, y); if (q < d) { d = q; best = s; } }
    if (!best) for (const s of J.shapes) if (s.closed && (!best || s.area < best.area) && CORE.contains(s.xy, x, y)) best = s;
    return best;
  }
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = { at: place(e), moved: false }; };
  cv.onpointermove = e => {
    const p = pointer = place(e);
    if (drag) { const dx = p[0] - drag.at[0], dy = p[1] - drag.at[1]; if (drag.moved || Math.hypot(dx, dy) > 4) { drag.moved = true; tx += dx; ty += dy; drag.at = p; } }
    else if (J.step === 3 && J.shapes.length) { const s = hit(p); hover = s ? s.id : -1; cv.style.cursor = s ? 'pointer' : ''; }
    draw();
  };
  cv.onpointerup = e => { if (drag && !drag.moved && J.step === 3) { const s = hit(place(e)); if (s) act('group', { id: groupOf(s.id).index, reveal: true }); } drag = null; };
  cv.onpointerleave = () => { pointer = null; hover = -1; draw(); };
  cv.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), [x, y] = place(e); if (k * f > 200 || k * f < 0.05) return; tx = x - (x - tx) * f; ty = y - (y - ty) * f; k *= f; draw(); }, { passive: false });
  return { draw, fit() { fitKey = ''; draw(); } };
})();
const FILE_COLOURS = ['#2457d6', '#c0267a', '#0a8577', '#c2410c', '#7b3ff2', '#4d7c0f'], fileColour = i => FILE_COLOURS[i % FILE_COLOURS.length];
