/* ================= MACHINE CONTROL ================= */
const MC = {
  ctl: new GRBL.Controller(), tab: 'program', queue: [], qi: -1, prog: null, progName: '', progText: '', logs: [], showStatus: false,
  hist: [], histI: -1, hm: null, hmUse: false, simSpeed: 1, port: 'sim', ports: [], step: 1, kbd: false, toolChange: null, editing: false,
  settingsRead: {}, show: 'paths', open: { move: true, zero: true }, cam: { yaw: -0.55, el: 0.85, k: 2, px: 0, py: 0 }
};
Object.assign(DEFAULT_SETTINGS, { plateT: 12.15, probeFeed: 100, probeTravel: 30, jogXY: 1000, jogZ: 400, hmNx: 4, hmNy: 3, hmClear: 3, hmDepth: 5, hmFeed: 100,
  userCmds: [['Raise Z 10', 'G91 G0 Z10\nG90'], ['Go to X0 Y0', 'G90 G0 Z5\nG0 X0 Y0'], ['Parser state', '$G'], ['Build info', '$I']] });
if (settings.plateT === 20) settings.plateT = 12.15; // earlier default
for (const k of ['plateT', 'probeFeed', 'probeTravel', 'jogXY', 'jogZ', 'hmNx', 'hmNy', 'hmClear', 'hmDepth', 'hmFeed', 'userCmds']) if (settings[k] === undefined) settings[k] = JSON.parse(JSON.stringify(DEFAULT_SETTINGS[k]));
const ctl = MC.ctl;
const mst = () => ctl.status.state || 'Disconnected';
const isIdle = () => /^(Idle)/.test(mst());
const running = () => ctl.job && (ctl.job.state === 'running' || ctl.job.state === 'paused');
const canMove = () => ctl.connected && (isIdle() || mst() === 'Jog') && !running() && !MC.busy;
// zeroing, probing and G-code need the machine standing still (GRBL rejects them while jogging)
const canAct = () => ctl.connected && isIdle() && !running() && !MC.busy;
const notStill = () => { if (canAct()) return false; toast(mst() === 'Jog' ? 'Wait until the machine has stopped moving.' : 'The machine is busy.'); return true; };
const STCOL = { Idle: '#17914a', Run: '#1240e0', Jog: '#7c3aed', Home: '#7c3aed', Hold: '#d98a00', Door: '#d98a00', Alarm: '#d42020', Check: '#0f9d8a', Sleep: '#596173', Connecting: '#596173', Disconnected: '#596173' };
const stColor = s => STCOL[(s || '').split(':')[0]] || '#596173';
function mlog(text, kind = 'rx') { MC.logs.push({ text, kind, t: Date.now() }); if (MC.logs.length > 600) MC.logs.splice(0, MC.logs.length - 600); if (MC.tab === 'console') paintConsole(); }

/* ---------- events from the controller ---------- */
ctl.on('console', (l, k) => mlog(l, k));
ctl.on('sent', (l, src) => mlog('> ' + l, 'tx'));
ctl.on('status', (st, prev) => {
  statusSample(); paintStatus(); if (prev !== st.state) mrender();
  if (/^Home/.test(prev || '') && st.state === 'Idle') toast('Homed. The machine always homes to its home corner (Z fully up). Press Go to X0 Y0 to move over your job\'s origin.');
});
ctl.on('welcome', () => mrender());
ctl.on('alarm', n => { if ((n === 1 || n === 3) && MC.flags) MC.flags.homed = false; mrender(); });
ctl.on('progress', () => { paintProgress(); kickM(); });
ctl.on('disconnect', ({ reason, wasRunning }) => { MC.busy = false; mrender(); if (reason !== 'user') toast(wasRunning ? 'Connection lost during a job. Check the machine before doing anything else.' : 'Machine disconnected.'); });
ctl.on('job', j => {
  if (j.state === 'done') {
    const took = jobMinutes(j), est = (MC.progMeta && MC.progMeta.minutes) || 0;
    mlog(`Job finished: ${j.name} in ${clock(took)}${est && !j.check ? ` (estimated ${clock(est)})` : ''}${simOn() ? ' of simulated machine time' : ''}`, 'info');
    j.took = took;
    if (j.check) { toast(j.errors.length ? `Check found ${j.errors.length} error${j.errors.length > 1 ? 's' : ''}. See the console.` : 'Check passed: no G-code errors.'); ctl.cmd('$C').catch(() => {}); }
    else if (MC.qi >= 0 && MC.qi < MC.queue.length - 1) { MC.toolChange = { next: MC.qi + 1, steps: {} }; MC.tab = 'program'; toast('File finished. Change the tool for the next file.'); }
    else toast(`Job finished in ${clock(took)}${est ? ` (estimated ${clock(est)})` : ''}.`);
  }
  if (j.state === 'stopped' && !j.check) { if (!j.stoppedAt) j.stoppedAt = Date.now(); if (j.alarm && !j.alarmShown && !j.userStop) { j.alarmShown = true; alarmDialog(j.alarm); } }
  if (j.state === 'paused' && j.errorPause) errorDialog(j);
  mrender();
});
// a job stopped by an alarm: say what happened and what to do, in plain words
function alarmDialog(n) {
  const b = MC.prog && MC.prog.bounds, size = b ? `${fmt(b[3] - b[0], 0)} × ${fmt(b[4] - b[1], 0)} mm` : '';
  const T = {
    1: ['The machine hit a limit switch', 'The job tried to move past the end of the machine\'s travel, so the machine stopped at once. This usually means X/Y zero was set too close to the edge of the machine (for example right after homing, at the home corner), or Z zero was set too high.',
      ['Press <b>Home</b>. The machine needs homing again after hitting a limit.', `Jog the bit over your material${size ? ` (the cuts cover ${size} around zero)` : ''}.`, 'Set X and Y zero, and Z zero, again.', 'Press <b>Start</b>. CoreCAM checks the job fits before it runs.']],
    2: ['The job would go past the end of travel', 'GRBL refused a move that would have gone past the end of the machine\'s travel. Nothing moved there, and the position is kept.',
      ['Press <b>Unlock</b>.', 'Move your material or set zero further in from the edges, then set zero again.', 'Press <b>Start</b> again.']],
    3: ['The machine was reset while moving', 'Its position may have been lost.', ['Press <b>Home</b>.', 'Check X, Y and Z zero before starting again.']]
  }[n] || ['The machine stopped with an alarm', esc(GRBL.ALARMS[n] || `Alarm ${n}.`), ['Press <b>Home</b> (or <b>Unlock</b> if you know where the bit is).', 'Check the set-up and zero before starting again.']];
  modal(`Job stopped: ${T[0].toLowerCase()}`, `<p>${T[1]}</p><p><b>What to do</b></p><ol class="mlist">${T[2].map(x => `<li>${x}</li>`).join('')}</ol><p class="hint">Alarm ${n}. Any lines GRBL refused after the alarm were not run.</p>`, [['OK', 'primary']]);
}

/* ---------- connection ---------- */
async function listPorts() {
  const ports = [{ id: 'sim', label: 'Simulator (practice machine)' }];
  if (nativeBridge()) { try { const list = await nativeCall({ action: 'serialList' }); for (const p of (list || []).filter(p => !/Bluetooth|debug-console/.test(p))) ports.push({ id: 'native:' + p, label: p.replace('/dev/', '') + (/usbserial|wchusb|usbmodem|SLAB/.test(p) ? ' (USB)' : '') }); } catch (e) {} }
  else if ('serial' in navigator) ports.push({ id: 'web', label: 'USB serial device…' });
  MC.ports = ports;
  if (!MC.portChosen || !ports.some(p => p.id === MC.port)) MC.port = (ports.find(p => /\(USB\)/.test(p.label)) || ports.find(p => p.id === 'web') && { id: MC.port } || { id: 'sim' }).id;
  mrender();
}
async function connect() {
  try {
    let t;
    if (MC.port === 'sim') t = new GRBL.SimMachine({ speed: MC.simSpeed, plate: () => MC.hmProbe && MC.busy ? 0 : Math.max(0, +settings.plateT || 0) }); // height maps probe the material itself
    else if (MC.port === 'web') { const p = await navigator.serial.requestPort(); t = new GRBL.WebSerialTransport(p, 115200); }
    else t = new GRBL.NativeTransport(nativeCall, MC.port.slice(7), 115200);
    MC.transport = t; MC.simAuto = MC.port === 'sim';
    if (MC.simAuto) simAutoZero();
    mlog(`Connecting to ${t.name}…`, 'info');
    await ctl.connect(t);
    mrender();
  } catch (e) { toast('Could not connect: ' + (e.message || e)); mlog('Connect failed: ' + (e.message || e), 'error'); mrender(); }
}
async function disconnect() { if (running() && !(await modal('Disconnect while running?', '<p>A job is running. Disconnecting does not stop the machine; it will finish the moves it already has.</p>', [['Cancel'], ['Disconnect', 'danger']])) !== 1) return; await ctl.disconnect(); mrender(); }

/* ---------- commands ---------- */
const send = (line, quiet) => ctl.cmd(line).catch(e => { if (!quiet) toast(e.message); throw e; });
async function sendBlock(text) { for (const l of String(text).split(/\n/)) { const s = l.trim(); if (s) await send(s); } }
const zero = axes => send(`G10 L20 P1 ${axes.map(a => a + '0').join(' ')}`).then(() => toast(`Zero set: ${axes.join('')}`)).catch(() => {});
// Jog by a relative amount. Once the machine is homed its travel is known, so the move is shortened to stop
// at the end of an axis instead of driving into the end stop (a hard-limit alarm, or a crash without switches).
function jog(dx, dy, dz, hold) {
  if (!canMove()) return;
  let d = [dx, dy, dz];
  if (MC.flags && MC.flags.homed) {
    const base = mst() === 'Jog' && MC.jogEnd ? MC.jogEnd : ctl.status.mpos;
    const max = [0, 1, 2].map(i => +MC.settingsRead[130 + i] || [settings.bedX, settings.bedY, settings.bedZ][i]);
    let clipped = false;
    d = d.map((v, i) => { if (!v) return 0; const want = base[i] + v, t = Math.min(0, Math.max(-max[i], want)); if (Math.abs(t - want) > 1e-6) clipped = true; return t - base[i]; });
    if (d.every(v => Math.abs(v) < 0.005)) { if (clipped) toast(dz > 0 && !dx && !dy ? 'Z is already at the top of its travel: homing raises it fully. Your material is below the bit, so jog down (Z−) to reach it.' : 'Already at the end of travel in that direction.'); return; }
    if (clipped && !hold) toast('Shortened to stop at the end of travel.');
    MC.jogEnd = base.map((v, i) => v + d[i]);
  }
  const f = d[2] && !d[0] && !d[1] ? settings.jogZ : settings.jogXY;
  const words = d.map((v, i) => Math.abs(v) >= 0.0005 ? 'XYZ'[i] + +v.toFixed(3) : '').filter(Boolean).join(' ');
  ctl.cmd(`$J=G91 G21 ${words} F${f}`).catch(e => toast(e.message));
}
function jogStart(dir) {
  const big = MC.step === 'cont' ? 1000 : MC.step;
  jog(dir[0] * big, dir[1] * big, dir[2] * big);
}
async function probeZ() {
  if (notStill()) return;
  const ok = await modal('Probe Z', `<p>Place the touch plate (${fmt(settings.plateT, 2)} mm thick) on top of the stock, under the bit, and attach the clip to the bit.</p><p>The bit will move down up to ${settings.probeTravel} mm at ${settings.probeFeed} mm/min until it touches the plate.</p>`, [['Cancel'], ['Probe now', 'primary']]);
  if (ok !== 1) return;
  MC.busy = true; mrender();
  let hit = null; const off = h => hit = h; ctl.on('probe', off);
  try {
    await send(`G91 G38.2 Z-${settings.probeTravel} F${settings.probeFeed}`);
    await send('G90');
    if (!hit || !hit.ok) throw new Error('No contact');
    await send(`G10 L20 P1 Z${settings.plateT}`);
    await send('G91 G0 Z5'); await send('G90');
    toast('Z zero set from the touch plate. Remove the plate and clip.');
  } catch (e) { toast('Probe failed: ' + e.message); try { await send('G90', true); } catch (x) {} }
  ctl.listeners.probe = (ctl.listeners.probe || []).filter(f => f !== off);
  MC.busy = false; mrender();
}

/* ---------- programs ---------- */
function loadProgram(text, name, meta = {}) {
  const p = GRBL.parseProgram(text);
  let est = meta.minutes, cum = null;
  try { const e = CNC.estimateTime(p.moves, [0, 0, 5], { rapid: settings.rapid, accel: settings.accel, jd: settings.jd }); cum = { t: e.cum, total: e.total }; if (est === undefined) est = e.total; } catch (e) { if (est === undefined) est = 0; }
  p.cum = cum;
  MC.prog = p; MC.progName = name; MC.progText = text; MC.progMeta = Object.assign({ minutes: est }, meta); MC.editing = false;
  simAutoZero();
  MC.view = null; fitM();
  mrender();
}
const loadQ = q => loadProgram(q.text, q.name, { tool: q.tool, rpm: q.rpm, minutes: q.minutes, origin: q.origin, stock: q.stock, toolObj: q.toolObj });
function queueFromJob() {
  if (!S.results.length) return false;
  const stock = { rect: stockRect(), T: S.thickness, through: settings.through, clamps: clampBoxes(), material: S.material };
  MC.queue = S.results.map((r, i) => ({ name: fileName(r, i), text: r.out.gcode, tool: tLabel(r.tool) + ' ' + toolDesc(r.tool), rpm: r.job.rpm, minutes: r.out.minutes, origin: originPlain(), stock, toolObj: JSON.parse(JSON.stringify(r.tool)) }));
  MC.qi = 0; MC.toolChange = null;
  liveReset();
  loadQ(MC.queue[0]);
  return true;
}
function progLines() {
  let lines = MC.prog.lines;
  if (MC.hm && MC.hmUse) lines = GRBL.applyHeightMap(lines, MC.hm);
  return lines;
}
// Would the program run past the end of an axis from the current zero? Only known once homed.
const homingOff = () => MC.settingsRead && MC.settingsRead[22] !== undefined && +MC.settingsRead[22] === 0; // machine without homing switches
// Would the program run past the end of an axis from the current zero? Only known once homed.
// Machine coordinates run from 0 (the end each axis homes to) to minus its travel.
function travelProblems() {
  if (!MC.flags || !MC.flags.homed || !MC.prog) return [];
  const st = ctl.status, wco = st.mpos.map((v, i) => v - st.wpos[i]), b = MC.prog.bounds, out = [];
  const max = [0, 1, 2].map(i => +MC.settingsRead[130 + i] || [settings.bedX, settings.bedY, settings.bedZ][i]);
  for (let i = 0; i < 2; i++) {
    const ax = 'XY'[i], need = b[i + 3], needFar = -b[i], fromHome = -wco[i], fromFar = max[i] + wco[i];
    if (need + needFar > max[i]) out.push(`The job is ${fmt(need + needFar, 0)} mm long in ${ax}: more than the machine's ${fmt(max[i], 0)} mm of ${ax} travel.`);
    else if (need - fromHome > 0.5) out.push(`<b>${ax} zero is ${fmt(fromHome, 0)} mm</b> from the end of ${ax} travel where the machine homes. This job needs it at least <b>${fmt(need, 0)} mm</b> in from that end.`);
    else if (needFar - fromFar > 0.5) out.push(`<b>${ax} zero is ${fmt(fromFar, 0)} mm</b> from the far end of ${ax} travel (away from home). This job needs it at least <b>${fmt(needFar, 0)} mm</b> in from that end.`);
  }
  const zhi = b[5] + wco[2], zlo = b[2] + wco[2];
  if (wco[2] > -0.5) out.push('<b>Z zero has not been set</b>: it is still at the top of Z travel. Set Z zero on the top of the material (probe it) first.');
  else if (zhi > 0.5) out.push(`Z zero is too high: the moves between cuts would go ${fmt(zhi, 1)} mm above the top of Z travel. Lower the bit and set Z zero on the material.`);
  if (zlo < -max[2] - 0.5) out.push(`Z would go ${fmt(-max[2] - zlo, 1)} mm below the bottom of its travel. Raise the material or use a shorter cut depth.`);
  return out;
}
// The simulator's practice material: the size the job needs, centred on the bed, its top on the simulated surface.
// Returned in machine coordinates, plus where the job's origin falls on it.
function simBlock() { return simOn() && ctl.connected ? simGeom() : null; }
function simGeom() {
  const st = MC.progMeta && MC.progMeta.stock, b = MC.prog && MC.prog.bounds;
  const r = st ? st.rect : b ? [b[0] - 10, b[1] - 10, b[3] + 10, b[4] + 10] : [-60, -40, 60, 40];
  const T = st ? st.T : 6, max = [0, 1].map(i => +MC.settingsRead[130 + i] || [settings.bedX, settings.bedY][i]);
  const cx = -max[0] / 2, cy = -max[1] / 2, w = r[2] - r[0], h = r[3] - r[1];
  const top = MC.transport && MC.transport.surface ? MC.transport.surface(0, 0) : -30;
  const x0 = cx - w / 2, y0 = cy - h / 2;
  return { x0, y0, x1: x0 + w, y1: y0 + h, top, T, ox: x0 - r[0], oy: y0 - r[1] }; // ox, oy: machine position of the job's X0 Y0
}
// The simulator starts with its work zero (G54) already on the practice material, as if the last user left it
// there, so a job lines up straight away. It follows the loaded job until the user sets zero themselves.
function simAutoZero() {
  if (!simOn() || !MC.simAuto || running() || !MC.transport) return;
  const k = simGeom(); MC.transport.wco = [k.ox, k.oy, k.top]; MV.wk = null; kickM();
}
ctl.on('sent', l => { if (/^G10\s*L2/i.test(l)) MC.simAuto = false; }); // any zero set by the user (L2 or L20) takes over
// simulator only: bring the bit just above the job's origin on the practice material, ready to zero
async function simGoToMaterial() {
  const k = simBlock(); if (!k) return;
  try {
    await send('G90'); await send('G53 G0 Z0'); await send(`G53 G0 X${k.ox.toFixed(3)} Y${k.oy.toFixed(3)}`); const zz = k.top + Math.max(0, +settings.plateT || 0) + 5; // room to slide the touch plate underneath
    await send(`G53 G0 Z${zz.toFixed(3)}`);
    for (let t = 0; t < 300 && !(ctl.status.state === 'Idle' && Math.abs(ctl.status.mpos[2] - zz) < 0.01); t++) await new Promise(r => setTimeout(r, 100));
    toast('The bit is over the practice material at the job\'s origin, with room for the touch plate. Now press Zero X and Y here, then Probe Z.');
  } catch (e) { toast('Could not move the simulator: ' + e.message); }
}
// simulator only: put zero where the job sits in the middle of the bed and Z zero on the simulated material
async function simPlaceJob() {
  const k = simBlock(), x = k.ox, y = k.oy, top = k.top;
  try {
    await send('G90'); await send('G53 G0 Z0'); await send(`G53 G0 X${x.toFixed(3)} Y${y.toFixed(3)}`); await send('G10 L20 P1 X0 Y0');
    await send(`G53 G0 Z${(top + 5).toFixed(3)}`); await send('G10 L20 P1 Z5');
    if (MC.flags) { MC.flags.zeroXY = true; MC.flags.probed = true; }
    for (let t = 0; t < 150 && !(ctl.status.state === 'Idle' && Math.abs(ctl.status.wpos[0]) < 0.01 && Math.abs(ctl.status.wpos[2] - 5) < 0.01); t++) await new Promise(r => setTimeout(r, 100));
    toast('Zero set in the middle of the simulator bed, on top of its material.');
  } catch (e) { toast('Could not move the simulator: ' + e.message); }
}
async function startProgram(check) {
  if (!MC.prog || !ctl.connected) return;
  if (!check) {
    const m = MC.progMeta || {}, tp = travelProblems();
    const unhomed = !tp.length && MC.flags && !MC.flags.homed && !homingOff();
    const sim = simOn() && tp.length;
    const ok = await modal(tp.length ? 'This job does not fit from here' : 'Start job?', `${unhomed ? `<div class="note warn">${ICON.warn || ''}<div><b>The machine has not been homed</b> since it was connected (it was unlocked instead), so CoreCAM cannot check that the job fits inside the machine's travel. If you are not sure, cancel and press <b>Home</b>, then set zero again.</div></div>` : ''}${tp.length ? `<div class="note error">${ICON.error}<div><b>From where zero is set now, the job would run into the end stops.</b><ul class="mlist" style="margin:6px 0">${tp.map(x => `<li>${x}</li>`).join('')}</ul>Jog the bit over ${m.origin ? `the ${esc(m.origin)}` : 'the origin'} on your material, set zero there, then press Start again.${sim ? ' On the simulator, CoreCAM can place the job on the bed for you.' : ''}</div></div>` : ''}<p><b>${esc(MC.progName)}</b> · ${MC.prog.lines.length} lines · about ${fmtT(m.minutes || 0)}</p><ul class="mlist">
      ${m.tool ? `<li>Tool fitted: <b>${esc(m.tool)}</b></li>` : '<li>The right tool is fitted and tight</li>'}
      <li>X/Y zero at the ${m.origin ? esc(m.origin) : 'origin of the drawing'}, Z zero on the top surface</li>
      ${settings.spindleControl ? '' : `<li>Router switched on${m.rpm ? ` at ${rpmTxt(m.rpm)}` : ''}</li>`}
      <li>Clamps clear of the toolpath, extraction on, guard closed</li>${MC.hm && MC.hmUse ? '<li>Height map compensation is <b>on</b></li>' : ''}</ul><p class="hint">Your hand should be near the emergency stop for the first moves.</p>`, tp.length ? (sim ? [['Cancel'], ['Start anyway', 'danger'], ['Place it on the bed for me', 'primary']] : [['Cancel', 'primary'], ['Start anyway', 'danger']]) : [['Cancel'], ['Start', 'primary']]);
    if (ok === 2 && sim) { await simPlaceJob(); return startProgram(false); }
    if (ok !== 1) return;
  }
  try {
    const lines = progLines();
    if (check) { await send('$C'); }
    ctl.startJob(lines, { name: MC.progName, check: !!check, total: lines.length });
    LV.ci = 0;
    if (ctl.job) { ctl.job.busy0 = simOn() ? MC.transport.busy || 0 : null; ctl.job.mapped = lines.length === MC.prog.lines.length; }
    mlog(`${check ? 'Checking' : 'Running'} ${MC.progName} (${lines.length} lines)`, 'info');
  } catch (e) { toast(e.message); }
  mrender();
}
async function stopProgram() {
  if (ctl.job) ctl.job.userStop = true;
  await ctl.stop();
  mlog('Stopped by user (feed hold, then reset).', 'info');
  setTimeout(mrender, 700);
}
async function errorDialog(j) {
  const e = j.errors[j.errors.length - 1];
  const ok = await modal('G-code error', `<p>Line ${e.src}: <code>${esc(e.text)}</code></p><p>error:${e.code} – ${esc(GRBL.ERRORS[e.code] || 'Unknown error')}</p><p>The machine is paused. GRBL skipped this line.</p>`, [['Stop job', 'danger'], ['Skip line and continue', 'primary']]);
  if (ok === 1) ctl.resume(); else stopProgram();
}

/* ---------- height map ---------- */
function hmArea() {
  const b = MC.prog ? MC.prog.bounds : [0, 0, 0, 100, 100, 0];
  return { x0: +(settings.hmX0 ?? b[0]).toFixed(2), y0: +(settings.hmY0 ?? b[1]).toFixed(2), x1: +(settings.hmX1 ?? b[3]).toFixed(2), y1: +(settings.hmY1 ?? b[4]).toFixed(2) };
}
async function probeHeightMap() {
  if (!canMove()) return;
  const a = MC.hmArea || hmArea(), nx = Math.max(2, Math.round(settings.hmNx)), ny = Math.max(2, Math.round(settings.hmNy));
  const ok = await modal('Probe height map', `<p>The bit will probe <b>${nx} × ${ny}</b> points over X${fmt(a.x0)}–${fmt(a.x1)}, Y${fmt(a.y0)}–${fmt(a.y1)} mm.</p><ul class="mlist"><li>Z zero is set on the surface at the first point (X${fmt(a.x0)} Y${fmt(a.y0)})</li><li>The probe clip is attached to the bit and the surface is conductive (or use a foil sheet)</li><li>Nothing is in the way at ${settings.hmClear} mm above the surface</li></ul>`, [['Cancel'], ['Start probing', 'primary']]);
  if (ok !== 1) return;
  MC.busy = true; MC.hm = null; MC.hmProbe = { a, nx, ny, z: new Array(nx * ny).fill(null), i: 0 }; mrender();
  let last = null; const off = h => last = h; ctl.on('probe', off);
  try {
    await send('G90 G21'); await send(`G0 Z${settings.hmClear}`);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      const i = j % 2 ? nx - 1 - k : k, x = a.x0 + (a.x1 - a.x0) * i / (nx - 1), y = a.y0 + (a.y1 - a.y0) * j / (ny - 1);
      if (!MC.busy) throw new Error('Cancelled');
      await send(`G0 X${x.toFixed(3)} Y${y.toFixed(3)}`);
      last = null;
      await send(`G38.2 Z-${settings.hmDepth} F${settings.hmFeed}`);
      if (!last || !last.ok) throw new Error('No contact at X' + x.toFixed(1) + ' Y' + y.toFixed(1));
      MC.hmProbe.z[j * nx + i] = last.mpos[2] - (ctl.status.wco[2] || 0);
      MC.hmProbe.i++;
      await send(`G0 Z${settings.hmClear}`);
      paintHM(); drawM();
    }
    await send(`G0 X${a.x0} Y${a.y0}`);
    const ref = MC.hmProbe.z[0];
    MC.hm = { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1, nx, ny, z: MC.hmProbe.z.map(v => v - ref) };
    MC.hmUse = true;
    toast('Height map ready and switched on for this program.');
  } catch (e) { toast('Height map stopped: ' + e.message); }
  ctl.listeners.probe = (ctl.listeners.probe || []).filter(f => f !== off);
  MC.busy = false; mrender();
}

/* ---------- GRBL settings ---------- */
ctl.on('setting', (n, v) => { MC.settingsRead[n] = v; if (MC.tab === 'more') clearTimeout(MC.setT), MC.setT = setTimeout(mrender, 120); });
async function readGrblSettings() { MC.settingsRead = {}; try { await send('$$'); } catch (e) {} mrender(); }
function useGrblForEstimates() {
  const r = MC.settingsRead, upd = [];
  if (r[110] && r[111]) { settings.rapid = Math.min(r[110], r[111]); upd.push('rapid ' + settings.rapid); }
  if (r[120] && r[121]) { settings.accel = Math.min(r[120], r[121]); upd.push('acceleration ' + settings.accel); }
  if (r[11]) { settings.jd = r[11]; upd.push('junction deviation ' + settings.jd); }
  if (r[130] && r[131]) { settings.bedX = r[130]; settings.bedY = r[131]; upd.push(`travel ${r[130]} × ${r[131]}`); }
  if (r[132]) settings.bedZ = r[132];
  if (r[30] && settings.spindleControl) settings.maxRpm = Math.min(settings.maxRpm, r[30]) || settings.maxRpm; // a hand-set router keeps its own dial
  saveSettings(); invalidate();
  toast(upd.length ? 'Updated ' + upd.join(', ') + '.' : 'Read the settings first.');
}

/* ---------- modal ---------- */
function modal(title, html, buttons) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'modal';
    d.innerHTML = `<div class="mbox" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><div class="mbody">${html}</div><div class="mbtns">${buttons.map(([l, k], i) => `<button type="button" class="btn ${k === 'primary' ? '' : k === 'danger' ? 'danger' : 'ghost'}" data-i="${i}">${esc(l)}</button>`).join('')}</div></div>`;
    document.body.appendChild(d);
    const done = v => { d.remove(); document.removeEventListener('keydown', key); res(v); };
    const key = e => { if (e.key === 'Escape') done(-1); };
    document.addEventListener('keydown', key);
    d.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) done(+b.dataset.i); else if (e.target === d) done(-1); });
    setTimeout(() => (d.querySelector('.btn:not(.ghost)') || d.querySelector('.btn')).focus(), 0);
  });
}

/* ---------- rendering ---------- */
const mfmt = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(3);
function mrender() {
  if (S.mode !== 'machine') { paintTopStatus(); return; }
  const st = mst(), conn = ctl.connected, run = running(), alarm = !!ctl.status.alarm || /^Alarm/.test(st);
  const L = $('#mleft'), R = $('#mright'), s = ctl.status;
  // top bar: state, connection, position
  $('#mbarL').innerHTML = `<span class="state big" id="mState" style="--c:${stColor(st)}">${esc(st)}</span>
    ${conn ? `<span class="mconn">${esc(MC.transport?.name || '')}${ctl.version ? ' · ' + esc(ctl.version.replace(/\s*\[.*$/, '')) : ''}</span><button type="button" class="link" id="mDisc">Disconnect</button>` : ''}
    ${conn && simOn() ? `<div class="simsp" role="group" aria-label="Simulator speed"><span>Speed</span>${[1, 2, 5, 10, 20].map(v => `<button type="button" class="${MC.simSpeed === v ? 'on' : ''}" data-simspeed="${v}" aria-pressed="${MC.simSpeed === v}" title="${v === 1 ? 'Real time' : v + ' times faster than the real machine'}">${v}×</button>`).join('')}</div>` : ''}
    <div class="mdro" aria-label="Position (work coordinates)">${['X', 'Y', 'Z'].map((a, i) => `<div class="dro"><span class="ax">${a}</span><span class="wv" id="mW${a}">${mfmt(s.wpos[i] || 0)}</span><span class="mv" id="mM${a}" title="Machine coordinate">${mfmt(s.mpos[i] || 0)}</span></div>`).join('')}</div>`;
  $('#mStop').disabled = !conn;
  const dis = canMove() ? '' : 'disabled', act = canAct() ? '' : 'disabled';
  const sec = (k, title, sub, body) => `<details class="msec" data-sec="${k}" ${(run && (k === 'move' || k === 'zero') ? false : (MC.open[k] ?? (k === 'ovr' && run))) ? 'open' : ''}><summary><b>${title}</b>${sub ? `<span class="sv">${sub}</span>` : ''}</summary><div class="msecb">${body}</div></details>`;
  let h = '';
  if (!conn) {
    h += `<div class="mcard mfirst"><div class="mhead"><b>Connect to the machine</b></div>
      <p class="hint" style="margin:0 0 10px">Plug in the USB cable and switch the machine on. Close Candle, UGS or gSender first.</p>
      <div class="mrow"><select class="sel" id="mPort" aria-label="Port">${MC.ports.map(p => `<option value="${esc(p.id)}" ${p.id === MC.port ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select><button type="button" class="btn ghost sm" id="mRefresh" aria-label="Refresh ports">↻</button></div>
      ${MC.port === 'sim' ? `<p class="hint" style="margin:0 0 10px">The simulator behaves like the real machine and runs in real time. You can speed it up once connected.</p>` : ''}
      <button type="button" class="btn" id="mConn" style="width:100%">Connect</button>
      ${!nativeBridge() && !('serial' in navigator) ? '<p class="hint" style="margin:8px 0 0">To control the real machine, use the Mac app, or open this page in Chrome or Edge. The simulator works everywhere.</p>' : ''}</div>`;
    L.innerHTML = h;
  } else {
    if (alarm) h += `<div class="note error malarm">${ICON.error}<div><b>Machine locked${ctl.status.alarm ? ' (alarm ' + ctl.status.alarm + ')' : ''}</b><br>${ctl.status.alarm ? esc(GRBL.ALARMS[ctl.status.alarm] || '') : 'Home the machine to start. Unlock only if you know where the bit is.'}<div class="mrow" style="margin:8px 0 0"><button type="button" class="btn sm" data-cmd="$H">Home</button><button type="button" class="btn ghost sm" data-cmd="$X">Unlock</button></div></div></div>`;
    const ov = s.ov || [100, 100, 100];
    const move = `<div class="jog"><div class="pad">${[[-1, 1], [0, 1], [1, 1], [-1, 0], null, [1, 0], [-1, -1], [0, -1], [1, -1]].map(d => d ? `<button type="button" data-jog="${d[0]},${d[1]},0" ${dis} aria-label="Jog ${d[0] ? (d[0] > 0 ? 'X+' : 'X−') : ''}${d[1] ? (d[1] > 0 ? 'Y+' : 'Y−') : ''}">${{ '-1,1': '↖', '0,1': 'Y+', '1,1': '↗', '-1,0': 'X−', '1,0': 'X+', '-1,-1': '↙', '0,-1': 'Y−', '1,-1': '↘' }[d.join(',')]}</button>` : `<button type="button" id="mJogStop" aria-label="Stop jog">■</button>`).join('')}</div>
        <div class="zcol"><button type="button" data-jog="0,0,1" ${dis}>Z+</button><button type="button" data-jog="0,0,-1" ${dis}>Z−</button></div></div>
      <div class="mlab">Step size (mm)</div><div class="pills seg">${[0.01, 0.1, 1, 10, 50, 'cont'].map(v => `<button type="button" class="pill ${MC.step === v ? 'on' : ''}" data-step="${v}" ${v === 'cont' ? 'title="Moves while the button is held down"' : ''}>${v === 'cont' ? 'Hold' : v}</button>`).join('')}</div>
      <div class="mgrid2"><button type="button" class="btn ghost sm" data-block="G90 G0 Z5&#10;G0 X0 Y0" ${act}>Go to X0 Y0</button><button type="button" class="btn ghost sm" data-block="G90 G0 Z5" ${act}>Raise to Z 5</button></div>
      <details class="mmore" data-sec="jogm" ${MC.open.jogm ? 'open' : ''}><summary>Jog speed and keyboard</summary><div class="mgrid2"><label class="mini">XY speed<div class="num"><input id="mJogXY" type="number" value="${settings.jogXY}"><span>mm/min</span></div></label><label class="mini">Z speed<div class="num"><input id="mJogZ" type="number" value="${settings.jogZ}"><span>mm/min</span></div></label></div>
      <label class="minichk" style="margin-top:8px"><input type="checkbox" id="mKbd" ${MC.kbd ? 'checked' : ''}> Jog with the keyboard (arrows, Page Up/Down)</label></details>`;
    const zeroB = `${simOn() && MC.prog ? `<button type="button" class="btn ghost" id="mSimMat" ${act} style="width:100%;margin-bottom:6px">Go to the practice material</button><p class="hint" style="margin:0 0 8px">Simulator: zero starts on the practice material, so the job lines up with it. To practise setting zero, press this, then Zero X and Y here and Probe Z.</p>` : ''}<button type="button" class="btn" data-zero="XY" ${act} style="width:100%">Zero X and Y here</button>
      <button type="button" class="btn ghost" id="mProbe" style="width:100%;margin-top:6px" ${act}>Probe Z with touch plate</button>
      <div class="mgrid3">${['X', 'Y', 'Z'].map(a => `<button type="button" class="btn ghost sm" data-zero="${a}" ${act}>Zero ${a}</button>`).join('')}</div>
      <details class="mmore" data-sec="zerom" ${MC.open.zerom ? 'open' : ''}><summary>Probe settings and zero all</summary><div class="mgrid2"><label class="mini">Plate thickness<div class="num"><input id="mPlate" type="number" step="0.01" value="${settings.plateT}"><span>mm</span></div></label><label class="mini">Probe speed<div class="num"><input id="mPFeed" type="number" value="${settings.probeFeed}"><span>mm/min</span></div></label></div>
      <button type="button" class="btn ghost sm" data-zero="XYZ" ${act} style="width:100%;margin-top:8px">Zero X, Y and Z here</button></details>`;
    const spin = settings.spindleControl ? `<div class="mrow"><div class="num" style="flex:1"><input id="mRpm" type="number" value="${MC.rpm || settings.maxRpm}"><span>rpm</span></div><button type="button" class="btn sm" id="mSpinOn" ${dis}>On</button><button type="button" class="btn ghost sm" data-cmd="M5">Off</button></div>` : `<p class="hint" style="margin:0 0 10px">The ${esc(settings.machine)} uses a trim router: switch it on and set its dial by hand.</p>`;
    const ovr = `${spin}<div class="ovr"><span>Feed</span><b id="mOvF">${ov[0]}%</b><div>${[['−10', 0x92], ['−1', 0x94], ['100', 0x90], ['+1', 0x93], ['+10', 0x91]].map(([l, c]) => `<button type="button" class="btn ghost xs" data-rt="${c}">${l}</button>`).join('')}</div></div>
      <div class="ovr"><span>Rapid</span><b id="mOvR">${ov[1]}%</b><div>${[['25', 0x97], ['50', 0x96], ['100', 0x95]].map(([l, c]) => `<button type="button" class="btn ghost xs" data-rt="${c}">${l}</button>`).join('')}</div></div>
      ${settings.spindleControl ? `<div class="ovr"><span>Spindle</span><b id="mOvS">${ov[2]}%</b><div>${[['−10', 0x9b], ['100', 0x99], ['+10', 0x9a]].map(([l, c]) => `<button type="button" class="btn ghost xs" data-rt="${c}">${l}</button>`).join('')}</div></div>` : ''}
      <div class="live" id="mLive">F ${s.fs[0] || 0} mm/min · S ${s.fs[1] || 0}${s.pn ? ' · Pins ' + esc(s.pn) : ''}</div>`;
    const user = `<div class="mgrid2">${settings.userCmds.map((u, i) => `<button type="button" class="btn ghost sm" data-user="${i}" ${act} title="${esc(u[1])}">${esc(u[0])}</button>`).join('')}</div><button type="button" class="link" id="mEditUser" style="min-height:0;padding:6px 0 0">Edit buttons</button>`;
    const ovSub = (ov[0] !== 100 || ov[1] !== 100 || ov[2] !== 100) ? `feed ${ov[0]}% · rapid ${ov[1]}%` : '';
    const parts = [sec('move', 'Move', run ? 'locked while running' : `step ${MC.step === 'cont' ? 'hold' : MC.step + ' mm'}`, move), sec('zero', 'Set zero', '', zeroB), sec('ovr', 'Router and speed', ovSub, ovr), sec('user', 'Quick commands', '', user)];
    if (run) parts.unshift(parts.splice(2, 1)[0]);
    h += parts.join('');
    h += `<div class="mfoot"><button type="button" class="btn ghost sm" data-cmd="$H" ${canMove() || alarm ? '' : 'disabled'}>Home</button><button type="button" class="btn ghost sm" data-cmd="$X">Unlock</button></div>`;
    L.innerHTML = h;
  }
  // right side
  const tabs = [['program', 'Job'], ['console', 'Console'], ['more', 'More']];
  let r = `<div class="mtabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="${MC.tab === k ? 'on' : ''}" data-tab="${k}" aria-selected="${MC.tab === k}">${l}</button>`).join('')}</div><div class="mtab">`;
  if (MC.tab === 'program') r += programTab();
  else if (MC.tab === 'console') r += `<div class="cons" id="mCons"></div><div class="mrow"><label class="minichk"><input type="checkbox" id="mShowSt" ${MC.showStatus ? 'checked' : ''}> Show status reports</label><button type="button" class="link" id="mClear" style="min-height:0;padding:0;margin-left:auto">Clear</button></div>
    <form class="mrow" id="mSend"><div class="num" style="flex:1"><input id="mCmd" type="text" placeholder="G-code or $ command" autocomplete="off" spellcheck="false" style="text-align:left;font-family:ui-monospace,Menlo,monospace" ${conn ? '' : 'disabled'}></div><button class="btn sm" type="submit" ${conn ? '' : 'disabled'}>Send</button></form>
    <div class="pills">${['$$', '$#', '$G', '$I', '$X', '$H', '$C'].map(c => `<button type="button" class="pill" data-cmd="${c}" ${conn ? '' : 'disabled'}>${c}</button>`).join('')}<button type="button" class="pill" id="mReset" ${conn ? '' : 'disabled'}>Reset (Ctrl-X)</button></div>`;
  else r += `<details class="msec" data-sec="hm" ${MC.open.hm ? 'open' : ''}><summary><b>Height map</b><span class="sv">${MC.hm ? (MC.hmUse ? 'on' : 'probed') : 'for uneven stock'}</span></summary><div class="msecb">${hmTab()}</div></details>
    <details class="msec" data-sec="gs" ${MC.open.gs ? 'open' : ''}><summary><b>GRBL settings</b><span class="sv">firmware $$</span></summary><div class="msecb">${settingsTab()}</div></details>`;
  R.innerHTML = r + '</div>';
  if (MC.tab === 'console') paintConsole();
  paintProgress(); paintTopStatus(); drawM();
  if (typeof guideRefresh === 'function') guideRefresh();
}
function programTab() {
  const j = ctl.job, run = running(), conn = ctl.connected;
  let h = '';
  if (MC.toolChange) {
    const n = MC.queue[MC.toolChange.next], st = MC.toolChange.steps;
    h += `<div class="mcard tc"><div class="mhead"><b>Tool change for file ${MC.toolChange.next + 1} of ${MC.queue.length}</b></div><ol class="tcl">
      <li><button type="button" class="btn ghost sm" data-block="G90 G0 Z30&#10;G0 X0 Y0" ${canAct() ? '' : 'disabled'}>Raise Z and move to X0 Y0</button></li>
      <li><label class="minichk"><input type="checkbox" data-tc="tool" ${st.tool ? 'checked' : ''}> Router off. Fit <b>${esc(n.tool)}</b> and tighten the collet.</label></li>
      <li>Set Z zero on the stock top: <button type="button" class="btn ghost sm" id="mProbe2" ${canMove() ? '' : 'disabled'}>Probe Z</button> or jog down and <button type="button" class="btn ghost sm" data-zero="Z" ${canMove() ? '' : 'disabled'}>Zero Z</button>. <b>Do not zero X or Y.</b></li>
      <li><label class="minichk"><input type="checkbox" data-tc="z" ${st.z ? 'checked' : ''}> Z zero is set for the new tool${settings.spindleControl ? '' : ` and the router is on at ${n.rpm ? rpmTxt(n.rpm, false) : 'the right speed'}`}.</label></li></ol>
      <button type="button" class="btn" id="mNextFile" style="width:100%" ${st.tool && st.z && canMove() ? '' : 'disabled'}>Load file ${MC.toolChange.next + 1} and start</button></div>`;
  }
  if (MC.queue.length) h += `<div class="mcard"><div class="mhead"><b>This job</b><span class="hint" style="margin:0">${MC.queue.length} file${MC.queue.length > 1 ? 's' : ''}</span></div><ol class="files">${MC.queue.map((q, i) => `<li class="${i === MC.qi ? 'cur' : ''}"><div><b>${esc(q.tool)}</b><small>${fmtT(q.minutes)}${q.rpm && !settings.spindleControl ? ` · router ${rpmTxt(q.rpm, false)}` : ''}</small></div><button type="button" class="btn ghost sm" data-load="${i}" ${run ? 'disabled' : ''}>${i === MC.qi ? 'Loaded' : 'Load'}</button></li>`).join('')}</ol></div>`;
  else if (S.results.length) h += `<button type="button" class="btn ghost" id="mFromJob" style="width:100%;margin-bottom:12px">Load the ${S.results.length > 1 ? S.results.length + ' files' : 'file'} from Job setup</button>`;
  const fileBtns = `<div class="mrow mfiles"><button type="button" class="link" id="mOpen" ${run ? 'disabled' : ''}>Open G-code file…</button>${MC.prog ? `<button type="button" class="link" id="mSaveAs">Save as…</button><button type="button" class="link" id="mEdit" ${run ? 'disabled' : ''}>${MC.editing ? 'Close editor' : 'Edit'}</button>` : ''}</div>`;
  if (!MC.prog) return h + `<div class="note info">${ICON.info}<div>Set up a job and press <b>Run on machine</b>, or open any G-code file (.nc, .gcode, .ngc, .tap).</div></div>` + fileBtns;
  const m = MC.progMeta || {};
  h += `<div class="mcard"><div class="mhead"><b style="overflow-wrap:anywhere">${MC.queue.length && m.tool ? esc(m.tool) : esc(MC.progName)}</b></div>
    <div class="pmeta">${fmtT(m.minutes || 0)} · ${fmt(MC.prog.bounds[3] - MC.prog.bounds[0])} × ${fmt(MC.prog.bounds[4] - MC.prog.bounds[1])} mm · Z ${fmt(MC.prog.bounds[2], 2)} to ${fmt(MC.prog.bounds[5], 2)} · ${MC.prog.lines.length.toLocaleString('en-GB')} lines</div>
    ${!MC.queue.length && m.tool ? `<div class="pmeta">Tool: ${esc(m.tool)}</div>` : ''}
    ${MC.prog.warnings.map(w => note('warn', esc(w))).join('')}
    ${MC.hm ? `<label class="minichk" style="margin-top:8px"><input type="checkbox" id="mHmUse" ${MC.hmUse ? 'checked' : ''}> Apply height map compensation</label>` : ''}</div>`;
  if (MC.editing) h += `<textarea id="mEditor" class="editor" spellcheck="false">${esc(MC.progText)}</textarea><div class="mrow"><button type="button" class="btn sm" id="mApplyEdit">Apply changes</button><button type="button" class="btn ghost sm" id="mEdit2">Cancel</button></div>`;
  h += `<div class="prog"><div class="bar"><i id="mBar"></i></div><div class="pinfo" id="mPInfo"></div></div>`;
  const paused = j && j.state === 'paused';
  h += `<div class="runbar">${run ? `<button type="button" class="btn ${paused ? '' : 'ghost'}" id="mPause">${paused ? 'Resume' : 'Pause'}</button>` : `<button type="button" class="btn" id="mStart" ${conn && isIdle() && !MC.busy ? '' : 'disabled'}>Start</button>`}
    <button type="button" class="btn ghost" id="mCheck" ${conn && isIdle() && !run ? '' : 'disabled'} title="Run the file in GRBL check mode: nothing moves, errors are reported">Check</button></div>`;
  if (!conn) h += `<p class="hint">Connect to a machine or the simulator to run this file.</p>`;
  else if (/^Alarm/.test(mst())) h += `<p class="hint">Clear the alarm (Home or Unlock) before starting.</p>`;
  if (ctl.job && ctl.job.state === 'stopped' && isIdle() && ctl.status.wpos[2] < 0) h += `<div class="note warn">${ICON.warn}<div>The bit is still down in the material. <button type="button" class="link" data-block="G91 G0 Z${Math.ceil(-ctl.status.wpos[2] + 5)}&#10;G90" style="min-height:0;padding:0">Raise it ${Math.ceil(-ctl.status.wpos[2] + 5)} mm</button> before you move or touch it.</div></div>`;
  return h + fileBtns;
}
function hmTab() {
  const a = MC.hmArea || hmArea(), p = MC.hmProbe;
  let h = `<p class="hint" style="margin:0 0 12px">Probe the surface of warped or uneven stock, then adjust Z while cutting so engraving depth stays even. Most useful for engraving and shallow pockets.</p>
    <div class="mgrid2">${[['x0', 'X from'], ['x1', 'X to'], ['y0', 'Y from'], ['y1', 'Y to']].map(([k, l]) => `<label class="mini">${l}<div class="num"><input data-hma="${k}" type="number" step="any" value="${a[k]}"><span>mm</span></div></label>`).join('')}
    ${[['hmNx', 'Points in X', ''], ['hmNy', 'Points in Y', ''], ['hmClear', 'Clearance', 'mm'], ['hmDepth', 'Max probe depth', 'mm'], ['hmFeed', 'Probe feed', 'mm/min']].map(([k, l, u]) => `<label class="mini">${l}<div class="num"><input data-hms="${k}" type="number" step="any" value="${settings[k]}"><span>${u}</span></div></label>`).join('')}</div>
    <div class="mrow" style="margin-top:10px">${MC.busy && p ? `<button type="button" class="btn danger" id="mHmCancel">Cancel probing</button>` : `<button type="button" class="btn" id="mHmProbe" ${canMove() ? '' : 'disabled'}>Probe height map</button>`}${MC.prog ? '<button type="button" class="link" id="mHmFit" style="min-height:0">Fit to program</button>' : ''}${MC.hm ? '<button type="button" class="link" id="mHmClear" style="min-height:0">Clear</button>' : ''}</div>`;
  h += `<div id="mHmGrid">${hmGrid()}</div>`;
  if (MC.hm) h += `<label class="minichk" style="margin-top:10px"><input type="checkbox" id="mHmUse2" ${MC.hmUse ? 'checked' : ''}> Apply to the loaded program</label>`;
  return h;
}
function hmGrid() {
  const src = MC.hm || (MC.hmProbe && { nx: MC.hmProbe.nx, ny: MC.hmProbe.ny, z: MC.hmProbe.z.map(v => v === null ? null : v - MC.hmProbe.z[0]) });
  if (!src) return '';
  const vals = src.z.filter(v => v !== null), mn = Math.min(...vals, 0), mx = Math.max(...vals, 0), span = Math.max(1e-6, mx - mn);
  let h = `<div class="hmg" style="grid-template-columns:repeat(${src.nx},minmax(0,1fr))">`;
  for (let j = src.ny - 1; j >= 0; j--) for (let i = 0; i < src.nx; i++) { const v = src.z[j * src.nx + i]; const t = v === null ? 0 : (v - mn) / span; h += `<div style="background:${v === null ? 'var(--line)' : `hsl(${220 - t * 200} 70% ${dark() ? 35 : 75}%)`}">${v === null ? '·' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(3)}</div>`; }
  return h + `</div><p class="hint" style="margin:6px 0 0">Range ${fx(mx - mn, 3)} mm (back row at the top).</p>`;
}
function paintHM() { const g = $('#mHmGrid'); if (g) g.innerHTML = hmGrid(); }
function settingsTab() {
  const r = MC.settingsRead, keys = Object.keys(r).map(Number).sort((a, b) => a - b);
  let h = `<div class="mrow" style="margin-bottom:10px"><button type="button" class="btn sm" id="mReadSet" ${ctl.connected && !running() ? '' : 'disabled'}>Read from machine</button>${keys.length ? '<button type="button" class="btn ghost sm" id="mUseSet">Use for time estimates</button>' : ''}</div>`;
  if (!keys.length) return h + `<p class="hint">Reads the firmware settings ($$). Changing them alters how the machine moves: only edit values you understand, and note the originals first.</p>`;
  h += `<div class="scroll"><table class="mt gs"><thead><tr><th>$</th><th>Setting</th><th>Value</th></tr></thead><tbody>${keys.map(k => `<tr><td>$${k}</td><td>${esc((GRBL.SETTINGS[k] || ['–'])[0])}<small>${esc((GRBL.SETTINGS[k] || ['', ''])[1])}</small></td><td><input data-gs="${k}" type="number" step="any" value="${r[k]}" ${running() ? 'disabled' : ''}></td></tr>`).join('')}</tbody></table></div><p class="hint">Editing a value sends it to the machine immediately.</p>`;
  return h;
}
function paintConsole() {
  const c = $('#mCons'); if (!c) return;
  const rows = MC.logs.filter(l => MC.showStatus || !(l.text[0] === '<' || l.text === '> ?'));
  const at = c.scrollTop + c.clientHeight >= c.scrollHeight - 30;
  c.innerHTML = rows.slice(-400).map(l => `<div class="${l.kind}">${esc(l.text)}</div>`).join('');
  if (at) c.scrollTop = c.scrollHeight;
}
function paintStatus() {
  if (S.mode !== 'machine') { paintTopStatus(); return; }
  const s = ctl.status, st = mst();
  const e = $('#mState'); if (e) { e.textContent = st; e.style.setProperty('--c', stColor(st)); }
  ['X', 'Y', 'Z'].forEach((a, i) => { const w = $('#mW' + a), m = $('#mM' + a); if (w) w.textContent = mfmt(s.wpos[i] || 0); if (m) m.textContent = mfmt(s.mpos[i] || 0); });
  const lv = $('#mLive'); if (lv) lv.textContent = `F ${s.fs[0] || 0} mm/min · S ${s.fs[1] || 0}${s.pn ? ' · Pins ' + s.pn : ''}`;
  const o = s.ov || []; if ($('#mOvF')) $('#mOvF').textContent = o[0] + '%'; if ($('#mOvR')) $('#mOvR').textContent = o[1] + '%'; if ($('#mOvS')) $('#mOvS').textContent = o[2] + '%';
  paintTopStatus(); paintProgress(); kickM();
}
function paintTopStatus() {
  const b = $('#topState'); if (!b) return;
  b.hidden = !ctl.connected;
  b.textContent = mst() + (running() ? ` · ${Math.floor(ctl.job.acked / ctl.job.lines.length * 100)}%` : '');
  b.style.setProperty('--c', stColor(mst()));
}
const simOn = () => !!(MC.transport && MC.transport.setSpeed);
// time the job has been cutting: simulated machine time in the simulator, otherwise the clock minus pauses
function jobMinutes(j) {
  if (j.busy0 != null && MC.transport && MC.transport.busy != null) return (MC.transport.busy - j.busy0) / 60;
  return ((j.ended || Date.now()) - j.started - j.pausedMs - (j.state === 'paused' ? Date.now() - j.pauseAt : 0)) / 60000;
}
// fraction of the estimated time already done, from the estimate of each move
function doneFrac(j) {
  const p = MC.prog, c = p && p.cum;
  if (!j.lines.length) return 0;
  if (!c || !j.mapped || !c.total) return j.acked / j.lines.length;
  let lo = 0, hi = p.moves.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (p.moves[m].line < j.acked) { k = m; lo = m + 1; } else hi = m - 1; }
  return k < 0 ? 0 : c.t[k] / c.total;
}
function paintProgress() {
  const bar = $('#mBar'), inf = $('#mPInfo'), j = ctl.job;
  if (!bar || !inf) return;
  if (!j || !MC.prog) { bar.style.width = '0%'; inf.textContent = ''; return; }
  const pct = j.state === 'done' ? 1 : doneFrac(j);
  bar.style.width = (pct * 100).toFixed(1) + '%';
  const el = j.took != null ? j.took : jobMinutes(j);
  const est = (MC.progMeta && MC.progMeta.minutes) || 0;
  const tail = j.state === 'done' && !j.check && est ? ` · estimate was ${clock(est)}` : est && j.state === 'running' && !j.check ? ` · about ${fmtT(Math.max(0, est * (1 - pct)))} left` : '';
  inf.textContent = `${j.check ? 'Check' : j.state === 'done' ? 'Finished' : j.state[0].toUpperCase() + j.state.slice(1)} · line ${j.acked.toLocaleString('en-GB')} / ${j.lines.length.toLocaleString('en-GB')} · ${clock(el)} ${j.state === 'done' ? 'taken' : 'elapsed'}${tail}${simOn() && MC.simSpeed !== 1 ? ` · simulator at ${MC.simSpeed}×` : ''}${j.alarm ? ` · alarm ${j.alarm}` : j.errors.length ? ` · ${j.errors.length} error${j.errors.length > 1 ? 's' : ''}` : ''}`;
}

/* ---------- machine viewport ---------- */
const mcv = $('#mcv'), mctx = mcv.getContext('2d');
// area shown: the material block when the job's stock is known, otherwise the program's extent
function viewBox() {
  const st = MC.progMeta && MC.progMeta.stock, b = MC.prog ? MC.prog.bounds : [0, 0, -5, 100, 100, 5];
  const v = st ? [st.rect[0], st.rect[1], Math.min(b[2], -st.T), st.rect[2], st.rect[3], Math.max(b[5], 5)] : b.slice();
  const k = simBlock(); // keep the simulator's practice material in view, wherever zero is
  if (k) { const o = ctl.status.mpos.map((q, i) => q - ctl.status.wpos[i]); v[0] = Math.min(v[0], k.x0 - o[0]); v[1] = Math.min(v[1], k.y0 - o[1]); v[3] = Math.max(v[3], k.x1 - o[0]); v[4] = Math.max(v[4], k.y1 - o[1]); v[2] = Math.min(v[2], k.top - k.T - o[2]); }
  return v;
}
function fitM() {
  const W = mcv.clientWidth, H = mcv.clientHeight, b = viewBox();
  const size = Math.max(b[3] - b[0], b[4] - b[1], 20);
  MC.cam.k = Math.min(W, H - 80) / size * 0.75; MC.cam.px = 0; MC.cam.py = 10;
}
function projM() {
  const W = mcv.clientWidth, H = mcv.clientHeight, b = viewBox(), c = MC.cam;
  const tx0 = (b[0] + b[3]) / 2, ty0 = (b[1] + b[4]) / 2, tz0 = (b[2] + Math.min(b[5], 5)) / 2;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), ce = Math.cos(c.el), se = Math.sin(c.el), D = Math.max(b[3] - b[0], b[4] - b[1], 50) * 3;
  MV.cam = { center: [tx0, ty0, tz0], D };
  return (x, y, z) => { const X = x - tx0, Y = y - ty0, Z = z - tz0, x1 = X * cy - Y * sy, y1 = X * sy + Y * cy, up = y1 * se + Z * ce, tw = Z * se - y1 * ce, p = D / Math.max(D * 0.2, D - tw); return [W / 2 + c.px + x1 * c.k * p, H / 2 + c.py - up * c.k * p]; };
}
// The view is drawn in layers so the tool can move smoothly at the screen's frame rate:
// a cached layer (grid, toolpath, axes), a "cut so far" layer that only adds new segments,
// and the tool itself, placed between the last two status reports.
const MV = { base: null, done: null, key: '', doneLine: -1, doneIdx: 0, samples: [], raf: 0 };
function drawM() { MV.key = ''; kickM(); }
function kickM() { if (!MV.raf && S.mode === 'machine') MV.raf = requestAnimationFrame(frameM); }
function layerCanvas() { const c = document.createElement('canvas'); c.width = mcv.width; c.height = mcv.height; const g = c.getContext('2d'); g.setTransform(mcv.width / Math.max(1, mcv.clientWidth), 0, 0, mcv.height / Math.max(1, mcv.clientHeight), 0, 0); return [c, g]; }
function buildBase() {
  const W = mcv.clientWidth, H = mcv.clientHeight, [cv, g] = layerCanvas();
  const P = projM(), C = { mute: cssv('--mute'), cob: cssv('--cobt'), grid: cssv('--grid2') };
  const b = viewBox(), mat = MC.show === 'material' && liveOK(), st = MC.progMeta && MC.progMeta.stock;
  MV.pts = null;
  if (mat) { // the material block itself is drawn with WebGL underneath; only the axes go on this layer
    axesM(g, P); MV.base = cv; [MV.done, MV.dg] = layerCanvas(); MV.doneIdx = 0; MV.doneLine = -1; return;
  }
  // on the simulator the grid is the bed, under the practice material; otherwise it marks Z0 around the job
  const sb = simBlock(), wo = ctl.status.mpos.map((v, i) => v - ctl.status.wpos[i]), gz = sb ? sb.top - sb.T - wo[2] : 0;
  g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath();
  const gx0 = Math.floor((b[0] - 20) / 10) * 10, gx1 = Math.ceil((b[3] + 20) / 10) * 10, gy0 = Math.floor((b[1] - 20) / 10) * 10, gy1 = Math.ceil((b[4] + 20) / 10) * 10;
  for (let x = gx0; x <= gx1; x += 10) { const [a, c] = P(x, gy0, gz), [d, e] = P(x, gy1, gz); g.moveTo(a, c); g.lineTo(d, e); }
  for (let y = gy0; y <= gy1; y += 10) { const [a, c] = P(gx0, y, gz), [d, e] = P(gx1, y, gz); g.moveTo(a, c); g.lineTo(d, e); }
  g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1;
  if (sb) { // the machine's whole bed (its X/Y travel) and the home corner, faintly, so the bit is never "in space"
    const mx = [0, 1].map(i => +MC.settingsRead[130 + i] || [settings.bedX, settings.bedY][i]);
    const bx0 = -mx[0] - wo[0], bx1 = -wo[0], by0 = -mx[1] - wo[1], by1 = -wo[1];
    g.beginPath(); [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]].forEach((q, i) => { const [a, c] = P(q[0], q[1], gz); i ? g.lineTo(a, c) : g.moveTo(a, c); }); g.closePath();
    g.fillStyle = 'rgba(120,130,150,.06)'; g.fill(); g.strokeStyle = 'rgba(90,100,120,.45)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.stroke(); g.setLineDash([]);
    const [ha, hc] = P(bx1, by1, gz); g.fillStyle = 'rgba(70,80,100,.85)'; g.font = '12px Inter, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('Home corner', ha - 6, hc - 6); g.textAlign = 'start';
  }
  if (sb) { // the simulator's practice material, where it really is on the bed (solid, on top of the bed grid)
    const o = wo, X0 = sb.x0 - o[0], X1 = sb.x1 - o[0], Y0 = sb.y0 - o[1], Y1 = sb.y1 - o[1], Zt = sb.top - o[2], Zb = Zt - sb.T;
    const face = (pts, fill) => { g.beginPath(); pts.forEach((q, i) => { const [a, c] = P(...q); i ? g.lineTo(a, c) : g.moveTo(a, c); }); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(140,100,40,.7)'; g.lineWidth = 1; g.stroke(); };
    // faces wound outward; draw only those facing the camera (any view angle)
    const faces = [[[X0, Y0, Zb], [X1, Y0, Zb], [X1, Y0, Zt], [X0, Y0, Zt]], [[X1, Y0, Zb], [X1, Y1, Zb], [X1, Y1, Zt], [X1, Y0, Zt]],
      [[X1, Y1, Zb], [X0, Y1, Zb], [X0, Y1, Zt], [X1, Y1, Zt]], [[X0, Y1, Zb], [X0, Y0, Zb], [X0, Y0, Zt], [X0, Y1, Zt]], [[X0, Y0, Zt], [X1, Y0, Zt], [X1, Y1, Zt], [X0, Y1, Zt]]];
    const cols = ['#d9b98a', '#c9a571', '#d9b98a', '#c9a571', '#efdcbc'];
    faces.forEach((f, i) => { const q = f.map(v => P(...v)); let A = 0; for (let j = 0; j < 4; j++) { const [x1, y1] = q[j], [x2, y2] = q[(j + 1) % 4]; A += x1 * y2 - x2 * y1; } if (A < 0) face(f, cols[i]); });
    const [la, lc] = P(X0, Y1, Zt); g.fillStyle = 'rgba(110,75,25,.95)'; g.font = '12px Inter, system-ui, sans-serif'; g.fillText('Simulator material', la + 4, lc - 6);
  }
  if (st) { // outline of the material and the suggested clamps
    const r = st.rect, poly = (pts, fill, stroke) => { g.beginPath(); pts.forEach((q, i) => { const [a, c] = P(...q); i ? g.lineTo(a, c) : g.moveTo(a, c); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
    g.setLineDash([6, 4]); poly([[r[0], r[1], 0], [r[2], r[1], 0], [r[2], r[3], 0], [r[0], r[3], 0]], null, C.mute); g.setLineDash([]);
    for (const c of st.clamps || []) { const [x0, y0, x1, y1] = c.rect, h = c.h; g.globalAlpha = .85; for (const f of [[[x0, y0, 0], [x1, y0, 0], [x1, y0, h], [x0, y0, h]], [[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], [[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]]]) poly(f, '#f59e0b', '#b45309'); g.globalAlpha = 1; }
  }
  if (MC.prog) {
    const mv = MC.prog.moves, cut = new Path2D(), rap = new Path2D(), pts = new Float32Array(mv.length * 2 + 2);
    let [px, py] = P(0, 0, 5); pts[0] = px; pts[1] = py;
    mv.forEach((m, i) => { const [d, e] = P(m.x, m.y, m.z); (m.rapid ? rap : cut).moveTo(px, py); (m.rapid ? rap : cut).lineTo(d, e); pts[i * 2 + 2] = d; pts[i * 2 + 3] = e; px = d; py = e; });
    MV.pts = pts;
    g.setLineDash([3, 4]); g.strokeStyle = C.mute; g.globalAlpha = .6; g.stroke(rap); g.setLineDash([]); g.globalAlpha = 1;
    g.strokeStyle = C.cob; g.lineWidth = 1.2; g.globalAlpha = .55; g.stroke(cut); g.globalAlpha = 1;
  } else { g.fillStyle = C.mute; g.font = '14px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('No program loaded', W / 2, 40); g.textAlign = 'start'; }
  axesM(g, P);
  MV.base = cv; [MV.done, MV.dg] = layerCanvas(); MV.doneIdx = 0; MV.doneLine = -1;
}
function axesM(g, P) {
  const [ox, oy] = P(0, 0, 0);
  for (const [v, col, l] of [[[20, 0, 0], '#e4572e', 'X'], [[0, 20, 0], '#17914a', 'Y'], [[0, 0, 20], '#1240e0', 'Z']]) { const [a, c] = P(...v); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(ox, oy); g.lineTo(a, c); g.stroke(); g.fillStyle = col; g.font = '600 12px Inter, system-ui, sans-serif'; g.fillText(l, a + 4, c + 4); }
}
/* ---- live material removal: the simulated block is cut by the tool's reported position ---- */
const MS = makeStockSim($('#mgl'), 480);
const LV = { last: null, ci: 0, key: '' };
// the block, the tool and the clamps: from the job when it came from Set up job, otherwise guessed from the file
function liveStock() {
  const m = MC.progMeta || {};
  if (m.stock) return { ...m.stock, tool: m.toolObj || { type: 'flat', dia: 3.175 }, known: true };
  if (!MC.prog) return null;
  const b = MC.prog.bounds, T = b[2] < 0 ? Math.max(0.5, -b[2] - settings.through) : 3;
  return { rect: [b[0] - 10, b[1] - 10, b[3] + 10, b[4] + 10], T, through: settings.through, clamps: [], material: 'wood', tool: { type: 'flat', dia: 3.175 }, known: false };
}
function liveOK() { return !!liveStock() && MS.glOK(); }
function liveReset() { MS.reset(); LV.last = null; LV.ci = 0; kickM(); }
function liveCarve(w) {
  const st = liveStock(); if (!st || !MS.glOK()) return;
  const key = st.rect.join(',') + '|' + st.T;
  if (MS.ensure(st.rect, st.T, st.through) || key !== LV.key) { LV.key = key; LV.last = null; LV.ci = 0; }
  // a new work zero moves every coordinate at once: that is not a cut
  const off = MV.samples.length ? MV.samples[MV.samples.length - 1].o : '';
  // only cutting and jogging remove material (homing and probing are not cuts)
  if (!/^(Run|Jog|Hold|Idle)/.test(mst()) || MC.busy) { LV.last = null; return; }
  const last = LV.off === off ? LV.last : null; LV.last = w.slice(); LV.off = off;
  if (!last || (last[2] >= 0 && w[2] >= 0)) return;
  const t = st.tool, mv = MC.prog && MC.prog.moves, j = ctl.job;
  // Follow the program's own path between the two positions, so curves stay curves even though
  // positions are only reported ten times a second. Fall back to a straight line (jogging, other files).
  if (mv && j && j.name === MC.progName && j.mapped && j.state !== 'done') {
    const start = i => i > 0 ? [mv[i - 1].x, mv[i - 1].y, mv[i - 1].z] : [0, 0, 5];
    const dist = i => { const a = start(i), b = [mv[i].x, mv[i].y, mv[i].z], d = b.map((v, k) => v - a[k]), L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; let u = L2 > 1e-12 ? ((w[0] - a[0]) * d[0] + (w[1] - a[1]) * d[1] + (w[2] - a[2]) * d[2]) / L2 : 0; u = Math.max(0, Math.min(1, u)); return Math.hypot(a[0] + d[0] * u - w[0], a[1] + d[1] * u - w[1], a[2] + d[2] * u - w[2]); };
    let best = -1, bd = 0.05;
    for (let i = LV.ci, n = Math.min(mv.length, LV.ci + 3000); i < n; i++) { const d = dist(i); if (d < bd) { bd = d; best = i; if (d < 0.02) break; } }
    if (best >= 0) {
      if (best === LV.ci) MS.carve(t, ...last, ...w);
      else {
        const e = [mv[LV.ci].x, mv[LV.ci].y, mv[LV.ci].z]; MS.carve(t, ...last, ...e);
        for (let i = LV.ci + 1; i < best; i++) MS.carve(t, ...start(i), mv[i].x, mv[i].y, mv[i].z);
        MS.carve(t, ...start(best), ...w);
      }
      LV.ci = best; return;
    }
  }
  MS.carve(t, ...last, ...w);
}
function growDone() {
  if (!MC.prog || !MV.pts) return;
  const done = ctl.job && ctl.job.name === MC.progName ? ctl.job.acked : -1;
  if (done < MV.doneLine) { [MV.done, MV.dg] = layerCanvas(); MV.doneIdx = 0; }
  MV.doneLine = done;
  const mv = MC.prog.moves, p = MV.pts, g = MV.dg;
  if (MV.doneIdx >= mv.length || mv[MV.doneIdx].line >= done) return;
  g.strokeStyle = '#e4572e'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
  while (MV.doneIdx < mv.length && mv[MV.doneIdx].line < done) { const i = MV.doneIdx++; if (mv[i].rapid) continue; g.moveTo(p[i * 2], p[i * 2 + 1]); g.lineTo(p[i * 2 + 2], p[i * 2 + 3]); }
  g.stroke();
}
function toolPos() {
  const s = MV.samples, now = performance.now();
  if (!s.length) return ctl.status.wpos;
  if (s.length < 2) return s[s.length - 1].p;
  const [a, b] = s.slice(-2);
  if (a.o !== b.o) return b.p; // the work zero changed: jump, don't glide
  const span = Math.min(400, Math.max(30, b.t - a.t)), f = Math.min(1, (now - b.t) / span);
  return a.p.map((v, i) => v + (b.p[i] - v) * f);
}
function frameM() {
  MV.raf = 0;
  if (S.mode !== 'machine' || !mcv.clientWidth || !mcv.width) return;
  const W = mcv.clientWidth, H = mcv.clientHeight, g = mctx;
  const key = [mcv.width, mcv.height, MC.cam.yaw, MC.cam.el, MC.cam.k, MC.cam.px, MC.cam.py, MC.progName, MC.prog && MC.prog.lines.length, MC.show, document.documentElement.className, matchMedia('(prefers-color-scheme: dark)').matches].join('|');
  const wk = simOn() && ctl.connected ? ctl.status.mpos.map((v, i) => (v - ctl.status.wpos[i]).toFixed(2)).join(',') : '';
  if (wk !== MV.wk && wk) fitM(); // zero moved on the simulator: reframe so the job and the practice material both show
  if (key !== MV.key || !MV.base || wk !== MV.wk) { MV.key = key; MV.wk = wk; buildBase(); }
  growDone();
  // cut using the positions the machine actually reported (on the true path), not the smoothed ones
  if (ctl.connected && MV.samples.length) { const p = MV.samples[MV.samples.length - 1].p; if (!LV.last || p.some((v, i) => v !== LV.last[i])) liveCarve(p); }
  g.clearRect(0, 0, W, H);
  const P = projM();
  if (MC.show === 'material' && liveOK()) {
    const st = liveStock(), [top, deep] = matCols(st.material), c = MC.cam;
    MS.draw({ yaw: c.yaw, el: c.el, k: c.k, zx: 1, px: c.px, py: c.py, W, H, center: MV.cam.center, D: MV.cam.D, top, deep, clamps: st.clamps, throttle: 80 });
    if (MS.K.dirty) kickM();
  } else MS.hide();
  g.drawImage(MV.base, 0, 0, W, H); if (MC.show !== 'material') g.drawImage(MV.done, 0, 0, W, H);
  const hp = MC.hm || (MC.hmProbe && MC.busy ? { ...MC.hmProbe.a, nx: MC.hmProbe.nx, ny: MC.hmProbe.ny, z: MC.hmProbe.z } : null);
  if (hp) { const mute = cssv('--mute'); for (let j = 0; j < hp.ny; j++) for (let i = 0; i < hp.nx; i++) { const x = hp.x0 + (hp.x1 - hp.x0) * i / (hp.nx - 1), y = hp.y0 + (hp.y1 - hp.y0) * j / (hp.ny - 1), v = hp.z[j * hp.nx + i]; const [a, c] = P(x, y, v === null ? 0 : v * 20); g.fillStyle = v === null ? mute : '#0f9d8a'; g.beginPath(); g.arc(a, c, 3.5, 0, 7); g.fill(); } }
  if (ctl.connected) {
    const w = toolPos(), [a, c] = P(w[0], w[1], w[2]), [d, e] = P(w[0], w[1], w[2] + 25);
    g.strokeStyle = '#9aa3b5'; g.lineWidth = Math.max(4, 3.175 * MC.cam.k * 0.9); g.globalAlpha = .8; g.beginPath(); g.moveTo(a, c); g.lineTo(d, e); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = stColor(mst()); g.beginPath(); g.arc(a, c, 5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
    // keep animating while the tool is still catching up with the latest report
    const s = MV.samples; if (s.length > 1 && performance.now() - s[s.length - 1].t < 450) kickM();
  }
}
function statusSample() {
  const p = ctl.status.wpos.slice(), o = ctl.status.mpos.map((v, i) => Math.round((v - p[i]) * 1000)).join(','), s = MV.samples, now = performance.now(), last = s[s.length - 1];
  if (last && now - last.t < 15) { last.p = p; last.o = o; } else s.push({ t: now, p, o });
  if (s.length > 3) s.shift();
  kickM();
}
new ResizeObserver(() => { const d = window.devicePixelRatio || 1; mcv.width = Math.round(mcv.clientWidth * d); mcv.height = Math.round(mcv.clientHeight * d); mctx.setTransform(d, 0, 0, d, 0, 0); if (!MC.view) { fitM(); MC.view = 1; } drawM(); }).observe(mcv);
{
  let dr = null;
  mcv.addEventListener('contextmenu', e => e.preventDefault());
  mcv.addEventListener('pointerdown', e => { dr = { x: e.clientX, y: e.clientY, c: Object.assign({}, MC.cam), pan: e.shiftKey || e.button === 2 }; mcv.setPointerCapture(e.pointerId); });
  mcv.addEventListener('pointermove', e => { if (!dr) return; const dx = e.clientX - dr.x, dy = e.clientY - dr.y; if (dr.pan) { MC.cam.px = dr.c.px + dx; MC.cam.py = dr.c.py + dy; } else { MC.cam.yaw = dr.c.yaw + dx * 0.008; MC.cam.el = Math.max(0.05, Math.min(Math.PI / 2, dr.c.el + dy * 0.008)); } drawM(); });
  mcv.addEventListener('pointerup', () => dr = null);
  mcv.addEventListener('wheel', e => { e.preventDefault(); MC.cam.k *= wheelFactor(e); drawM(); }, { passive: false });
}
for (const b of document.querySelectorAll('[data-mshow]')) b.onclick = () => {
  if (b.dataset.mshow === 'material' && !MS.glOK()) { toast('The material view needs WebGL, which is not available here.'); return; }
  MC.show = b.dataset.mshow; paintShow(); drawM();
};
$('#mReset').onclick = () => { liveReset(); toast('Material reset.'); };
function paintShow() { for (const b of document.querySelectorAll('[data-mshow]')) b.setAttribute('aria-pressed', String(MC.show === b.dataset.mshow)); $('#mReset').hidden = MC.show !== 'material'; }
paintShow();
$('#mFit').onclick = () => { MC.cam.yaw = -0.55; MC.cam.el = 0.85; fitM(); drawM(); };
$('#mTop').onclick = () => { MC.cam.yaw = 0; MC.cam.el = Math.PI / 2; fitM(); drawM(); };

/* ---------- interaction ---------- */
$('#mStop').onclick = () => stopProgram();
const ML = $('#mleft'), MR = $('#mright');
let jogHold = false;
function jogDown(btn) {
  const d = btn.dataset.jog.split(',').map(Number);
  if (MC.step === 'cont') { if (!canMove()) return; jogHold = true; jog(d[0] * 1000, d[1] * 1000, d[2] * 1000, true); }
  else jog(d[0] * MC.step, d[1] * MC.step, d[2] * MC.step);
}
ML.addEventListener('pointerdown', e => { const b = e.target.closest('[data-jog]'); if (b && !b.disabled) { e.preventDefault(); jogDown(b); } });
document.addEventListener('pointerup', () => { if (jogHold) { jogHold = false; ctl.jogCancel(); } });
async function clickM(e) {
  const t = e.target.closest('button'); if (!t || t.disabled) return;
  const d = t.dataset;
  if (t.id === 'mConn') connect();
  else if (t.id === 'mDisc') disconnect();
  else if (t.id === 'mRefresh') listPorts();
  else if (d.simspeed) { MC.simSpeed = +d.simspeed; if (simOn()) MC.transport.setSpeed(MC.simSpeed); mrender(); }
  else if (d.cmd) send(d.cmd).catch(() => {});
  else if (d.block) {
    if (notStill()) return;
    // with Z zero still at the top of travel (not set yet), "Z 5" would be above the top: stay at the top instead
    const zTop = ctl.status.mpos[2] - ctl.status.wpos[2] > -5;
    let blk = d.block.replace(/&#10;/g, '\n');
    if (zTop && MC.flags && MC.flags.homed) { blk = blk.replace('G90 G0 Z5', 'G90 G53 G0 Z0'); if (!/X0/.test(blk)) toast('Z zero has not been set yet, so the bit stays at the top of its travel. Set Z zero on your material first.'); }
    sendBlock(blk).catch(() => {});
  }
  else if (t.id === 'mSimMat') simGoToMaterial();
  else if (d.zero) !notStill() && zero(d.zero.split(''));
  else if (d.step) { MC.step = d.step === 'cont' ? 'cont' : +d.step; mrender(); }
  else if (t.id === 'mJogStop') ctl.jogCancel();
  else if (t.id === 'mProbe' || t.id === 'mProbe2') probeZ();
  else if (t.id === 'mSpinOn') send(`M3 S${Math.round(+$('#mRpm').value || settings.maxRpm)}`).catch(() => {});
  else if (d.rt) ctl.rt(+d.rt);
  else if (d.user !== undefined) !notStill() && sendBlock(settings.userCmds[+d.user][1]).catch(() => {});
  else if (t.id === 'mEditUser') editUser();
  else if (d.tab) { MC.tab = d.tab; mrender(); }
  else if (t.id === 'mFromJob') queueFromJob();
  else if (d.load !== undefined) { MC.qi = +d.load; loadQ(MC.queue[MC.qi]); }
  else if (t.id === 'mOpen') $('#gfile').click();
  else if (t.id === 'mSaveAs') saveFiles([{ filename: MC.progName.replace(/\.(nc|gcode|ngc|tap|txt|cnc)$/i, '') + saveExtNow(), data: MC.progText }]);
  else if (t.id === 'mEdit' || t.id === 'mEdit2') { MC.editing = !MC.editing; mrender(); }
  else if (t.id === 'mApplyEdit') { const txt = $('#mEditor').value; MC.queue = MC.queue.map((q, i) => i === MC.qi ? Object.assign({}, q, { text: txt }) : q); loadProgram(txt, MC.progName, Object.assign({}, MC.progMeta, { minutes: undefined })); toast('Changes applied.'); }
  else if (t.id === 'mStart') startProgram(false);
  else if (t.id === 'mCheck') startProgram(true);
  else if (t.id === 'mPause') { if (ctl.job.state === 'paused') ctl.resume(); else ctl.pause(); }
  else if (t.id === 'mNextFile') { MC.qi = MC.toolChange.next; MC.toolChange = null; loadQ(MC.queue[MC.qi]); startProgram(false); }
  else if (t.id === 'mClear') { MC.logs = []; paintConsole(); }
  else if (t.id === 'mReset') { ctl.softReset(); mlog('Soft reset sent.', 'info'); }
  else if (t.id === 'mHmProbe') probeHeightMap();
  else if (t.id === 'mHmCancel') { MC.busy = false; ctl.stop(); }
  else if (t.id === 'mHmFit') { MC.hmArea = null; settings.hmX0 = settings.hmX1 = settings.hmY0 = settings.hmY1 = undefined; mrender(); }
  else if (t.id === 'mHmClear') { MC.hm = null; MC.hmProbe = null; MC.hmUse = false; mrender(); }
  else if (t.id === 'mReadSet') readGrblSettings();
  else if (t.id === 'mUseSet') useGrblForEstimates();
}
ML.addEventListener('click', clickM); MR.addEventListener('click', clickM); $('#mbarL').addEventListener('click', clickM);
for (const el of [ML, MR]) el.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.sec; if (k) MC.open[k] = e.target.open; }, true);
function changeM(e) {
  const t = e.target, v = parseFloat(t.value);
  if (t.id === 'mPort') { MC.port = t.value; MC.portChosen = true; mrender(); return; }
  if (t.id === 'mKbd') { MC.kbd = t.checked; mrender(); return; }
  if (t.id === 'mShowSt') { MC.showStatus = t.checked; paintConsole(); return; }
  if (t.id === 'mHmUse' || t.id === 'mHmUse2') { MC.hmUse = t.checked; mrender(); return; }
  if (t.dataset.tc) { MC.toolChange.steps[t.dataset.tc] = t.checked; mrender(); return; }
  if (t.dataset.gs) { const k = +t.dataset.gs; send(`$${k}=${t.value}`).then(() => { MC.settingsRead[k] = v; toast(`$${k} set to ${t.value}`); }).catch(() => { t.value = MC.settingsRead[k]; }); return; }
  if (t.dataset.hma) { MC.hmArea = Object.assign({}, MC.hmArea || hmArea(), { [t.dataset.hma]: v }); drawM(); return; }
  if (t.dataset.hms) { settings[t.dataset.hms] = v; saveSettings(); return; }
  const map = { mJogXY: 'jogXY', mJogZ: 'jogZ', mPlate: 'plateT', mPFeed: 'probeFeed' };
  if (map[t.id] && (v > 0 || (t.id === 'mPlate' && v >= 0))) { settings[map[t.id]] = v; saveSettings(); }
  if (t.id === 'mRpm') MC.rpm = v;
}
ML.addEventListener('change', changeM); MR.addEventListener('change', changeM);
MR.addEventListener('submit', e => {
  e.preventDefault();
  const i = $('#mCmd'), v = i.value.trim(); if (!v) return;
  MC.hist.push(v); MC.histI = MC.hist.length; i.value = '';
  if (v.toLowerCase() === 'ctrl-x' || v === '\x18') { ctl.softReset(); return; }
  send(v, true).catch(() => {});
});
MR.addEventListener('keydown', e => {
  if (e.target.id !== 'mCmd' || !MC.hist.length) return;
  if (e.key === 'ArrowUp') { MC.histI = Math.max(0, MC.histI - 1); e.target.value = MC.hist[MC.histI] || ''; e.preventDefault(); }
  if (e.key === 'ArrowDown') { MC.histI = Math.min(MC.hist.length, MC.histI + 1); e.target.value = MC.hist[MC.histI] || ''; e.preventDefault(); }
});
const KEYJOG = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] };
document.addEventListener('keydown', e => {
  if (S.mode !== 'machine' || !MC.kbd || !KEYJOG[e.key] || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('.modal')) return;
  e.preventDefault(); if (e.repeat) return;
  const d = KEYJOG[e.key];
  if (MC.step === 'cont') { if (!canMove()) return; jogHold = true; jog(d[0] * 1000, d[1] * 1000, d[2] * 1000, true); }
  else jog(d[0] * MC.step, d[1] * MC.step, d[2] * MC.step);
});
document.addEventListener('keyup', e => { if (KEYJOG[e.key] && jogHold) { jogHold = false; ctl.jogCancel(); } });
$('#gfile').addEventListener('change', e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const rd = new FileReader(); rd.onload = () => { MC.queue = []; MC.qi = -1; MC.toolChange = null; liveReset(); loadProgram(String(rd.result), f.name); }; rd.readAsText(f);
});
async function editUser() {
  const backup = JSON.parse(JSON.stringify(settings.userCmds));
  const ok = await modal('User commands', `<p class="hint">Each button sends its G-code lines in order.</p>${settings.userCmds.map((u, i) => `<div class="ucmd"><input data-ul="${i}" value="${esc(u[0])}" aria-label="Button ${i + 1} label"><textarea data-uc="${i}" rows="2" spellcheck="false" aria-label="Button ${i + 1} G-code">${esc(u[1])}</textarea></div>`).join('')}`, [['Cancel'], ['Save', 'primary']]);
  if (ok !== 1) settings.userCmds = backup;
  saveSettings(); mrender();
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.ul !== undefined) settings.userCmds[+t.dataset.ul][0] = t.value;
  if (t.dataset.uc !== undefined) settings.userCmds[+t.dataset.uc][1] = t.value;
});

/* ---------- switching modes ---------- */
function setMode(m) {
  S.mode = m;
  document.body.classList.toggle('machine', m === 'machine');
  $('#modeJob').classList.toggle('on', m === 'job'); $('#modeMachine').classList.toggle('on', m === 'machine');
  $('#modeJob').setAttribute('aria-pressed', m === 'job'); $('#modeMachine').setAttribute('aria-pressed', m === 'machine');
  if (m === 'machine') {
    if (!MC.ports.length) listPorts();
    if (!MC.prog && S.results.length && !S.stale) queueFromJob();
    requestAnimationFrame(() => { fitM(); mrender(); });
  } else { render(); }
}
$('#modeJob').onclick = () => setMode('job');
$('#modeMachine').onclick = () => setMode('machine');
S.mode = 'job';
