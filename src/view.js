/* ================= viewport: 2D plan view, toolpaths, 3D material preview ================= */
const cv = $('#cv'), ctx = cv.getContext('2d');
const V = { s: 1, x: 0, y: 0, key: '', mode: '3d', hover: null };          // 2D view transform
const cam = { yaw: -0.55, el: 0.85, k: 1, px: 0, py: 0, zx: 1, key: '' };   // 3D camera
const CUTCOL = { outside: '#2457d6', inside: '#7c3aed', pocket: '#0e9488', engrave: '#d97706', vcarve: '#db2777', chamfer: '#16a34a', none: '#a3aab6' };
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const matColor = (k) => { const m = MATERIALS.find(x => x.id === S.material) || MATERIALS[0]; const a = hexRGB(m.col[0]), b = hexRGB(m.col[1]); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };

function viewRect() {
  if (!S.shapes.length) return [0, 0, 100, 100];
  if (S.step <= 1 || !S.material) { const [ox, oy] = partOff(); return [ox, oy, ox + S.size[0], oy + S.size[1]]; }
  const cp = clampPlan(), r = cp.rect;
  return cp.jaws ? [r[0] - 6, r[1] - 10, r[2] + 6, r[3] + 10] : r;
}
function fitView() {
  const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  const b = viewRect(), padX = W < 500 ? 34 : 70, top = 70, bot = S.step === 5 ? 96 : 46;
  const s = Math.min((W - padX * 2) / Math.max(1, b[2] - b[0]), (H - top - bot) / Math.max(1, b[3] - b[1]));
  V.s = s; V.x = (W - (b[2] - b[0]) * s) / 2 - b[0] * s; V.y = top + (H - top - bot + (b[3] - b[1]) * s) / 2 + b[1] * s;
}
function fit3() {
  const W = cv.clientWidth, H = cv.clientHeight, b = viewRect();
  const size = Math.max(b[2] - b[0], b[3] - b[1], (S.thickness || 5) * 3);
  cam.k = Math.min(W, H - 140) / size * 0.8; cam.px = 0; cam.py = 10; cam.yaw = -0.55; cam.el = 0.85;
}
const tx = (x, y) => [x * V.s + V.x, -y * V.s + V.y];
function resize() {
  const d = window.devicePixelRatio || 1;
  cv.width = Math.round(cv.clientWidth * d); cv.height = Math.round(cv.clientHeight * d); ctx.setTransform(d, 0, 0, d, 0, 0);
  V.key = ''; cam.key = ''; draw();
}
new ResizeObserver(resize).observe(cv);
// refit when what is being shown changes size (not on every redraw, so zoom and pan stay put)
function autoFit() {
  const b = viewRect(), k = [S.step <= 1 || !S.material ? 'p' : 's', ...b.map(v => v.toFixed(2)), cv.clientWidth, cv.clientHeight, S.step === 5].join(',');
  if (k !== V.key) { V.key = k; fitView(); }
  if (k !== cam.key) { cam.key = k; fit3(); }
}

/* ---------- material removal (height map drawn with WebGL) ---------- */
function stockProfile(c, d) { if (c.type !== 'vbit') return 0; const tipR = (c.tipD || 0) / 2; return d <= tipR ? 0 : (d - tipR) / Math.tan(c.angle * Math.PI / 360); }
function blurHeights(H, nx, ny, r) {
  const T = new Float32Array(H.length), O = new Float32Array(H.length), w = 2 * r + 1;
  for (let j = 0; j < ny; j++) { const row = j * nx; for (let i = 0; i < nx; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += H[row + Math.min(nx - 1, Math.max(0, i + k))]; T[row + i] = sum / w; } }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { let sum = 0; for (let k = -r; k <= r; k++) sum += T[Math.min(ny - 1, Math.max(0, j + k)) * nx + i]; O[j * nx + i] = sum / w; }
  return O;
}
function makeStockSim(canvas, maxCells = 640) {
  const K = { H: null }, G = {};
  function ensure(rect, T, through) {
    const w = rect[2] - rect[0], h = rect[3] - rect[1];
    if (K.H && K.w === w && K.h === h && K.x0 === rect[0] && K.y0 === rect[1] && K.T === T && K.through === through) return false;
    const cell = Math.max(0.06, Math.max(w, h) / maxCells);
    Object.assign(K, { cell, w, h, x0: rect[0], y0: rect[1], T, through, nx: Math.ceil(w / cell) + 1, ny: Math.ceil(h / cell) + 1 });
    K.H = new Float32Array(K.nx * K.ny); K.dirty = true; K.geomDirty = true; K.sent = false; K.d0 = 0; K.d1 = K.ny - 1;
    return true;
  }
  function reset() { if (K.H) { K.H.fill(0); K.dirty = true; K.d0 = 0; K.d1 = K.ny - 1; } }
  function carve(t, ax, ay, az, bx, by, bz) {
    if (!K.H || (az >= 0 && bz >= 0)) return;
    ax -= K.x0; bx -= K.x0; ay -= K.y0; by -= K.y0;
    const r = t.dia / 2, c = K.cell, nx = K.nx, ny = K.ny, H = K.H, floor = -(K.T + 2);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + r) / c));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / c)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + r) / c));
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, rr = r + c * 0.5, r2 = rr * rr, rin = r - c * 0.5;
    for (let j = j0; j <= j1; j++) {
      const y = j * c;
      for (let i = i0; i <= i1; i++) {
        const x = i * c;
        let u = L2 > 1e-12 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = ax + dx * u - x, py = ay + dy * u - y, d2 = px * px + py * py;
        if (d2 > r2) continue;
        const d = Math.sqrt(d2);
        let z = (L2 <= 1e-12 ? Math.min(az, bz) : az + (bz - az) * u) + stockProfile(t, Math.min(d, r));
        if (z < floor) z = floor;
        const k = j * nx + i;
        if (d > rin) { const f = (d - rin) / c; z = z + (H[k] - z) * f; }
        if (z < H[k]) { H[k] = z; K.dirty = true; if (j < K.d0) K.d0 = j; if (j > K.d1) K.d1 = j; }
      }
    }
  }
  function glOK() {
    if (G.gl !== undefined) return !!G.gl;
    let gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: true }) || canvas.getContext('webgl', { antialias: true }); } catch (e) {}
    G.gl = gl;
    if (!gl) return false;
    G.u32 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? true : !!gl.getExtension('OES_element_index_uint');
    const vs = `attribute vec3 aPos; attribute vec3 aN;
      uniform vec3 uC; uniform vec4 uCam; uniform vec4 uView; uniform float uD;
      varying vec3 vN; varying float vZ; varying vec2 vXY;
      void main(){ vec3 p = vec3(aPos.xy - uC.xy, (aPos.z - uC.z) * uCam.w);
        float cy = cos(uCam.x), sy = sin(uCam.x), ce = cos(uCam.y), se = sin(uCam.y);
        float x1 = p.x * cy - p.y * sy, y1 = p.x * sy + p.y * cy;
        float up = y1 * se + p.z * ce, tw = p.z * se - y1 * ce;
        float w = max(uD * 0.2, uD - tw) / uD;
        gl_Position = vec4((uView.x * w + x1 * uCam.z) / (uView.z * 0.5), (-uView.y * w + up * uCam.z) / (uView.w * 0.5), (-tw / (4.0 * uD)) * w, w);
        vN = aN; vZ = aPos.z; vXY = aPos.xy; }`;
    const fs = `precision mediump float;
      uniform vec3 uTop; uniform vec3 uDeep; uniform float uT; uniform float uMode;
      varying vec3 vN; varying float vZ; varying vec2 vXY;
      void main(){
        vec3 n = normalize(vN);
        float l = 0.42 + 0.5 * max(dot(n, normalize(vec3(-0.35, -0.55, 0.8))), 0.0) + 0.18 * max(dot(n, normalize(vec3(0.6, 0.4, 0.5))), 0.0);
        if (uMode > 2.5) { gl_FragColor = vec4(vec3(0.96, 0.62, 0.04) * l, 1.0); return; }
        if (uMode > 1.5) { vec2 g = abs(fract(vXY / 10.0 - 0.5) - 0.5) * 10.0; float line = 1.0 - smoothstep(0.0, 0.25, min(g.x, g.y)); gl_FragColor = vec4(mix(vec3(0.80, 0.83, 0.88), vec3(0.62, 0.66, 0.74), line), 1.0); return; }
        if (uMode < 0.5 && vZ < -uT + 0.002) discard;
        float d = clamp(-vZ / uT, 0.0, 1.0);
        vec3 base = mix(uTop, uDeep, uMode > 0.5 ? 0.35 : d * 0.55);
        gl_FragColor = vec4(base * l, 1.0); }`;
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      G.p = p; G.aPos = gl.getAttribLocation(p, 'aPos'); G.aN = gl.getAttribLocation(p, 'aN');
      for (const u of ['uC', 'uCam', 'uView', 'uD', 'uTop', 'uDeep', 'uT', 'uMode']) G[u] = gl.getUniformLocation(p, u);
      G.pos = gl.createBuffer(); G.nrm = gl.createBuffer(); G.idx = gl.createBuffer(); G.xpos = gl.createBuffer(); G.xnrm = gl.createBuffer(); G.cpos = gl.createBuffer(); G.cnrm = gl.createBuffer();
    } catch (e) { console.error(e); G.gl = null; return false; }
    return true;
  }
  function upload(zx) {
    const gl = G.gl, nx = K.nx, ny = K.ny, c = K.cell, H = K.H;
    if (!K.posArr || K.posArr.length !== nx * ny * 3) { K.posArr = new Float32Array(nx * ny * 3); K.nArr = new Float32Array(nx * ny * 3); K.geomDirty = true; }
    const full = K.geomDirty || K.zxUp !== zx || !K.sent;
    const r0 = full ? 0 : Math.max(0, K.d0 - 3), r1 = full ? ny - 1 : Math.min(ny - 1, K.d1 + 3);
    K.d0 = Infinity; K.d1 = -Infinity;
    if (r1 < r0) { K.dirty = false; return; }
    const P = K.posArr, N = K.nArr;
    const b0 = Math.max(0, r0 - 3), b1 = Math.min(ny - 1, r1 + 3), sub = H.subarray(b0 * nx, (b1 + 1) * nx);
    const B = blurHeights(sub, nx, b1 - b0 + 1, 2);
    for (let j = r0; j <= r1; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, q = k * 3, z = H[k], kb = k - b0 * nx;
      P[q] = K.x0 + Math.min(i * c, K.w); P[q + 1] = K.y0 + Math.min(j * c, K.h); P[q + 2] = z;
      const il = i > 0 ? 1 : 0, ir = i < nx - 1 ? 1 : 0, jd = j > 0 ? nx : 0, ju = j < ny - 1 ? nx : 0;
      const zl = B[kb - il], zr = B[kb + ir], zd = B[kb - jd], zu = B[kb + ju];
      const ny2 = (jd ? 1 : 0) + (ju ? 1 : 0) || 1;
      const ax = -(zr - zl) * zx / ((il + ir || 1) * c), ay = -(zu - zd) * zx / (ny2 * c);
      const len = Math.hypot(ax, ay, 1); N[q] = ax / len; N[q + 1] = ay / len; N[q + 2] = 1 / len;
    }
    if (full) {
      gl.bindBuffer(gl.ARRAY_BUFFER, G.pos); gl.bufferData(gl.ARRAY_BUFFER, P, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.nrm); gl.bufferData(gl.ARRAY_BUFFER, N, gl.DYNAMIC_DRAW);
      K.sent = true;
    } else {
      const o = r0 * nx * 3, e = (r1 + 1) * nx * 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.pos); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, P.subarray(o, e));
      gl.bindBuffer(gl.ARRAY_BUFFER, G.nrm); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, N.subarray(o, e));
    }
    if (K.geomDirty) {
      const cells = (nx - 1) * (ny - 1), I = G.u32 ? new Uint32Array(cells * 6) : new Uint16Array(cells * 6);
      let o = 0;
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if ((i + j) & 1) { I[o++] = a; I[o++] = b; I[o++] = e; I[o++] = a; I[o++] = e; I[o++] = d; } else { I[o++] = a; I[o++] = b; I[o++] = d; I[o++] = b; I[o++] = e; I[o++] = d; } }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); K.nIdx = o;
      const T = -K.T, w = K.w, h = K.h, bz = T - K.through - 0.8, pad = 25, X = [], NN = [];
      const quad = (pts, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { X.push(pts[k][0] + K.x0, pts[k][1] + K.y0, pts[k][2]); NN.push(...n); } };
      quad([[-pad, -pad, bz], [w + pad, -pad, bz], [w + pad, h + pad, bz], [-pad, h + pad, bz]], [0, 0, 1]);
      K.bedCount = 6;
      quad([[0, 0, 0], [w, 0, 0], [w, 0, T], [0, 0, T]], [0, -1, 0]);
      quad([[w, 0, 0], [w, h, 0], [w, h, T], [w, 0, T]], [1, 0, 0]);
      quad([[w, h, 0], [0, h, 0], [0, h, T], [w, h, T]], [0, 1, 0]);
      quad([[0, h, 0], [0, 0, 0], [0, 0, T], [0, h, T]], [-1, 0, 0]);
      K.xCount = X.length / 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.xpos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(X), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.xnrm); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(NN), gl.STATIC_DRAW);
      K.geomDirty = false;
    }
    K.dirty = false; K.zxUp = zx;
  }
  function setClamps(list) {
    const gl = G.gl, X = [], NN = [];
    for (const c of list || []) {
      const [x0, y0, x1, y1] = c, z0 = 0, z1 = 8;
      const q = (pts, n) => { for (const k of [0, 1, 2, 0, 2, 3]) { X.push(...pts[k]); NN.push(...n); } };
      q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
      q([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
      q([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
      q([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [0, 1, 0]);
      q([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0]);
    }
    G.cCount = X.length / 3;
    if (!G.cCount) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, G.cpos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(X), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.cnrm); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(NN), gl.STATIC_DRAW);
  }
  function draw(v) {
    const gl = G.gl, dpr = window.devicePixelRatio || 1;
    canvas.style.visibility = 'visible';
    if (canvas.width !== Math.round(v.W * dpr) || canvas.height !== Math.round(v.H * dpr)) { canvas.width = Math.round(v.W * dpr); canvas.height = Math.round(v.H * dpr); G.vk = ''; }
    let changed = false;
    if (K.geomDirty || K.zxUp !== v.zx || K.dirty) { upload(v.zx); changed = true; }
    const ck = JSON.stringify(v.clamps || []); if (ck !== G.ck) { G.ck = ck; setClamps(v.clamps); changed = true; }
    const vk = [v.yaw, v.el, v.k, v.zx, v.px, v.py, v.W, v.H, ...v.center, v.D, ...v.top].join(',');
    if (!changed && vk === G.vk) return;
    G.vk = vk;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(G.p);
    gl.uniform3f(G.uC, ...v.center); gl.uniform4f(G.uCam, v.yaw, v.el, v.k, v.zx); gl.uniform4f(G.uView, v.px, v.py, v.W, v.H); gl.uniform1f(G.uD, v.D);
    gl.uniform3f(G.uTop, ...v.top); gl.uniform3f(G.uDeep, ...v.deep); gl.uniform1f(G.uT, K.T);
    const attrib = (buf, loc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
    attrib(G.xpos, G.aPos); attrib(G.xnrm, G.aN);
    gl.uniform1f(G.uMode, 2); gl.drawArrays(gl.TRIANGLES, 0, K.bedCount);
    gl.uniform1f(G.uMode, 1); gl.drawArrays(gl.TRIANGLES, K.bedCount, K.xCount - K.bedCount);
    if (G.cCount) { attrib(G.cpos, G.aPos); attrib(G.cnrm, G.aN); gl.uniform1f(G.uMode, 3); gl.drawArrays(gl.TRIANGLES, 0, G.cCount); }
    attrib(G.pos, G.aPos); attrib(G.nrm, G.aN);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idx);
    gl.uniform1f(G.uMode, 0); gl.drawElements(gl.TRIANGLES, K.nIdx, G.u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  }
  const hide = () => { canvas.style.visibility = 'hidden'; };
  return { K, ensure, reset, carve, glOK, draw, hide };
}
const SS = makeStockSim($('#gl'));

/* ---------- the simulated run: every move of the chosen files, with times ---------- */
let SIM = null;
const P = { t: 1, playing: false, speed: 20, file: 'all', last: 0, upTo: 0 };
function buildSim() {
  const list = P.file === 'all' ? S.results : S.results.filter(r => r.index === +P.file);
  const moves = [], cum = [], tool = [], file = [];
  let off = 0;
  for (const r of list) {
    for (let i = 0; i < r.out.moves.length; i++) { moves.push(r.out.moves[i]); cum.push(off + r.out.cum[i]); tool.push(r.cutter); file.push(r.index); }
    off += r.out.cum[r.out.cum.length - 1] || 0;
  }
  SIM = { moves, cum, tool, file, total: off || 1e-6, key: S.results };
  P.upTo = 0; SS.reset();
}
function simIndex() {
  const cum = SIM.cum, tNow = P.t * SIM.total;
  if (P.t >= 1) return SIM.moves.length;
  let lo = 0, hi = cum.length; while (lo < hi) { const md = (lo + hi) >> 1; if (cum[md] <= tNow) lo = md + 1; else hi = md; }
  return lo;
}
function stockAdvance(n) {
  const ms = MS();
  if (SS.ensure(clampPlan().rect, S.thickness, ms.through)) P.upTo = 0;
  if (n < P.upTo) { SS.reset(); P.upTo = 0; }
  const mv = SIM.moves;
  for (let i = P.upTo; i < n; i++) {
    const a = i > 0 && SIM.file[i - 1] === SIM.file[i] ? mv[i - 1] : { x: 0, y: 0, z: ms.safeZ }, b = mv[i];
    if (!b.rapid) SS.carve(SIM.tool[i], a.x, a.y, a.z, b.x, b.y, b.z);
  }
  P.upTo = n;
}

/* ---------- drawing ---------- */
const showSim = () => S.step >= 5 && S.results.length && !S.stale && SIM;
let rafDraw = 0;
const draw = () => { if (!rafDraw) rafDraw = requestAnimationFrame(() => { rafDraw = 0; drawNow(); }); };
function drawNow() {
  const W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  autoFit();
  ctx.clearRect(0, 0, W, H);
  $('#empty').innerHTML = S.shapes.length ? '' : S.step >= 1 ? '<div><svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">' + ICON.upload.replace(/<\/?svg[^>]*>/g, '') + '</svg><p>Your drawing will appear here</p></div>' : '';
  if (!S.shapes.length) { SS.hide(); return; }
  if (showSim() && V.mode === '3d') return draw3();
  SS.hide();
  draw2();
}
function pathOf(pts, closed, ox = 0, oy = 0) { const p = new Path2D(); pts.forEach((q, i) => { const [a, b] = tx(q[0] + ox, q[1] + oy); i ? p.lineTo(a, b) : p.moveTo(a, b); }); if (closed) p.closePath(); return p; }
function grid(b) {
  const W = cv.clientWidth, H = cv.clientHeight, step = V.s > 3 ? 10 : V.s > 0.8 ? 50 : 100;
  ctx.lineWidth = 1;
  for (const [st, col] of [[step / (V.s > 3 ? 10 : 5), '#f1f3f7'], [step, '#e3e7ee']]) {
    if (st * V.s < 6) continue;
    ctx.strokeStyle = col; ctx.beginPath();
    const x0 = Math.floor((-V.x) / V.s / st) * st, x1 = (W - V.x) / V.s, y0 = Math.floor(((V.y - H) / V.s) / st) * st, y1 = V.y / V.s;
    for (let x = x0; x <= x1; x += st) { const [a] = tx(x, 0); ctx.moveTo(Math.round(a) + .5, 0); ctx.lineTo(Math.round(a) + .5, H); }
    for (let y = y0; y <= y1; y += st) { const [, c] = tx(0, y); ctx.moveTo(0, Math.round(c) + .5); ctx.lineTo(W, Math.round(c) + .5); }
    ctx.stroke();
  }
}
function dimLine(x0, y0, x1, y1, text, side) {
  ctx.save(); ctx.strokeStyle = '#8a93a3'; ctx.fillStyle = '#5d6778'; ctx.lineWidth = 1; ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  const [a, b] = tx(x0, y0), [c, d] = tx(x1, y1);
  ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d);
  const hz = Math.abs(b - d) < 1;
  if (hz) { ctx.moveTo(a, b - 5); ctx.lineTo(a, b + 5); ctx.moveTo(c, d - 5); ctx.lineTo(c, d + 5); } else { ctx.moveTo(a - 5, b); ctx.lineTo(a + 5, b); ctx.moveTo(c - 5, d); ctx.lineTo(c + 5, d); }
  ctx.stroke();
  const tw = ctx.measureText(text).width + 10;
  if (hz) { ctx.fillStyle = '#fbfbfd'; ctx.fillRect((a + c) / 2 - tw / 2, b - 9, tw, 18); ctx.fillStyle = '#5d6778'; ctx.textAlign = 'center'; ctx.fillText(text, (a + c) / 2, b + 4); }
  else { ctx.translate(a, (b + d) / 2); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#fbfbfd'; ctx.fillRect(-tw / 2, -9, tw, 18); ctx.fillStyle = '#5d6778'; ctx.textAlign = 'center'; ctx.fillText(text, 0, 4); }
  ctx.restore();
}
function originMark() {
  const [a, b] = tx(0, 0);
  ctx.save(); ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#e4572e'; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + 34, b); ctx.stroke();
  ctx.strokeStyle = '#17914a'; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a, b - 34); ctx.stroke();
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#e4572e'; ctx.fillText('X', a + 37, b + 4); ctx.fillStyle = '#17914a'; ctx.fillText('Y', a - 4, b - 38);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#18202e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a, b, 6.5, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#18202e'; ctx.beginPath(); ctx.arc(a, b, 2.2, 0, 7); ctx.fill();
  ctx.fillStyle = '#18202e'; ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif'; ctx.fillText('ZERO', a + 8, b + 17);
  ctx.restore();
}
function draw2() {
  const [ox, oy] = partOff(), [W, Hh] = S.size, st = S.step;
  const showStock = st >= 2 && S.material;
  grid();
  if (showStock) {
    const cp = clampPlan(), r = cp.rect;
    const [a, b] = tx(r[0], r[3]), [c, d] = tx(r[2], r[1]);
    ctx.fillStyle = matColor(0.05); ctx.strokeStyle = matColor(0.75); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.rect(a, b, c - a, d - b); ctx.fill(); ctx.stroke();
    for (const p of cp.pads) { const [e, f] = tx(p[0], p[3]), [g, h] = tx(p[2], p[1]); ctx.fillStyle = cp.jaws ? 'rgba(90,99,114,.8)' : 'rgba(245,158,11,.85)'; ctx.strokeStyle = cp.jaws ? '#3a434f' : '#b45309'; ctx.beginPath(); ctx.rect(e, f, g - e, h - f); ctx.fill(); ctx.stroke(); }
    if (st === 2) { const jd = cp.jaws ? 8 : 0; dimLine(r[0], r[1] - jd - 14 / V.s * 1.6, r[2], r[1] - jd - 14 / V.s * 1.6, `${fmt(r[2] - r[0], 0)} mm`); dimLine(r[0] - 6 * !!cp.jaws - 22 / V.s, r[1], r[0] - 6 * !!cp.jaws - 22 / V.s, r[3], `${fmt(r[3] - r[1], 0)} mm`); }
  }
  // finished results: toolpath view during preview
  if (showSim()) return drawPaths2();
  const sel = st === 3 && S.sel !== null ? new Set((groupOf(S.sel) || { ids: [] }).ids) : new Set();
  const hov = st === 3 && V.hover !== null ? new Set((groupOf(V.hover) || { ids: [] }).ids) : new Set();
  // planned toolpaths (Cutters step)
  if (st === 4 && S.results.length) {
    ctx.lineWidth = 1; ctx.globalAlpha = .55;
    for (const r of S.results) { ctx.strokeStyle = FILECOL[r.index % FILECOL.length]; for (const g of r.plan.groups) for (const L of g.loops) ctx.stroke(pathOf(L.pts, L.closed, ox, oy)); }
    ctx.globalAlpha = 1;
  }
  for (const s of S.shapes) {
    const o = S.ops[s.id] || { type: defaultCut(s) }, p = pathOf(s.pts, s.closed, ox, oy);
    const col = st >= 3 ? CUTCOL[o.type] : '#18202e';
    if (st >= 3 && s.closed && o.type === 'pocket') { ctx.fillStyle = col + '33'; ctx.fill(p, 'evenodd'); }
    if (st >= 3 && s.closed && o.type === 'vcarve') { ctx.fillStyle = col + '26'; ctx.fill(p); }
    if (sel.has(s.id) || hov.has(s.id)) { ctx.strokeStyle = sel.has(s.id) ? 'rgba(36,87,214,.28)' : 'rgba(36,87,214,.16)'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.stroke(p); }
    ctx.strokeStyle = col; ctx.lineWidth = sel.has(s.id) ? 2.6 : 1.7; ctx.setLineDash(o.type === 'none' && st >= 3 ? [4, 4] : []);
    ctx.stroke(p); ctx.setLineDash([]);
  }
  if (st === 1) { dimLine(ox, oy - 18 / V.s, ox + W, oy - 18 / V.s, `${fmt(W, 1)} mm`); dimLine(ox - 22 / V.s, oy, ox - 22 / V.s, oy + Hh, `${fmt(Hh, 1)} mm`); }
  originMark();
}
const FILECOL = ['#2457d6', '#db2777', '#0e9488', '#d97706', '#7c3aed', '#16a34a'];
// preview in plan view: cut so far drawn at the cutter's width, darker where deeper
function drawPaths2() {
  const mv = SIM.moves, n = simIndex(), NB = 6, done = Array.from({ length: NB }, () => new Path2D()), ahead = new Path2D(), safe = MS().safeZ, T = cutDepth() || 1;
  const widths = new Map();
  let px = 0, py = 0, pz = safe;
  for (let i = 0; i < mv.length; i++) {
    const q = mv[i];
    if (i > 0 && SIM.file[i - 1] !== SIM.file[i]) { px = 0; py = 0; pz = safe; }
    if (!q.rapid && (q.z < 0 || pz < 0)) {
      const [a1, b1] = tx(px, py), [a2, b2] = tx(q.x, q.y);
      if (i < n) {
        const c = SIM.tool[i], z = Math.min(q.z, pz), wdt = c.type === 'vbit' ? Math.min(c.dia, (c.tipD || 0) + 2 * -z * Math.tan(c.angle * Math.PI / 360)) : c.dia;
        const bi = Math.max(0, Math.min(NB - 1, Math.floor(-z / T * NB)));
        const key = bi + ':' + wdt.toFixed(2); if (!widths.has(key)) widths.set(key, { bi, w: wdt, p: new Path2D() });
        const e = widths.get(key).p; e.moveTo(a1, b1); e.lineTo(a2, b2);
      } else { ahead.moveTo(a1, b1); ahead.lineTo(a2, b2); }
    }
    px = q.x; py = q.y; pz = q.z;
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const e of [...widths.values()].sort((a, b) => a.bi - b.bi)) { ctx.strokeStyle = matColor(0.35 + 0.65 * (e.bi + 1) / NB); ctx.lineWidth = Math.max(1, e.w * V.s); ctx.stroke(e.p); }
  ctx.lineCap = 'butt'; ctx.strokeStyle = '#2457d6'; ctx.globalAlpha = .35; ctx.lineWidth = 1; ctx.stroke(ahead); ctx.globalAlpha = 1;
  originMark();
  const k = Math.max(0, n - 1), q = mv[k];
  if (q && P.t < 1) {
    const c = SIM.tool[k], [a, b] = tx(q.x, q.y);
    ctx.fillStyle = q.z < 0 ? 'rgba(228,87,46,.35)' : 'rgba(141,149,165,.35)'; ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(a, b, Math.max(4, c.dia / 2 * V.s), 0, 7); ctx.fill(); ctx.stroke();
  }
  playLabel(q, k);
}
function proj3() {
  const W = cv.clientWidth, H = cv.clientHeight, b = viewRect();
  const tx0 = (b[0] + b[2]) / 2, ty0 = (b[1] + b[3]) / 2, tz0 = -S.thickness / 2;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), ce = Math.cos(cam.el), se = Math.sin(cam.el);
  const D = Math.max(b[2] - b[0], b[3] - b[1]) * 3;
  return (x, y, z) => {
    const X = x - tx0, Y = y - ty0, Z = (z - tz0) * cam.zx;
    const x1 = X * cy - Y * sy, y1 = X * sy + Y * cy;
    const up = y1 * se + Z * ce, tw = Z * se - y1 * ce;
    const p = D / Math.max(D * 0.2, D - tw);
    return [W / 2 + cam.px + x1 * cam.k * p, H / 2 + cam.py - up * cam.k * p];
  };
}
function draw3() {
  const W = cv.clientWidth, H = cv.clientHeight, n = simIndex(), b = viewRect(), mv = SIM.moves, safe = MS().safeZ;
  const Pj = proj3();
  if (SS.glOK()) {
    stockAdvance(n);
    const m = MATERIALS.find(x => x.id === S.material) || MATERIALS[0];
    SS.draw({ yaw: cam.yaw, el: cam.el, k: cam.k, zx: cam.zx, px: cam.px, py: cam.py, W, H, center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, -S.thickness / 2], D: Math.max(b[2] - b[0], b[3] - b[1]) * 3,
      top: hexRGB(m.col[0]).map(v => v / 255), deep: hexRGB(m.col[1]).map(v => v / 255), clamps: clampPlan().jaws ? [] : clampPlan().pads });
  } else {
    // no WebGL: outline of the block and the toolpath as lines
    SS.hide();
    const T = -S.thickness, C = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
    const poly = (pts, fill, a) => { ctx.beginPath(); pts.forEach((q, i) => { const [x, y] = Pj(...q); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.globalAlpha = a; ctx.fillStyle = fill; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = '#8a93a3'; ctx.stroke(); };
    poly(C.map(c => [c[0], c[1], T]), matColor(.3), .4);
    for (let i = 0; i < 4; i++) { const a = C[i], c = C[(i + 1) % 4]; poly([[a[0], a[1], 0], [c[0], c[1], 0], [c[0], c[1], T], [a[0], a[1], T]], matColor(.3), .2); }
    const done = new Path2D(); let px = 0, py = 0, pz = safe;
    for (let i = 0; i < n; i++) { const q = mv[i]; if (i > 0 && SIM.file[i - 1] !== SIM.file[i]) { px = 0; py = 0; pz = safe; } if (!q.rapid) { const [a1, b1] = Pj(px, py, pz), [a2, b2] = Pj(q.x, q.y, q.z); done.moveTo(a1, b1); done.lineTo(a2, b2); } px = q.x; py = q.y; pz = q.z; }
    ctx.strokeStyle = matColor(1); ctx.lineWidth = 1.4; ctx.stroke(done);
  }
  // remaining path, axes and the cutter on top
  const ahead = new Path2D(); let px = 0, py = 0, pz = safe;
  for (let i = 0; i < mv.length; i++) { const q = mv[i]; if (i > 0 && SIM.file[i - 1] !== SIM.file[i]) { px = 0; py = 0; pz = safe; } if (i >= n && !q.rapid) { const [a1, b1] = Pj(px, py, pz), [a2, b2] = Pj(q.x, q.y, q.z); ahead.moveTo(a1, b1); ahead.lineTo(a2, b2); } px = q.x; py = q.y; pz = q.z; }
  ctx.strokeStyle = '#2457d6'; ctx.globalAlpha = .3; ctx.lineWidth = 1; ctx.stroke(ahead); ctx.globalAlpha = 1;
  const [ox, oy] = Pj(0, 0, 0);
  for (const [v, col, l] of [[[25, 0, 0], '#e4572e', 'X'], [[0, 25, 0], '#17914a', 'Y'], [[0, 0, 25 / cam.zx], '#1240e0', 'Z']]) {
    const [a, c2] = Pj(...v); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(a, c2); ctx.stroke(); ctx.fillStyle = col; ctx.font = '700 12px "Segoe UI", system-ui, sans-serif'; ctx.fillText(l, a + 4, c2 + 4);
  }
  const k = Math.max(0, n - 1), q = mv[k];
  if (q && P.t < 1) {
    const c = SIM.tool[k], [a1, b1] = Pj(q.x, q.y, q.z), [a2, b2] = Pj(q.x, q.y, q.z + 30 / cam.zx);
    ctx.strokeStyle = '#9aa3b5'; ctx.lineWidth = Math.max(3, c.dia * cam.k * 0.9); ctx.globalAlpha = .9; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(a1, b1, 4, 0, 7); ctx.fill();
  }
  playLabel(q, k);
}
const clock = min => { const s = Math.max(0, Math.round(min * 60)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
function playLabel(q, k) {
  const el = $('#ptime'); if (!el) return;
  const fileTxt = S.results.length > 1 && SIM.file[k] !== undefined ? `File ${SIM.file[k] + 1} · ` : '';
  el.textContent = P.t >= 1 ? `Finished · estimated machine time ${fmtT(SIM.total)}` : `${fileTxt}${clock(P.t * SIM.total)} of ${clock(SIM.total)}${q ? ` · depth ${fmt(Math.max(0, -q.z), 2)} mm` : ''}`;
  $('#scrub').value = Math.round(P.t * 1000);
}

/* ---------- playback ---------- */
const SPEEDS = [1, 2, 5, 10, 20, 50, 100, 200];
function setupPlayback() {
  if (!SIM || SIM.key !== S.results) buildSim();
  const sel = $('#pspeed');
  sel.innerHTML = SPEEDS.map(s => `<option value="${s}">${s === 1 ? 'Real speed' : s + '× faster'}</option>`).join('');
  // pick a speed that shows the whole job in about a minute
  P.speed = SPEEDS.find(s => SIM.total * 60 / s <= 60) || 200; sel.value = P.speed;
  setPlay(false);
}
function setPlay(on) { P.playing = on; $('#pbtn').innerHTML = on ? ICON.pause : ICON.play; if (on) { if (P.t >= 1) P.t = 0; P.last = performance.now(); requestAnimationFrame(tick); } }
function tick(now) {
  if (!P.playing || S.step !== 5) return;
  const dt = Math.min(0.1, (now - P.last) / 1000); P.last = now;
  P.t = Math.min(1, P.t + dt * P.speed / 60 / SIM.total);
  if (P.t >= 1) setPlay(false);
  drawNow();
  if (P.playing) requestAnimationFrame(tick);
}
$('#pbtn').onclick = () => setPlay(!P.playing);
$('#scrub').oninput = e => { P.t = e.target.value / 1000; if (P.playing) setPlay(false); draw(); };
$('#pspeed').onchange = e => { P.speed = +e.target.value; };

/* ---------- mouse: select shapes, pan, zoom, orbit ---------- */
function worldAt(ev) { const rc = cv.getBoundingClientRect(), [ox, oy] = partOff(); return [(ev.clientX - rc.left - V.x) / V.s - ox, -(ev.clientY - rc.top - V.y) / V.s - oy]; }
function hitShape(p) {
  let best = null, bd = 8 / V.s;
  for (const s of S.shapes) for (let i = 0; i < s.pts.length - (s.closed ? 0 : 1); i++) {
    const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    if (d < bd) { bd = d; best = s; }
  }
  if (best) return best;
  let inner = null;
  for (const s of S.shapes) if (s.closed && CNC.inside(p, s.pts) && (!inner || s.area < inner.area)) inner = s;
  return inner;
}
let drag = null;
const is3 = () => showSim() && V.mode === '3d';
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false, btn: e.button, shift: e.shiftKey }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!drag) {
    if (S.step === 3 && S.shapes.length) { const h = hitShape(worldAt(e)); const id = h ? h.id : null; if (id !== V.hover) { V.hover = id; cv.style.cursor = h ? 'pointer' : 'default'; draw(); } }
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
  if (is3() && drag.btn === 0 && !drag.shift) { cam.yaw += dx * 0.008; cam.el = Math.max(0.05, Math.min(1.55, cam.el + dy * 0.006)); }
  else if (is3()) { cam.px += dx; cam.py += dy; }
  else { V.x += dx; V.y += dy; }
  draw();
});
cv.addEventListener('pointerup', e => {
  if (drag && !drag.moved && S.step === 3) { const h = hitShape(worldAt(e)); if (h) selectShape(h.id); }
  drag = null;
});
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(-e.deltaY * 0.0015), rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top;
  if (is3()) { const W = cv.clientWidth, H = cv.clientHeight; cam.k *= f; cam.px = (cam.px - (mx - W / 2)) * f + (mx - W / 2); cam.py = (cam.py - (my - H / 2)) * f + (my - H / 2); }
  else { V.x = mx - (mx - V.x) * f; V.y = my - (my - V.y) * f; V.s *= f; }
  draw();
}, { passive: false });
cv.addEventListener('dblclick', () => { fitView(); fit3(); draw(); });
