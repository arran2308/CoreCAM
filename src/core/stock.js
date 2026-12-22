/* The block of material as a grid of heights (0 = top surface). Cutting lowers it. */
class Stock {
  constructor(rect, thickness, below, most = 720) {
    const w = rect[2] - rect[0], h = rect[3] - rect[1];
    this.rect = rect; this.cell = Math.max(0.08, Math.max(w, h) / most); this.nx = Math.ceil(w / this.cell) + 1; this.ny = Math.ceil(h / this.cell) + 1;
    this.thickness = thickness; this.floor = -(thickness + below + 0.5); this.z = new Float32Array(this.nx * this.ny); this.touched = [0, 0, this.nx - 1, this.ny - 1];
  }
  load(z) { this.z.set(z); this.touched = [0, 0, this.nx - 1, this.ny - 1]; }
  clear() { this.z.fill(0); this.touched = [0, 0, this.nx - 1, this.ny - 1]; }
  /* One straight move of a cutter from a to b. The area swept is a rounded bar, worked out row by row. */
  cut(tool, ax, ay, az, bx, by, bz) {
    if (az >= 0 && bz >= 0) return;
    const c = this.cell, H = this.z, nx = this.nx, r = tool.dia / 2, r2 = r * r; ax -= this.rect[0]; bx -= this.rect[0]; ay -= this.rect[1]; by -= this.rect[1];
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - r) / c)), j1 = Math.min(this.ny - 1, Math.floor((Math.max(ay, by) + r) / c)); if (j0 > j1) return;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, l = Math.sqrt(l2), ox = l ? -dy / l * r : 0, oy = l ? dx / l * r : 0;
    const cone = tool.type === 'vbit', tip = cone ? (tool.tipD || 0) / 2 : 0, rise = cone ? 1 / Math.tan(tool.angle * Math.PI / 360) : 0, level = !cone && az === bz, low = this.floor;
    let i0 = nx, i1 = -1;
    for (let j = j0; j <= j1; j++) {
      const y = j * c; let a = Infinity, b = -Infinity;
      let q = r2 - (y - ay) ** 2; if (q >= 0) { q = Math.sqrt(q); a = ax - q; b = ax + q; }
      q = r2 - (y - by) ** 2; if (q >= 0) { q = Math.sqrt(q); if (bx - q < a) a = bx - q; if (bx + q > b) b = bx + q; }
      if (dy) for (let s = -1; s <= 1; s += 2) { const t = (y - ay - s * oy) / dy; if (t >= 0 && t <= 1) { const x = ax + s * ox + dx * t; if (x < a) a = x; if (x > b) b = x; } }
      if (a > b) continue;
      const p0 = Math.max(0, Math.ceil(a / c)), p1 = Math.min(nx - 1, Math.floor(b / c)); if (p0 > p1) continue;
      if (p0 < i0) i0 = p0; if (p1 > i1) i1 = p1;
      const row = j * nx;
      if (level) { const z = az < low ? low : az; for (let i = p0; i <= p1; i++) if (H[row + i] > z) H[row + i] = z; continue; }
      for (let i = p0; i <= p1; i++) {
        const x = i * c; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        let z = l2 ? az + (bz - az) * t : Math.min(az, bz);
        if (cone) { const d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d > tip) z += (d - tip) * rise; }
        if (z < low) z = low; if (H[row + i] > z) H[row + i] = z;
      }
    }
    if (i1 >= i0) { const t = this.touched; if (!t) this.touched = [i0, j0, i1, j1]; else { if (i0 < t[0]) t[0] = i0; if (j0 < t[1]) t[1] = j0; if (i1 > t[2]) t[2] = i1; if (j1 > t[3]) t[3] = j1; } }
  }
}
/* Every move of every file on one time line. */
function joinRuns(files, safe) {
  let n = 0; for (const f of files) n += f.times.length;
  const xyz = new Float32Array(n * 3), feed = new Float32Array(n), time = new Float64Array(n), tool = new Uint8Array(n), start = new Uint8Array(n);
  let k = 0, t = 0;
  files.forEach((f, q) => { for (let i = 0; i < f.times.length; i++, k++) { xyz[3 * k] = f.moves[4 * i]; xyz[3 * k + 1] = f.moves[4 * i + 1]; xyz[3 * k + 2] = f.moves[4 * i + 2]; feed[k] = f.moves[4 * i + 3]; time[k] = t + f.times[i]; tool[k] = q; if (!i) start[k] = 1; } if (f.times.length) t = time[k - 1]; });
  return { n, xyz, feed, time, tool, start, safe, tools: files.map(f => f.cutter), total: t };
}
function runMoves(stock, run, from, to) {
  const p = run.xyz;
  for (let i = from; i < to; i++) {
    if (!run.feed[i]) continue;
    const k = 3 * i, s = run.start[i];
    stock.cut(run.tools[run.tool[i]], s ? 0 : p[k - 3], s ? 0 : p[k - 2], s ? run.safe : p[k - 1], p[k], p[k + 1], p[k + 2]);
  }
}
/* Snapshots through the job, so the preview can jump to any moment at once. */
function snapshots(rect, thickness, below, run, count = 24) {
  const st = new Stock(rect, thickness, below), out = []; let done = 0;
  for (let k = 1; k <= count; k++) { const to = Math.round(run.n * k / count); runMoves(st, run, done, to); done = to; out.push({ at: to, z: st.z.slice() }); }
  return out;
}
