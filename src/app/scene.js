/* The 3D preview. The block is a grid whose heights live in a texture on the graphics card, so a cut only sends the
   few heights that changed; the toolpath is uploaded once and coloured by progress. */
const Scene = (() => {
  const cv = $('#scene'); let gl = null, P = {}, tex = null, size = '', stock = null, run = null, lines = null, lineCount = 0, boxes = null, boxCount = 0, tool = null, toolCount = 0, toolFor = null, waiting = 0;
  const cam = { turn: -0.6, tilt: 0.9, zoom: 1, x: 0, y: 0 }; let mode = 'material', drag = null, at = { move: 0, x: 0, y: 0, z: 5, tool: null };
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;';
  const LIGHT = 'vec3 lit(vec3 c, vec3 n, float shine){ vec3 a = normalize(vec3(-.45,-.55,.75)); float d = max(dot(n,a),0.), f = max(dot(n,normalize(vec3(.7,.3,.4))),0.); float s = pow(max(dot(n,normalize(a+vec3(0,-.5,.7))),0.), 40.)*shine; return c*(.46+.5*d+.16*f)+s; }';
  const SHADERS = {
    block: [`${HEAD} uniform mat4 m; uniform sampler2D h; uniform ivec2 n; uniform vec4 r; out vec2 p; out float z;
      void main(){ ivec2 c = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)); vec2 uv = vec2(c)/vec2(n-1); z = texelFetch(h, c, 0).r; p = uv; gl_Position = m*vec4(mix(r.xy, r.zw, uv), z, 1.); }`,
    `${HEAD} ${LIGHT} in vec2 p; in float z; uniform sampler2D h; uniform ivec2 n; uniform vec4 r; uniform float t, grain, metal; uniform vec3 top, deep; out vec4 o;
      void main(){ if (z < -t + .015) discard; vec2 e = 1.3/vec2(n-1), s = (r.zw-r.xy)*e*2.;
        float a = texture(h,(p*vec2(n-1)+.5)/vec2(n)+vec2(e.x,0)).r - texture(h,(p*vec2(n-1)+.5)/vec2(n)-vec2(e.x,0)).r, b = texture(h,(p*vec2(n-1)+.5)/vec2(n)+vec2(0,e.y)).r - texture(h,(p*vec2(n-1)+.5)/vec2(n)-vec2(0,e.y)).r;
        vec3 nrm = normalize(vec3(-a/s.x, -b/s.y, 1.)); vec2 w = mix(r.xy, r.zw, p);
        float g = grain*(.014*sin(w.y*.9+sin(w.x*.035+w.y*.05)*4.)+.011*sin(w.y*3.1+sin(w.x*.021)*9.)+.007*sin(w.y*9.+sin(w.x*.05)*3.)) + metal*.02*sin(w.y*14.);
        vec3 c = mix(top, deep, clamp(-z/t*.75+.0, 0., .8)*step(z,-.02)+.1*step(z,-.02)) + g; o = vec4(lit(c, nrm, metal*.25), 1.); }`],
    solid: [`${HEAD} layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec3 c; uniform mat4 m; uniform vec3 at; out vec3 n; out vec3 k; void main(){ n = b; k = c; gl_Position = m*vec4(a+at,1.); }`,
      `${HEAD} ${LIGHT} in vec3 n; in vec3 k; uniform float alpha; out vec4 o; void main(){ o = vec4(lit(k, normalize(n), .12), 1.)*alpha; }`],
    line: [`${HEAD} layout(location=0) in vec4 a; uniform mat4 m; uniform float done; flat out float s; void main(){ s = (abs(a.w) - 1. < done ? 1. : 0.) + (a.w < 0. ? 2. : 0.); gl_Position = m*vec4(a.xyz,1.); }`,
      `${HEAD} flat in float s; uniform float faint; out vec4 o; void main(){ vec4 c = s > 1.5 ? vec4(.34,.4,.5,.28) : s > .5 ? vec4(.141,.341,.839,1.) : vec4(.36,.47,.66,.45); o = vec4(c.rgb*c.a, c.a); }`]
  };
  function start() {
    if (gl) return true; if (gl === false) return false;
    try {
      gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false }); if (!gl) throw new Error('no WebGL 2');
      for (const k in SHADERS) {
        const p = gl.createProgram(); SHADERS[k].forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(k + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
        gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        P[k] = { p }; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; P[k][n] = gl.getUniformLocation(p, n); }
      }
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; P = {}; tex = lines = boxes = tool = null; size = ''; toolFor = null; }); cv.addEventListener('webglcontextrestored', () => { if (run) load(run, stock); });
    } catch (e) { console.warn('3D preview is not available:', e.message); gl = false; }
    return !!gl;
  }
  const buffer = (old, data, parts, stride) => { const v = old || { a: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(v.a); gl.bindBuffer(gl.ARRAY_BUFFER, v.b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); let o = 0; parts.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n; }); gl.bindVertexArray(null); return v; };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const mesh = () => { const out = []; return { out, quad(a, b, c, d, n, k) { for (const p of [a, b, c, a, c, d]) out.push(...p, ...n, ...k); }, box([x0, y0, x1, y1], z0, z1, k, noTop) {
    if (!noTop) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], k);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], k); this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], k); this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [0, 1, 0], k); this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [-1, 0, 0], k); },
    ring(r0, z0, r1, z1, k) { for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * Math.PI, b = (i + 1) / 28 * 2 * Math.PI, c = [Math.cos(a), Math.sin(a)], d = [Math.cos(b), Math.sin(b)], n = Math.hypot(z1 - z0, r0 - r1) || 1, m = q => [q[0] * (z1 - z0) / n, q[1] * (z1 - z0) / n, (r0 - r1) / n]; for (const [q, r, z] of [[c, r0, z0], [d, r0, z0], [d, r1, z1], [c, r0, z0], [d, r1, z1], [c, r1, z1]]) out.push(q[0] * r, q[1] * r, z, ...m(q), ...k); } } }; };
  function load(r, s) { // a new job: block, holding, toolpath
    run = r; stock = s; if (!start()) return; const T = J.thickness, l = layout(), info = materialInfo(), side = rgb(info.tint[0]).map((v, i) => v * 0.55 + rgb(info.tint[1])[i] * 0.45);
    const m = mesh(), pad = Math.max(30, (l.rect[2] - l.rect[0]) * 0.18), low = -T - 0.6, [x0, y0, x1, y1] = l.rect;
    m.box([x0 - pad, y0 - pad, x1 + pad, y1 + pad], low - 6, low, [0.80, 0.84, 0.90]); m.blockFrom = m.out.length / 9; m.box(l.rect, -T, 0, side, true);
    m.padsFrom = m.out.length / 9; for (const p of l.pads) m.box(p, low, J.hold === 'vice' ? -Math.min(2, T / 3) : 5, [0.82, 0.25, 0.25]);
    boxes = buffer(boxes, new Float32Array(m.out), [3, 3, 3], 9); boxCount = [m.blockFrom, m.padsFrom, m.out.length / 9];
    const v = new Float32Array(r.n * 8); for (let i = 0; i < r.n; i++) { const a = 3 * i, first = r.start[i], w = (i + 1) * (r.feed[i] ? 1 : -1); v.set([first ? 0 : r.xyz[a - 3], first ? 0 : r.xyz[a - 2], first ? r.safe : r.xyz[a - 1], w, r.xyz[a], r.xyz[a + 1], r.xyz[a + 2], w], 8 * i); }
    lines = buffer(lines, v, [4], 4); lineCount = r.n * 2; size = ''; draw();
  }
  function heights() {
    const { nx, ny, z } = stock; gl.activeTexture(gl.TEXTURE0);
    if (size !== nx + 'x' + ny) { if (tex) gl.deleteTexture(tex); tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, nx, ny); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); size = nx + 'x' + ny; stock.touched = [0, 0, nx - 1, ny - 1]; }
    else gl.bindTexture(gl.TEXTURE_2D, tex);
    const t = stock.touched; if (!t) return; stock.touched = null;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, nx); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, t[0]); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, t[1]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, t[0], t[1], t[2] - t[0] + 1, t[3] - t[1] + 1, gl.RED, gl.FLOAT, z);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
  function camera() { // model to screen, column by column
    const r = layout().rect, w = cv.clientWidth, h = cv.clientHeight, cx = (r[0] + r[2]) / 2 - cam.x, cy = (r[1] + r[3]) / 2 - cam.y, R = Math.hypot(r[2] - r[0], r[3] - r[1]) / 2 + 12, f = 1 / Math.tan(0.3), fit = R / Math.sin(0.3) / Math.min(1, w / h * 0.95) * 1.02 / cam.zoom;
    const ct = Math.cos(cam.turn), st = Math.sin(cam.turn), ce = Math.cos(cam.tilt), se = Math.sin(cam.tilt), sx = [ct, -st, 0], up = [st * se, ct * se, ce], out = [-st * ce, -ct * ce, se], c = [cx, cy, -J.thickness / 2], dot = a => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    const near = Math.max(1, fit - R * 3), far = fit + R * 4, A = f * h / w, C = (far + near) / (near - far), D = 2 * far * near / (near - far), tz = -dot(out) + 0;
    const m = []; for (let i = 0; i < 3; i++) m.push(A * sx[i], f * up[i], C * out[i], -out[i]); m.push(-A * dot(sx), -f * dot(up), C * (tz - fit) + D, -(tz - fit)); for (let i = 0; i < 4; i++) m[4 * i + 1] += 0.06 * m[4 * i + 3]; return new Float32Array(m); // a little above centre, clear of the controls
  }
  const draw = () => { if (!waiting) waiting = requestAnimationFrame(() => { waiting = 0; paint(); }); };
  function paint() {
    if (!run || !stock || cv.hidden || !start()) return;
    const d = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (!w || !h) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const m = camera(), info = materialInfo(); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const solid = (v, from, to, pos, alpha = 1) => { gl.useProgram(P.solid.p); gl.uniformMatrix4fv(P.solid.m, false, m); gl.uniform3f(P.solid.at, ...pos); gl.uniform1f(P.solid.alpha, alpha); gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, from, to - from); };
    solid(boxes, 0, boxCount[0], [0, 0, 0]);
    if (mode === 'material') {
      solid(boxes, boxCount[0], boxCount[1], [0, 0, 0]); heights(); const b = P.block, r = stock.rect;
      gl.useProgram(b.p); gl.bindVertexArray(null); gl.uniformMatrix4fv(b.m, false, m); gl.uniform1i(b.h, 0); gl.uniform2i(b.n, stock.nx, stock.ny); gl.uniform4f(b.r, r[0], r[1], r[0] + (stock.nx - 1) * stock.cell, r[1] + (stock.ny - 1) * stock.cell); gl.uniform1f(b.t, J.thickness); gl.uniform1f(b.grain, info.grain || 0); gl.uniform1f(b.metal, info.metal || 0); gl.uniform3f(b.top, ...rgb(info.tint[0])); gl.uniform3f(b.deep, ...rgb(info.tint[1]));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * stock.nx, stock.ny - 1);
    }
    solid(boxes, boxCount[1], boxCount[2], [0, 0, 0]);
    if (mode === 'path') { gl.useProgram(P.line.p); gl.uniformMatrix4fv(P.line.m, false, m); gl.uniform1f(P.line.done, at.move); gl.bindVertexArray(lines.a); gl.drawArrays(gl.LINES, 0, lineCount); }
    if (at.tool) {
      if (toolFor !== at.tool) { const c = toolFor = at.tool, q = mesh(), r = c.dia / 2, steel = [0.62, 0.68, 0.76], tip = c.type === 'vbit' ? Math.max(0.01, (c.tipD || 0) / 2) : r, top = c.type === 'vbit' ? (r - tip) / Math.tan(c.angle * Math.PI / 360) : 0, l = Math.max(c.len, top), s = Math.max(r, 3); if (top) q.ring(tip, 0, r, top, steel); else q.ring(0.001, 0, r, 0.001, steel); q.ring(r, top, r, l, steel); q.ring(r, l, s, l + 1.5, [1, 0.69, 0.125]); q.ring(s, l + 1.5, s, l + 6, [1, 0.69, 0.125]); q.ring(s, l + 6, s, l + 30, [0.78, 0.82, 0.88]); q.ring(s, l + 30, 0.01, l + 30.01, [0.78, 0.82, 0.88]); tool = buffer(tool, new Float32Array(q.out), [3, 3, 3], 9); toolCount = q.out.length / 9; }
      solid(tool, 0, toolCount, [at.x, at.y, at.z]);
    }
    gl.bindVertexArray(null);
  }
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY, e.button || e.shiftKey]; }; cv.onpointerup = () => { drag = null; }; cv.oncontextmenu = e => e.preventDefault();
  cv.onpointermove = e => {
    if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag[0] = e.clientX; drag[1] = e.clientY;
    if (drag[2]) { const r = layout().rect, s = Math.hypot(r[2] - r[0], r[3] - r[1]) / cv.clientHeight / cam.zoom * 1.1, c = Math.cos(cam.turn), n = Math.sin(cam.turn); cam.x += (dx * c - dy * n) * s; cam.y += (-dx * n - dy * c) * s; }
    else { cam.turn -= dx * 0.008; cam.tilt = Math.max(0.08, Math.min(1.5707, cam.tilt + dy * 0.007)); } draw();
  };
  cv.addEventListener('wheel', e => { e.preventDefault(); cam.zoom = Math.max(0.4, Math.min(14, cam.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)))); draw(); }, { passive: false });
  return { start, load, draw, paint, move(p) { at = p; draw(); }, get mode() { return mode; }, set mode(v) { mode = v; draw(); }, view(v) { Object.assign(cam, { zoom: 1, x: 0, y: 0 }, v === 'above' ? { turn: 0, tilt: 1.5707 } : { turn: -0.6, tilt: 0.9 }); draw(); } };
})();
