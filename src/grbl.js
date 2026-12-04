/* CoreCAM - GRBL machine control: protocol, transports, simulator, G-code parsing, height map. No dependencies. */
const GRBL = (() => {
  'use strict';
  const RX_BUFFER = 127; // GRBL 1.1 serial RX buffer is 128 bytes; keep one spare
  const RT = { reset: 0x18, status: 0x3f, hold: 0x21, resume: 0x7e, door: 0x84, jogCancel: 0x85,
    feed100: 0x90, feedP10: 0x91, feedM10: 0x92, feedP1: 0x93, feedM1: 0x94,
    rapid100: 0x95, rapid50: 0x96, rapid25: 0x97, spin100: 0x99, spinP10: 0x9a, spinM10: 0x9b, spinP1: 0x9c, spinM1: 0x9d, spinStop: 0x9e };

  const ERRORS = {
    1: 'G-code words consist of a letter and a value. Letter was not found.', 2: 'Numeric value format is not valid or missing an expected value.',
    3: "Grbl '$' system command was not recognized or supported.", 4: 'Negative value received for an expected positive value.',
    5: 'Homing cycle is not enabled via settings.', 6: 'Minimum step pulse time must be greater than 3 µs.', 7: 'EEPROM read failed. Reset and restored to default values.',
    8: "Grbl '$' command cannot be used unless Grbl is IDLE.", 9: 'G-code locked out during alarm or jog state.', 10: 'Soft limits cannot be enabled without homing also enabled.',
    11: 'Max characters per line exceeded. Line was not processed and executed.', 12: 'Grbl setting value exceeds the maximum step rate supported.',
    13: 'Safety door detected as opened and door state initiated.', 14: 'Build info or startup line exceeded EEPROM line length limit.', 15: 'Jog target exceeds machine travel.',
    16: 'Jog command with no "=" or contains prohibited G-code.', 17: 'Laser mode requires PWM output.', 20: 'Unsupported or invalid G-code command found in block.',
    21: 'More than one G-code command from same modal group found in block.', 22: 'Feed rate has not yet been set or is undefined.', 23: 'G-code command in block requires an integer value.',
    24: 'Two G-code commands that both require the use of the XYZ axis words were detected in the block.', 25: 'A G-code word was repeated in the block.',
    26: 'A G-code command implicitly or explicitly requires XYZ axis words in the block, but none were detected.', 27: 'N line number value is not within the valid range.',
    28: 'A G-code command was sent, but is missing some required P or L value words in the line.', 29: 'Grbl supports six work coordinate systems G54-G59.',
    30: 'The G53 G-code command requires either a G0 seek or G1 feed motion mode to be active.', 31: 'There are unused axis words in the block and G80 motion mode cancel is active.',
    32: 'A G2 or G3 arc was commanded but there are no XYZ axis words in the selected plane to trace the arc.', 33: 'The motion command has an invalid target.',
    34: 'A G2 or G3 arc, traced with the radius definition, had a mathematical error.', 35: 'A G2 or G3 arc, traced with the offset definition, is missing the IJK offset word.',
    36: 'There are unused, leftover G-code words that aren\'t used by any command in the block.', 37: 'The G43.1 dynamic tool length offset command cannot apply an offset to an axis other than its configured axis.',
    38: 'Tool number greater than max supported value.'
  };
  const ALARMS = {
    1: 'Hard limit triggered. Machine position is likely lost due to sudden and immediate halt. Re-homing is highly recommended.',
    2: 'G-code motion target exceeds machine travel. Machine position safely retained. Alarm may be unlocked.',
    3: 'Reset while in motion. Grbl cannot guarantee position. Lost steps are likely. Re-homing is highly recommended.',
    4: 'Probe fail. The probe is not in the expected initial state before starting probe cycle.',
    5: 'Probe fail. Probe did not contact the workpiece within the programmed travel.',
    6: 'Homing fail. Reset during active homing cycle.', 7: 'Homing fail. Safety door was opened during active homing cycle.',
    8: 'Homing fail. Cycle failed to clear limit switch when pulling off.', 9: 'Homing fail. Could not find limit switch within search distance.',
    10: 'Homing fail. On dual axis machines, could not find the second limit switch for self-squaring.'
  };
  const SETTINGS = {
    0: ['Step pulse time', 'µs'], 1: ['Step idle delay', 'ms'], 2: ['Step pulse invert', 'mask'], 3: ['Step direction invert', 'mask'], 4: ['Invert step enable pin', 'bool'],
    5: ['Invert limit pins', 'bool'], 6: ['Invert probe pin', 'bool'], 10: ['Status report options', 'mask'], 11: ['Junction deviation', 'mm'], 12: ['Arc tolerance', 'mm'],
    13: ['Report in inches', 'bool'], 20: ['Soft limits enable', 'bool'], 21: ['Hard limits enable', 'bool'], 22: ['Homing cycle enable', 'bool'], 23: ['Homing direction invert', 'mask'],
    24: ['Homing locate feed rate', 'mm/min'], 25: ['Homing search seek rate', 'mm/min'], 26: ['Homing switch debounce delay', 'ms'], 27: ['Homing switch pull-off distance', 'mm'],
    30: ['Maximum spindle speed', 'rpm'], 31: ['Minimum spindle speed', 'rpm'], 32: ['Laser-mode enable', 'bool'],
    100: ['X-axis travel resolution', 'step/mm'], 101: ['Y-axis travel resolution', 'step/mm'], 102: ['Z-axis travel resolution', 'step/mm'],
    110: ['X-axis maximum rate', 'mm/min'], 111: ['Y-axis maximum rate', 'mm/min'], 112: ['Z-axis maximum rate', 'mm/min'],
    120: ['X-axis acceleration', 'mm/s²'], 121: ['Y-axis acceleration', 'mm/s²'], 122: ['Z-axis acceleration', 'mm/s²'],
    130: ['X-axis maximum travel', 'mm'], 131: ['Y-axis maximum travel', 'mm'], 132: ['Z-axis maximum travel', 'mm']
  };

  /* ---------------- G-code cleaning and parsing ---------------- */
  function cleanLine(raw) {
    let s = String(raw).replace(/\(.*?\)/g, '').replace(/;.*$/, '').trim();
    if (!s || s === '%') return '';
    return s.toUpperCase().replace(/\s+/g, ' ');
  }
  // returns { lines: [{text, src}], moves: [{x,y,z,rapid,feed,line}], bounds, warnings }
  function parseProgram(text) {
    const raw = String(text).split(/\r\n|\r|\n/);
    const lines = [], moves = [], warnings = [];
    let x = 0, y = 0, z = 0, abs = true, mm = 1, motion = 0, feed = 0, plane = 17, arcAbs = false;
    let b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const grow = (px, py, pz) => { if (px < b[0]) b[0] = px; if (py < b[1]) b[1] = py; if (pz < b[2]) b[2] = pz; if (px > b[3]) b[3] = px; if (py > b[4]) b[4] = py; if (pz > b[5]) b[5] = pz; };
    raw.forEach((r, src) => {
      const s = cleanLine(r);
      if (!s) return;
      if (s.length > 79) warnings.push(`Line ${src + 1} is longer than GRBL's 80-character limit.`);
      const li = lines.length;
      lines.push({ text: s, src: src + 1 });
      if (s[0] === '$') return;
      const words = s.replace(/ /g, '').match(/[A-Z][-+]?[0-9]*\.?[0-9]*/g) || [];
      let gx, gy, gz, gi, gj, gr, g53 = false, nonModal = false, moved = false;
      for (const w of words) {
        const L = w[0], v = parseFloat(w.slice(1));
        if (L === 'G') {
          if (v === 0 || v === 1 || v === 2 || v === 3) motion = v;
          else if (v === 90) abs = true; else if (v === 91) abs = false;
          else if (v === 20) mm = 25.4; else if (v === 21) mm = 1;
          else if (v === 53) g53 = true; else if (v === 17 || v === 18 || v === 19) plane = v;
          else if (v === 90.1) arcAbs = true; else if (v === 91.1) arcAbs = false;
          else if (v === 10 || v === 28 || v === 30 || v === 92 || v === 4 || Math.floor(v) === 38) nonModal = true;
          else if (v === 80) motion = -1;
        } else if (L === 'X') gx = v * mm; else if (L === 'Y') gy = v * mm; else if (L === 'Z') gz = v * mm;
        else if (L === 'I') gi = v * mm; else if (L === 'J') gj = v * mm; else if (L === 'R') gr = v * mm;
        else if (L === 'F') feed = v * mm;
      }
      if (nonModal || g53 || motion < 0) return;
      if (gx === undefined && gy === undefined && gz === undefined) return;
      const nx = gx === undefined ? x : abs ? gx : x + gx, ny = gy === undefined ? y : abs ? gy : y + gy, nz = gz === undefined ? z : abs ? gz : z + gz;
      if (motion === 2 || motion === 3) {
        if (plane !== 17) warnings.push(`Line ${src + 1}: arcs outside the XY plane are shown as straight lines.`);
        let cx, cy;
        if (gr !== undefined) {
          const dx = nx - x, dy = ny - y, d = Math.hypot(dx, dy), h = Math.sqrt(Math.max(0, gr * gr - d * d / 4)) * ((motion === 2) === (gr > 0) ? -1 : 1);
          cx = x + dx / 2 - h * dy / d; cy = y + dy / 2 + h * dx / d;
        } else { cx = arcAbs ? (gi || 0) : x + (gi || 0); cy = arcAbs ? (gj || 0) : y + (gj || 0); }
        const r = Math.hypot(x - cx, y - cy);
        let a0 = Math.atan2(y - cy, x - cx), a1 = Math.atan2(ny - cy, nx - cx);
        let sw = a1 - a0;
        if (motion === 2) { if (sw >= -1e-9) sw -= Math.PI * 2; } else if (sw <= 1e-9) sw += Math.PI * 2;
        if (Math.hypot(nx - x, ny - y) < 1e-9) sw = motion === 2 ? -Math.PI * 2 : Math.PI * 2;
        const n = Math.max(4, Math.ceil(Math.abs(sw) * Math.max(r, 0.1) / 0.5));
        for (let k = 1; k <= n; k++) {
          const a = a0 + sw * k / n, px = k === n ? nx : cx + r * Math.cos(a), py = k === n ? ny : cy + r * Math.sin(a), pz = z + (nz - z) * k / n;
          moves.push({ x: px, y: py, z: pz, rapid: false, feed: feed || 100, line: li }); grow(px, py, pz);
        }
      } else { moves.push({ x: nx, y: ny, z: nz, rapid: motion === 0, feed: feed || 100, line: li }); grow(nx, ny, nz); }
      x = nx; y = ny; z = nz; moved = true;
    });
    if (!isFinite(b[0])) b = [0, 0, 0, 0, 0, 0];
    return { lines, moves, bounds: b, warnings: [...new Set(warnings)].slice(0, 5) };
  }

  /* ---------------- height map ---------------- */
  function hmInterp(hm, x, y) {
    const { x0, y0, x1, y1, nx, ny, z } = hm;
    const fx = nx > 1 ? Math.max(0, Math.min(nx - 1, (x - x0) / (x1 - x0) * (nx - 1))) : 0;
    const fy = ny > 1 ? Math.max(0, Math.min(ny - 1, (y - y0) / (y1 - y0) * (ny - 1))) : 0;
    const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy));
    if (nx < 2 || ny < 2) return z[0] || 0;
    const u = fx - i, v = fy - j, g = (a, b) => z[b * nx + a];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  }
  // Rewrites absolute-mm G0/G1 moves so that Z follows the surface; long moves are split into short segments
  function applyHeightMap(lines, hm, seg = 2) {
    const out = [];
    let x = 0, y = 0, z = 0, abs = true, motion = 0, mm = true;
    for (const L of lines) {
      const s = L.text;
      if (s[0] === '$' || /G(10|28|30|38|53|92)\b/.test(s) || /G0?[23]\b/.test(s)) { out.push(L); if (/G0?[23]\b/.test(s)) throw new Error('Height map compensation does not support arcs (G2/G3).'); continue; }
      if (/G91\b/.test(s)) abs = false; if (/G90\b/.test(s)) abs = true; if (/G20\b/.test(s)) mm = false; if (/G21\b/.test(s)) mm = true;
      const m = s.match(/G0?([01])(?!\d)/); if (m) motion = +m[1];
      const gx = s.match(/X(-?[\d.]+)/), gy = s.match(/Y(-?[\d.]+)/), gz = s.match(/Z(-?[\d.]+)/), gf = s.match(/F([\d.]+)/);
      if (!gx && !gy && !gz) { out.push(L); continue; }
      if (!abs || !mm) throw new Error('Height map compensation needs absolute millimetre G-code (G90 G21).');
      const nx = gx ? +gx[1] : x, ny = gy ? +gy[1] : y, nz = gz ? +gz[1] : z;
      const d = Math.hypot(nx - x, ny - y), n = Math.max(1, motion === 1 ? Math.ceil(d / seg) : 1);
      for (let k = 1; k <= n; k++) {
        const px = x + (nx - x) * k / n, py = y + (ny - y) * k / n, pz = z + (nz - z) * k / n;
        const zz = pz + hmInterp(hm, px, py);
        out.push({ text: `G${motion} X${px.toFixed(3)} Y${py.toFixed(3)} Z${zz.toFixed(3)}${k === 1 && gf ? ' F' + gf[1] : ''}`, src: L.src });
      }
      x = nx; y = ny; z = nz;
    }
    return out;
  }

  /* ---------------- controller ---------------- */
  class Controller {
    constructor() {
      this.t = null; this.buf = ''; this.listeners = {}; this.reset();
      this.status = { state: 'Disconnected', mpos: [0, 0, 0], wpos: [0, 0, 0], wco: [0, 0, 0], fs: [0, 0], ov: [100, 100, 100], pn: '', bf: null, a: '' };
    }
    reset() { this.inflight = []; this.pending = []; this.job = null; this.waiters = []; this.collect = null; }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, ...a) { for (const f of this.listeners[ev] || []) try { f(...a); } catch (e) { console.error(e); } }
    get connected() { return !!this.t; }
    async connect(transport) {
      if (this.t) await this.disconnect();
      this.t = transport; this.buf = ''; this.reset(); this.version = '';
      transport.ondata = s => this.data(s);
      transport.onclose = reason => this.closed(reason);
      await transport.open();
      this.status.state = 'Connecting';
      this.emit('status', this.status);
      // ask for a status report 10 times a second while moving, 4 times a second when still
      const tick = () => { if (!this.t) return; this.rt(RT.status); this.poll = setTimeout(tick, /^(Idle|Alarm|Connecting|Sleep|Door)/.test(this.status.state) ? 250 : 100); };
      tick();
      // Many boards reset when the port opens and print a welcome line; nudge the ones that don't
      this.wakeTimer = setTimeout(() => { if (this.t && !this.version) this.write('\r\n\r\n'); }, 2500);
    }
    async disconnect() {
      const t = this.t; this.t = null;
      clearTimeout(this.poll); clearTimeout(this.wakeTimer);
      if (t) { try { await t.close(); } catch (e) {} }
      this.closed('user');
    }
    closed(reason) {
      if (this.t) { this.t = null; clearTimeout(this.poll); }
      const wasRunning = this.job && this.job.state === 'running';
      for (const w of this.inflight) if (w.item.reject) w.item.reject(new Error('Disconnected'));
      for (const w of this.pending) if (w.reject) w.reject(new Error('Disconnected'));
      this.reset();
      this.status.state = 'Disconnected';
      this.emit('status', this.status);
      this.emit('disconnect', { reason, wasRunning });
    }
    write(str) { if (this.t) this.t.write(str); }
    rt(byte) { if (this.t) this.t.write(String.fromCharCode(byte)); }
    // queue a command; resolves with the response lines when GRBL answers ok
    cmd(line, opts = {}) {
      return new Promise((resolve, reject) => {
        const s = cleanLine(line);
        if (!s) { resolve([]); return; }
        if (!this.t) { reject(new Error('Not connected')); return; }
        this.pending.push({ line: s, resolve, reject, src: opts.src || 'user', echo: opts.echo !== false });
        this.pump();
      });
    }
    pump() {
      let used = this.inflight.reduce((a, w) => a + w.len, 0);
      while (this.t) {
        if (!this.pending.length) this.feedJob();
        if (!this.pending.length) break;
        const item = this.pending[0], len = item.line.length + 1;
        if (used + len > RX_BUFFER && this.inflight.length) break;
        this.pending.shift();
        this.inflight.push({ len, item, out: [] });
        used += len;
        this.write(item.line + '\n');
        if (item.echo) this.emit('sent', item.line, item.src);
      }
    }
    feedJob() {
      const j = this.job;
      if (!j || j.state !== 'running' || j.next >= j.lines.length) return;
      // keep a small look-ahead so user commands are never stuck behind a whole file
      const ahead = this.inflight.filter(w => w.item.src === 'job').length + this.pending.filter(p => p.src === 'job').length;
      for (let k = ahead; k < 24 && j.next < j.lines.length; k++) {
        const idx = j.next++;
        this.pending.push({ line: j.lines[idx].text, src: 'job', idx, echo: false });
      }
    }
    data(s) {
      this.buf += s;
      let i;
      while ((i = this.buf.search(/\r?\n/)) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(this.buf[i] === '\r' ? i + 2 : i + 1);
        if (line) this.line(line);
      }
      // status reports can arrive without a newline before the next data in some firmwares
      if (/^<[^>]*>$/.test(this.buf.trim())) { const l = this.buf.trim(); this.buf = ''; this.line(l); }
    }
    line(l) {
      if (l[0] === '<') { this.parseStatus(l); return; }
      if (l === 'ok' || l.startsWith('error:')) {
        const w = this.inflight.shift();
        const err = l.startsWith('error:') ? +l.slice(6) : 0;
        if (w) {
          const it = w.item;
          if (it.src === 'job') this.jobAck(it, err);
          else if (err) { this.emit('console', `${l}  ${ERRORS[err] || ''}`, 'error'); it.reject && it.reject(Object.assign(new Error(ERRORS[err] || l), { code: err, line: it.line })); }
          else it.resolve && it.resolve(w.out);
        } else if (err) this.emit('console', `${l}  ${ERRORS[err] || ''}`, 'error');
        this.pump();
        return;
      }
      if (this.inflight.length) this.inflight[0].out.push(l);
      if (/^Grbl \S+/.test(l)) {
        this.version = l;
        // a reset discards anything GRBL had buffered
        for (const w of this.inflight) if (w.item.reject) w.item.reject(new Error('Reset'));
        for (const p of this.pending) if (p.reject) p.reject(new Error('Reset'));
        this.inflight = []; this.pending = [];
        if (this.job && this.job.state === 'running') { this.job.state = 'stopped'; this.emit('job', this.job); }
        this.emit('console', l, 'info'); this.emit('welcome', l);
        return;
      }
      if (l.startsWith('ALARM:')) {
        const n = +l.slice(6);
        this.status.alarm = n;
        if (this.job && (this.job.state === 'running' || this.job.state === 'paused')) { this.job.state = 'stopped'; this.job.alarm = n; this.job.errorPause = false; this.emit('job', this.job); }
        else if (this.job && this.job.state === 'stopped' && !this.job.alarm && Date.now() - (this.job.stoppedAt || 0) < 3000) { this.job.alarm = n; this.emit('job', this.job); }
        this.emit('console', `${l}  ${ALARMS[n] || ''}`, 'error'); this.emit('alarm', n);
        return;
      }
      if (l.startsWith('[PRB:')) { const m = l.match(/\[PRB:([-\d.]+),([-\d.]+),([-\d.]+):(\d)\]/); if (m) this.emit('probe', { mpos: [+m[1], +m[2], +m[3]], ok: m[4] === '1' }); }
      const set = l.match(/^\$(\d+)=([-\d.]+)/);
      if (set) this.emit('setting', +set[1], +set[2]);
      this.emit('console', l, l.startsWith('[MSG') ? 'info' : 'rx');
    }
    parseStatus(l) {
      const parts = l.slice(1, -1).split('|'), st = this.status;
      const prev = st.state;
      st.state = parts[0];
      let w = null, m = null;
      for (const p of parts.slice(1)) {
        const [k, v] = p.split(':');
        const nums = v ? v.split(',').map(Number) : [];
        if (k === 'MPos') m = nums; else if (k === 'WPos') w = nums; else if (k === 'WCO') st.wco = nums;
        else if (k === 'FS') st.fs = nums; else if (k === 'F') st.fs = [nums[0], 0]; else if (k === 'Ov') st.ov = nums;
        else if (k === 'Bf') st.bf = nums; else if (k === 'Pn') st.pn = v; else if (k === 'A') st.a = v; else if (k === 'Ln') st.ln = nums[0];
      }
      if (!parts.some(p => p.startsWith('Pn:'))) st.pn = '';
      if (!parts.some(p => p.startsWith('A:'))) st.a = '';
      if (m) { st.mpos = m; st.wpos = m.map((v, i) => v - (st.wco[i] || 0)); }
      else if (w) { st.wpos = w; st.mpos = w.map((v, i) => v + (st.wco[i] || 0)); }
      if (!st.state.startsWith('Alarm')) st.alarm = 0;
      this.emit('status', st, prev);
      this.checkJobDone();
    }
    /* ---- job streaming ---- */
    startJob(lines, meta = {}) {
      if (!this.t) throw new Error('Not connected');
      if (this.job && (this.job.state === 'running' || this.job.state === 'paused')) throw new Error('A job is already running');
      this.job = Object.assign({ lines, next: 0, acked: 0, errors: [], state: 'running', started: Date.now(), pausedMs: 0 }, meta);
      this.emit('job', this.job);
      this.pump();
      return this.job;
    }
    jobAck(it, err) {
      const j = this.job;
      if (!j) return;
      j.acked++;
      j.lastAck = it.idx;
      if (err) {
        j.errors.push({ idx: it.idx, code: err, text: j.lines[it.idx].text, src: j.lines[it.idx].src });
        this.emit('console', `error:${err} on line ${j.lines[it.idx].src}: ${j.lines[it.idx].text}  ${ERRORS[err] || ''}`, 'error');
        // error:9 means GRBL is locked by an alarm: lines already sent are being refused. The job is over;
        // stop sending (the ALARM line itself may arrive just after) instead of asking about each refused line.
        if (err === 9 && !j.check) { if (j.state === 'running' || j.state === 'paused') { j.state = 'stopped'; j.alarm = j.alarm || this.status.alarm || 0; j.errorPause = false; this.emit('job', j); } }
        else if (!j.check && j.state === 'running') { j.errorPause = true; this.pause(); }
      }
      this.emit('progress', j);
      this.checkJobDone();
    }
    checkJobDone() {
      const j = this.job;
      if (!j || j.state !== 'running') return;
      if (j.acked >= j.lines.length && !this.inflight.some(w => w.item.src === 'job') && (j.check || this.status.state === 'Idle' || this.status.state === 'Check')) {
        j.state = 'done'; j.ended = Date.now(); this.emit('job', j);
      }
    }
    pause() { if (this.job && this.job.state === 'running') { this.rt(RT.hold); this.job.state = 'paused'; this.job.pauseAt = Date.now(); this.emit('job', this.job); } else this.rt(RT.hold); }
    resume() { if (this.job && this.job.state === 'paused') { this.job.pausedMs += Date.now() - (this.job.pauseAt || Date.now()); this.job.state = 'running'; this.job.errorPause = false; this.rt(RT.resume); this.emit('job', this.job); this.pump(); } else this.rt(RT.resume); }
    // Stop: feed hold first so the machine decelerates, then reset to flush GRBL's buffer without losing position
    async stop() {
      if (!this.t) return;
      const moving = /^(Run|Jog|Home)/.test(this.status.state);
      this.rt(RT.hold);
      if (this.job) { this.job.state = 'stopped'; this.emit('job', this.job); }
      for (const p of this.pending) if (p.reject) p.reject(new Error('Stopped'));
      this.pending = [];
      await new Promise(r => setTimeout(r, moving ? 600 : 50));
      this.rt(RT.reset);
    }
    softReset() { this.rt(RT.reset); }
    jogCancel() { this.rt(RT.jogCancel); }
  }

  /* ---------------- transports ---------------- */
  const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff; return a; };
  class WebSerialTransport {
    constructor(port, baud = 115200) { this.port = port; this.baud = baud; this.name = 'USB serial'; }
    async open() {
      await this.port.open({ baudRate: this.baud });
      this.writer = this.port.writable.getWriter();
      this.reading = true;
      (async () => {
        const dec = new TextDecoder();
        while (this.reading && this.port.readable) {
          this.reader = this.port.readable.getReader();
          try { for (;;) { const { value, done } = await this.reader.read(); if (done) break; if (value) this.ondata && this.ondata(dec.decode(value, { stream: true })); } }
          catch (e) { break; }
          finally { try { this.reader.releaseLock(); } catch (e) {} }
        }
        if (this.reading) { this.reading = false; this.onclose && this.onclose('lost'); }
      })();
    }
    write(s) { this.writer && this.writer.write(enc(s)).catch(() => {}); }
    async close() { this.reading = false; try { await this.reader?.cancel(); } catch (e) {} try { this.writer?.releaseLock(); } catch (e) {} try { await this.port.close(); } catch (e) {} }
  }
  class NativeTransport {
    constructor(call, path, baud = 115200) { this.call = call; this.path = path; this.baud = baud; this.name = path.replace('/dev/', ''); }
    async open() {
      window.__rrSerial = { onData: s => this.ondata && this.ondata(s), onClose: r => this.onclose && this.onclose(r || 'lost') };
      await this.call({ action: 'serialOpen', path: this.path, baud: this.baud });
    }
    write(s) { this.call({ action: 'serialWrite', bytes: Array.from(enc(s)) }).catch(() => {}); }
    async close() { try { await this.call({ action: 'serialClose' }); } catch (e) {} }
  }

  /* ---------------- simulated GRBL 1.1 machine ---------------- */
  class SimMachine {
    constructor(opts = {}) {
      this.name = 'Simulator';
      this.speed = opts.speed || 1;
      this.settings = Object.assign({ 0: 10, 1: 25, 2: 0, 3: 4, 4: 0, 5: 1, 6: 1, 10: 1, 11: 0.01, 12: 0.002, 13: 0, 20: 0, 21: 1, 22: 1, 23: 3, 24: 100, 25: 1000, 26: 250, 27: 1,
        30: 24000, 31: 0, 32: 0, 100: 800, 101: 800, 102: 800, 110: 2000, 111: 2000, 112: 2000, 120: 20, 121: 20, 122: 20, 130: 400, 131: 400, 132: 78 }, opts.settings || {});
      this.surface = opts.surface || ((x, y) => -30 + 0.15 * Math.sin(x / 40) + 0.1 * Math.cos(y / 30));
      this.plate = opts.plate || (() => 0); // thickness of the touch plate the user puts on the material: the probe touches its top
      this.stats = { maxRx: 0, overflow: 0, lines: 0 };
    }
    async open() { this.boot(true); this.timer = setInterval(() => this.tick(), 20); }
    async close() { clearInterval(this.timer); clearTimeout(this.bootT); }
    say(s) { setTimeout(() => this.ondata && this.ondata(s + '\r\n'), 0); }
    boot(first) {
      this.mpos = this.mpos || [-200, -150, -10];
      this.wco = this.wco || [0, 0, 0];
      this.q = []; this.cur = null; this.rx = ''; this.rxCount = 0; this.waiting = []; this.state = first && this.settings[22] ? 'Alarm' : (this.state === 'Alarm' ? 'Alarm' : 'Idle');
      this.hold = false; this.abs = true; this.mm = 1; this.motion = 0; this.feed = 0; this.ov = [100, 100, 100]; this.spindle = 0; this.check = false;
      this.bootT = setTimeout(() => { this.say("Grbl 1.1h ['$' for help]"); if (this.state === 'Alarm') this.say("[MSG:'$H'|'$X' to unlock]"); }, first ? 300 : 50);
    }
    write(s) {
      for (const ch of s) {
        const c = ch.charCodeAt(0);
        if (c === 0x3f) { this.report(); continue; }
        if (c === 0x18) { if (this.cur && !this.hold && this.state !== 'Idle') { this.state = 'Alarm'; this.lostPos = true; } const alarm = this.lostPos; this.lostPos = false; this.boot(false); if (alarm) { this.state = 'Alarm'; setTimeout(() => this.say('ALARM:3'), 60); } continue; }
        if (c === 0x21) { if (this.cur || this.q.length) { this.hold = true; this.state = this.v > 0 ? 'Hold:1' : 'Hold:0'; } continue; }
        if (c === 0x7e) { if (this.hold) { this.hold = false; this.state = 'Run'; } continue; }
        if (c === 0x85) { if (this.state === 'Jog') { this.q = this.q.filter(b => !b.jog); if (this.cur && this.cur.jog) this.cur = null; this.v = 0; this.state = 'Idle'; } continue; }
        if (c >= 0x90 && c <= 0x9d) { this.override(c); continue; }
        if (c > 0x7f) continue;
        if (ch === '\n') { const line = this.rx.trim(); this.rx = ''; this.lineIn(line); continue; }
        if (ch === '\r') continue;
        this.rx += ch; this.rxCount++;
        this.stats.maxRx = Math.max(this.stats.maxRx, this.rxCount);
        if (this.rxCount > 128) this.stats.overflow++;
      }
    }
    override(c) {
      const o = this.ov, cl = (v, a, b) => Math.max(a, Math.min(b, v));
      if (c === 0x90) o[0] = 100; if (c === 0x91) o[0] = cl(o[0] + 10, 10, 200); if (c === 0x92) o[0] = cl(o[0] - 10, 10, 200); if (c === 0x93) o[0] = cl(o[0] + 1, 10, 200); if (c === 0x94) o[0] = cl(o[0] - 1, 10, 200);
      if (c === 0x95) o[1] = 100; if (c === 0x96) o[1] = 50; if (c === 0x97) o[1] = 25;
      if (c === 0x99) o[2] = 100; if (c === 0x9a) o[2] = cl(o[2] + 10, 10, 200); if (c === 0x9b) o[2] = cl(o[2] - 10, 10, 200); if (c === 0x9c) o[2] = cl(o[2] + 1, 10, 200); if (c === 0x9d) o[2] = cl(o[2] - 1, 10, 200);
    }
    // lines wait in the RX buffer while the planner is full, exactly like GRBL
    lineIn(line) { this.waiting = this.waiting || []; this.waiting.push(line); this.lastRx = typeof performance !== 'undefined' ? performance.now() : Date.now(); this.drain(); }
    drain() {
      while (this.waiting && this.waiting.length && this.q.length < 14) {
        const line = this.waiting.shift();
        this.rxCount -= line.length + 1;
        this.stats.lines++;
        const r = this.exec(line.toUpperCase());
        if (r !== null) this.say(r);
      }
    }
    exec(s) {
      if (!s) return 'ok';
      if (s[0] === '$') return this.sys(s);
      if (this.state === 'Alarm') return 'error:9';
      const words = (s.replace(/\(.*?\)|;.*$/g, '').replace(/\s/g, '').match(/[A-Z][-+]?[\d.]*/g)) || [];
      let tg = {}, g53 = false, g10 = false, l = null, probe = false, dwell = null, nm = false;
      for (const w of words) {
        const L = w[0], v = parseFloat(w.slice(1));
        if (isNaN(v)) return 'error:2';
        if (L === 'G') {
          if ([0, 1, 2, 3].includes(v)) this.motion = v; else if (v === 90) this.abs = true; else if (v === 91) this.abs = false;
          else if (v === 20) this.mm = 25.4; else if (v === 21) this.mm = 1; else if (v === 53) g53 = true; else if (v === 10) g10 = true;
          else if (v === 38.2 || v === 38.3) probe = true; else if (v === 4) { nm = true; dwell = 0; }
          else if ([17, 18, 19, 54, 94, 40, 49, 80, 90.1, 91.1, 61, 64, 92, 28, 30].includes(v)) {} else return 'error:20';
        } else if ('XYZ'.includes(L)) tg[L] = v * this.mm;
        else if (L === 'F') this.feed = v * this.mm; else if (L === 'S') this.sval = v;
        else if (L === 'M') { if (v === 3 || v === 4) this.spindle = this.sval || 0; else if (v === 5) this.spindle = 0; else if (v === 2 || v === 30) {} else if (v === 8 || v === 9) {} else return 'error:20'; }
        else if (L === 'L') l = v; else if (L === 'P') { if (dwell !== null) dwell = v; } else if ('IJKRN'.includes(L)) {} else if (L === 'T') {} else return 'error:20';
      }
      if (g10) { if (l === 20) { const e = this.planEnd(); for (const [k, v] of Object.entries(tg)) { const i = 'XYZ'.indexOf(k); this.wco[i] = e[i] - v; } return 'ok'; } if (l === 2) { for (const [k, v] of Object.entries(tg)) this.wco['XYZ'.indexOf(k)] = v; return 'ok'; } return 'error:28'; }
      if (dwell !== null) { if (!this.check) this.push({ dwell: dwell * 1000 }); return 'ok'; }
      if (!Object.keys(tg).length) return 'ok';
      const end = this.planEnd();
      const target = [0, 1, 2].map(i => { const k = 'XYZ'[i]; if (!(k in tg)) return end[i]; if (g53) return tg[k]; return this.abs ? tg[k] + this.wco[i] : end[i] + tg[k]; });
      if (this.check) return 'ok';
      if (this.motion !== 0 && !this.feed && !probe) return 'error:22';
      if (probe) {
        if (!this.feed) return 'error:22';
        const end2 = this.planEnd();
        if (end2[2] <= this.surface(end2[0] - this.wco[0], end2[1] - this.wco[1]) + this.plate() + 1e-6) { this.state = 'Alarm'; setTimeout(() => this.say('ALARM:4'), 0); return 'ok'; }
        this.push({ to: target, f: this.feed, probe: true }); this.state = 'Run'; return null; /* answered when the probe finishes */
      }
      this.push({ to: target, f: this.motion === 0 ? Infinity : this.feed, rapid: this.motion === 0 });
      if (this.state === 'Idle') this.state = 'Run';
      return 'ok';
    }
    planEnd() { const b = this.q.length ? this.q[this.q.length - 1] : this.cur; return b && b.to ? b.to.slice() : this.mpos.slice(); }
    sys(s) {
      if (s === '$$') { for (const [k, v] of Object.entries(this.settings)) this.say(`$${k}=${v}`); return 'ok'; }
      if (s === '$#') { this.say(`[G54:${this.wco.map(v => v.toFixed(3)).join(',')}]`); this.say('[G28:0.000,0.000,0.000]'); this.say('[TLO:0.000]'); this.say('[PRB:0.000,0.000,0.000:0]'); return 'ok'; }
      if (s === '$G') { this.say(`[GC:G${this.motion} G54 G17 G${this.mm === 1 ? 21 : 20} G${this.abs ? 90 : 91} G94 M${this.spindle ? 3 : 5} M9 T0 F${this.feed} S${this.sval || 0}]`); return 'ok'; }
      if (s === '$I') { this.say('[VER:1.1h.20190830:CoreCAM simulator]'); this.say('[OPT:V,15,128]'); return 'ok'; }
      if (s === '$X') { if (this.state === 'Alarm') { this.state = 'Idle'; this.say('[MSG:Caution: Unlocked]'); } return 'ok'; }
      if (s === '$H') { this.q = []; this.cur = null; this.v = 0; this.push({ to: [0, 0, 0], f: 1500, home: true }); this.state = 'Home'; return null; }
      if (s === '$C') { this.check = !this.check; this.state = this.check ? 'Check' : 'Idle'; this.say(this.check ? '[MSG:Enabled]' : '[MSG:Disabled]'); if (!this.check) { setTimeout(() => this.boot(false), 20); } return 'ok'; }
      const set = s.match(/^\$(\d+)=([-\d.]+)$/);
      if (set) { if (this.state !== 'Idle' && this.state !== 'Alarm') return 'error:8'; this.settings[set[1]] = +set[2]; return 'ok'; }
      const jog = s.match(/^\$J=(.*)$/);
      if (jog) {
        if (this.state !== 'Idle' && this.state !== 'Jog') return 'error:8';
        const w = jog[1].match(/[A-Z][-+]?[\d.]*/g) || [];
        let rel = false, mc = false, tg = {}, f = 0, mm = 1;
        for (const x of w) { const L = x[0], v = +x.slice(1); if (L === 'G') { if (v === 91) rel = true; else if (v === 90) rel = false; else if (v === 53) mc = true; else if (v === 20) mm = 25.4; } else if ('XYZ'.includes(L)) tg[L] = v * mm; else if (L === 'F') f = v * mm; }
        if (!f) return 'error:16';
        const end = this.planEnd();
        const to = [0, 1, 2].map(i => { const k = 'XYZ'[i]; if (!(k in tg)) return end[i]; return mc ? tg[k] : rel ? end[i] + tg[k] : tg[k] + this.wco[i]; });
        if (this.settings[20] && this.outside(to)) return 'error:15';
        this.push({ to, f, jog: true }); this.state = 'Jog';
        return 'ok';
      }
      if (/^\$(N|RST|SLP|E)/.test(s)) return 'ok';
      return 'error:3';
    }
    // ---- motion, modelled on GRBL 1.1's planner ----
    // Each block gets a nominal speed and acceleration limited per axis ($110-$112, $120-$122), a maximum
    // junction speed from the junction deviation ($11), and is planned with look-ahead over the 15-block buffer.
    axisLim(base, u) { let v = Infinity; for (let i = 0; i < 3; i++) if (Math.abs(u[i]) > 1e-9) v = Math.min(v, this.settings[base + i] / Math.abs(u[i])); return v; }
    push(b) {
      if (b.to) {
        const from = this.planEnd(), d = [0, 1, 2].map(i => b.to[i] - from[i]), L = Math.hypot(...d);
        b.L = L; b.left = L; b.u = L > 0 ? d.map(v => v / L) : [0, 0, 0];
        b.nom = Math.min(b.f, L > 0 ? this.axisLim(110, b.u) : this.settings[110]) / 60; // mm/s
        b.acc = L > 0 ? this.axisLim(120, b.u) : this.settings[120];
        const prev = this.q.length ? this.q[this.q.length - 1] : this.cur;
        b.vj = 0;
        if (prev && prev.to && prev.L > 0 && L > 0 && !prev.probe && !b.probe && !prev.home && !b.home) {
          const cos = -(prev.u[0] * b.u[0] + prev.u[1] * b.u[1] + prev.u[2] * b.u[2]);
          if (cos < -0.999999) b.vj = Infinity;
          else if (cos <= 0.999999) {
            const ju = b.u.map((v, i) => v - prev.u[i]), jl = Math.hypot(...ju);
            const ja = jl > 0 ? this.axisLim(120, ju.map(v => v / jl)) : b.acc, sh = Math.sqrt(0.5 * (1 - cos));
            b.vj = Math.sqrt(ja * this.settings[11] * sh / (1 - sh));
          }
        }
        if (L <= 0 && !b.home) return; // GRBL drops zero-length moves
      }
      this.q.push(b);
    }
    nomOf(b) { return b.jog || b.home || b.probe ? b.nom : b.nom * (b.rapid ? this.ov[1] : this.ov[0]) / 100; }
    exitSpeed() { // highest speed the current block may leave with, so every later block can still stop in time
      const B = [this.cur, ...this.q];
      let v = 0;
      for (let k = B.length - 1; k >= 1; k--) {
        const b = B[k], p = B[k - 1];
        if (!b.to || !p.to) { v = 0; continue; }
        v = Math.min(b.vj, this.nomOf(b), this.nomOf(p), Math.sqrt(v * v + 2 * b.acc * b.L));
      }
      return v;
    }
    tick() {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // a stalled page (busy drawing, or in a background tab) slows the simulation down rather than letting it
      // jump ahead of the stream and run the planner dry
      const real = Math.min(0.1, Math.max(0, (now - (this.lastT || now)) / 1000)); this.lastT = now;
      const dt = real * this.speed;
      this.clock = (this.clock || 0) + dt;
      this.v = this.v || 0;
      let budget = dt;
      const t0 = budget;
      const H = 0.002;
      while (budget > 1e-9) {
        // At high simulation speeds one tick covers more motion than the sender can refill in that time.
        // A real machine never gets ahead of a steady stream, so wait for the next tick rather than
        // run the planner dry (which would make the simulation slower and jerkier than the machine).
        if (this.q.length < 4 && !(this.waiting && this.waiting.length) && now - (this.lastRx || 0) < 60 && this.cur && !this.cur.home) break;
        if (!this.cur) {
          if (this.hold) break;
          this.cur = this.q.shift() || null;
          this.drain();
          if (!this.cur) { this.v = 0; if (/^(Run|Jog|Home)/.test(this.state)) this.state = 'Idle'; break; }
        }
        const b = this.cur;
        if (b.dwell !== undefined) { if (this.hold) break; const u = Math.min(budget, b.dwell / 1000); b.dwell -= u * 1000; budget -= u; if (b.dwell <= 1e-6) this.cur = null; continue; }
        if (b.left <= 1e-9) { // nothing left to move (e.g. homing when already at home)
          this.mpos = b.to.slice(); this.cur = null;
          if (b.home) { this.v = 0; this.homed = true; this.state = 'Idle'; this.say('ok'); }
          continue;
        }
        const h = Math.min(H, budget), vExit = this.hold ? 0 : this.exitSpeed(), a = b.acc;
        const target = this.hold ? 0 : Math.min(this.nomOf(b), Math.sqrt(vExit * vExit + 2 * a * b.left));
        this.v = this.v > target ? Math.max(target, this.v - a * h) : Math.min(target, this.v + a * h);
        if (this.hold && this.v <= 0) { this.v = 0; this.state = 'Hold:0'; break; }
        let step = this.v * h;
        if (step <= 0 && b.left > 1e-9) { budget -= h; continue; }
        if (b.probe && !b.started) { // the plate is already touching: GRBL refuses to probe
          b.started = true;
          if (this.mpos[2] < this.surface(this.mpos[0] - this.wco[0], this.mpos[1] - this.wco[1]) + this.plate() - 0.01) { this.cur = null; this.q = []; this.v = 0; this.state = 'Alarm'; this.say('ALARM:4'); this.say('ok'); break; }
        }
        if (b.probe) {
          const sfc = this.surface(this.mpos[0] - this.wco[0], this.mpos[1] - this.wco[1]) + this.plate();
          const nz = this.mpos[2] + b.u[2] * Math.min(step, b.left);
          if (nz <= sfc && this.mpos[2] >= sfc) {
            this.mpos[2] = sfc; this.cur = null; this.q = []; this.v = 0;
            this.say(`[PRB:${this.mpos.map(v => v.toFixed(3)).join(',')}:1]`); this.say('ok'); this.state = 'Idle'; budget = 0; continue;
          }
        }
        if (step >= b.left) {
          const used = this.v > 0 ? b.left / this.v : h;
          this.mpos = b.to.slice(); budget -= Math.min(h, used); this.cur = null; this.v = Math.min(this.v, vExit);
          if (b.home) { this.v = 0; this.homed = true; this.state = 'Idle'; this.say('ok'); }
          if (b.probe) { this.q = []; this.v = 0; this.state = 'Alarm'; this.say('ALARM:5'); this.say('ok'); }
        } else { for (let i = 0; i < 3; i++) this.mpos[i] += b.u[i] * step; b.left -= step; budget -= h; }
        // hard limit switches ($21): running past the end of an axis stops everything with ALARM:1
        if (this.settings[21] && !b.home && this.outside(this.mpos)) {
          this.mpos = this.mpos.map((v, i) => Math.min(0, Math.max(-this.settings[130 + i], v)));
          this.cur = null; this.q = []; this.v = 0; this.state = 'Alarm'; this.say('ALARM:1'); break;
        }
      }
      if (this.cur || this.q.length || this.v > 0) this.busy = (this.busy || 0) + (t0 - Math.max(0, budget));
    }
    get moving() { return /^(Run|Jog|Home|Hold:1)/.test(this.state); }
    outside(p) { return p.some((v, i) => v > 0.001 || v < -this.settings[130 + i] - 0.001); }
    setSpeed(x) { this.speed = Math.max(0.1, +x || 1); }
    report() {
      const st = this.state, f = Math.round((this.v || 0) * 60);
      const r = `<${st}|MPos:${this.mpos.map(v => v.toFixed(3)).join(',')}|Bf:${15 - this.q.length},${128 - this.rxCount}|FS:${f},${this.spindle}|WCO:${this.wco.map(v => v.toFixed(3)).join(',')}|Ov:${this.ov.join(',')}>`;
      this.say(r);
    }
  }

  return { Controller, SimMachine, WebSerialTransport, NativeTransport, parseProgram, applyHeightMap, hmInterp, cleanLine, RT, ERRORS, ALARMS, SETTINGS };
})();
if (typeof module !== 'undefined') module.exports = GRBL;
