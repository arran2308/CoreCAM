/* ================= technician area (behind a PIN) ================= */
function modal(html, cls = '') {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="${cls}">${html}</div>`;
  document.body.appendChild(m);
  m.addEventListener('mousedown', e => { if (e.target === m && !cls.includes('tech')) m.remove(); });
  return m;
}
function askBox(text, ok = 'OK', cancel = 'Cancel') {
  return new Promise(res => {
    const m = modal(`<div class="pinbox" style="width:400px;text-align:left"><p style="margin-top:0">${text}</p><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px"><button class="btn" data-a="n">${cancel}</button><button class="btn pri" data-a="y">${ok}</button></div></div>`);
    m.onclick = e => { const a = e.target.closest('[data-a]'); if (a) { m.remove(); res(a.dataset.a === 'y'); } };
  });
}
// replaces the blocking confirm() used for "New job" (native confirm dialogs are not available in every app window)
async function newJob() {
  if (S.doc && S.step > 1 && !(await askBox('Start a new job? Your current job will be cleared.', 'Start again'))) return;
  Object.assign(S, { step: S.mid ? 1 : 0, maxStep: S.mid ? 1 : 0, fileName: '', doc: null, shapes: [], notes: [], skipped: {}, size: [0, 0], loadError: null, ops: {}, sel: null, checks: {} });
  invalidate(); render();
}
$('#newjob').onclick = () => newJob();

$('#techbtn').onclick = () => {
  const m = modal(`<div class="pinbox"><h2>Technician settings</h2><p class="small mute">Enter the technician PIN. Students don't need anything in here.</p><input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12"><div id="pinmsg" class="small" style="min-height:20px;color:var(--bad)"></div><div style="display:flex;gap:10px;justify-content:center;margin-top:8px"><button class="btn" data-a="c">Cancel</button><button class="btn pri" data-a="ok">Open</button></div></div>`);
  const inp = m.querySelector('#pin'); inp.focus();
  const tryPin = () => { if (checkPin(inp.value)) { m.remove(); openTech(); } else { m.querySelector('#pinmsg').textContent = 'That PIN is not right.'; inp.select(); } };
  inp.onkeydown = e => { if (e.key === 'Enter') tryPin(); if (e.key === 'Escape') m.remove(); };
  m.onclick = e => { const a = e.target.closest('[data-a]'); if (!a) return; a.dataset.a === 'ok' ? tryPin() : m.remove(); };
};

const T = { mid: 'genmitsu', tab: 'machine' };
const MFIELDS = [
  ['Machine', [['bedX', 'Travel X', 'mm'], ['bedY', 'Travel Y', 'mm'], ['bedZ', 'Travel Z', 'mm'], ['maxFeed', 'Fastest cutting feed', 'mm/min'], ['maxPlunge', 'Fastest plunge feed', 'mm/min'], ['rapid', 'Rapid speed (for time estimates)', 'mm/min'], ['accel', 'Acceleration (for time estimates)', 'mm/s²']]],
  ['Spindle', [['spindleControl', 'Spindle speed is set by the G-code', 'bool', 'Off for a router with a hand-set speed dial'], ['dial', 'Router dial speeds', 'list', 'rpm at dial positions 1, 2, 3… (comma separated)'], ['minRpm', 'Slowest spindle speed', 'rpm'], ['maxRpm', 'Fastest spindle speed', 'rpm'], ['spinup', 'Wait for spindle to start', 's']]],
  ['Job defaults', [['safeZ', 'Safe height above the material', 'mm'], ['through', 'Through-cuts go this far below the material', 'mm'], ['margin', 'Spare material round the part', 'mm'], ['clampClear', 'Gap between the cutter and clamps', 'mm'], ['clampPad', 'Width of a clamp on the material', 'mm'],
    ['tabCount', 'Tabs on each cut-out part', '', '0 for none'], ['tabWidth', 'Tab width', 'mm'], ['tabHeight', 'Tab height (at most half the thickness)', 'mm'], ['finish', 'Finishing pass on outlines and holes', 'finish', 'Automatic: on for acrylic and metals'], ['conventional', 'Conventional milling (best on light machines)', 'bool', 'Off = climb milling'], ['sender', 'G-code sender named in the instructions', 'text']]]
];
const MATCOLS = [['c3', 'Chip load at Ø3', 'mm/tooth'], ['c6', 'Chip load at Ø6', 'mm/tooth'], ['doc', 'Max depth per pass', 'mm'], ['depth', 'Depth per pass × Ø', ''], ['so', 'Pocket stepover × Ø', ''], ['ramp', 'Ramp angle', '°'], ['maxF', 'Max feed', 'mm/min'], ['maxP', 'Max plunge', 'mm/min']];
function openTech() {
  T.mid = S.mid || SET.last || 'genmitsu';
  const m = modal('', 'tech');
  m.classList.add('techm');
  const box = m.firstChild;
  const paint = () => {
    const ms = SET.machines[T.mid];
    let body = '';
    if (T.tab === 'machine') {
      const ph = machinePhoto(T.mid);
      body = `<div class="photoset"><div class="ph">${ph ? `<img src="${ph}" alt="">` : machinePic[T.mid]}</div><div><b>Machine photo</b><div class="small mute" style="margin:2px 0 8px">Shown to students when they choose a machine.</div>
        <button class="btn" data-do="photo">Choose photo…</button> ${ms.photo ? '<button class="btn" data-do="stdphoto">Use the standard photo</button>' : ''} ${ms.photo !== 'none' ? '<button class="btn" data-do="nophoto">Use a drawing</button>' : ''}</div></div>
        <div class="grid">${MFIELDS.map(([title, fs]) => `<div><h3 style="margin:8px 0">${title}</h3>${fs.map(([k, label, unit, help]) => {
        let inp;
        if (unit === 'bool') inp = `<input type="checkbox" data-k="${k}" ${ms[k] ? 'checked' : ''} style="width:auto">`;
        else if (unit === 'list') inp = `<input type="text" data-k="${k}" value="${ms.dial.join(', ')}" style="width:190px">`;
        else if (unit === 'text') inp = `<input type="text" data-k="${k}" value="${esc(ms[k])}" style="width:150px">`;
        else if (unit === 'finish') inp = `<select data-k="${k}">${[['auto', 'Automatic'], ['on', 'Always'], ['off', 'Never']].map(([v, t]) => `<option value="${v}" ${ms.finish === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
        else inp = `<input type="number" step="any" data-k="${k}" value="${ms[k]}">`;
        return `<div class="row"><label>${label}${unit && !['bool', 'list', 'text', 'finish'].includes(unit) ? ` <span class="mute">(${unit})</span>` : ''}${help ? `<small>${help}</small>` : ''}</label>${inp}</div>`;
      }).join('')}</div>`).join('')}</div>`;
    } else if (T.tab === 'materials') {
      body = `<p class="small mute" style="margin-top:0">Feeds and speeds are worked out from these. Chip load is interpolated between the Ø3 and Ø6 values. Untick a material to hide it from students on this machine.</p>
        <table><tr><th>Show</th><th>Material</th>${MATCOLS.map(c => `<th>${c[1]}${c[2] ? `<br><span style="font-weight:400">${c[2]}</span>` : ''}</th>`).join('')}</tr>
        ${Object.entries(ms.materials).map(([id, v]) => `<tr><td><input type="checkbox" data-mat="${id}" data-mk="on" ${v.on ? 'checked' : ''}></td><td><b>${esc(MATERIALS.find(x => x.id === id).name)}</b></td>${MATCOLS.map(c => `<td><input type="number" step="any" data-mat="${id}" data-mk="${c[0]}" value="${v[c[0]]}"></td>`).join('')}</tr>`).join('')}</table>`;
    } else if (T.tab === 'cutters') {
      body = `<p class="small mute" style="margin-top:0">The cutters the workshop has for this machine. For each job CoreCAM picks from the ticked ones: the largest end mill that can do every cut, plus a smaller one only for features the larger one can't reach. Tick a V-bit to let students V-carve and chamfer. Flute length must be at least the material thickness for through-cuts.</p>
        <table><tr><th>Use</th><th>Type</th><th>Diameter<br><span style="font-weight:400">mm</span></th><th>V angle<br><span style="font-weight:400">°</span></th><th>Tip width<br><span style="font-weight:400">mm</span></th><th>Flutes</th><th>Flute length<br><span style="font-weight:400">mm</span></th><th>Made of</th><th>Note for students</th><th></th></tr>
        ${ms.cutters.map((c, i) => `<tr><td><input type="checkbox" data-cut="${i}" data-ck="on" ${c.on ? 'checked' : ''}></td><td><select data-cut="${i}" data-ck="type"><option value="flat" ${c.type === 'flat' ? 'selected' : ''}>End mill</option><option value="vbit" ${c.type === 'vbit' ? 'selected' : ''}>V-bit / chamfer</option></select></td>
          <td><input type="number" step="any" data-cut="${i}" data-ck="dia" value="${c.dia}"></td><td>${c.type === 'vbit' ? `<input type="number" step="any" data-cut="${i}" data-ck="angle" value="${c.angle}">` : ''}</td><td>${c.type === 'vbit' ? `<input type="number" step="any" data-cut="${i}" data-ck="tipD" value="${c.tipD}">` : ''}</td>
          <td><input type="number" step="1" data-cut="${i}" data-ck="flutes" value="${c.flutes}"></td><td><input type="number" step="any" data-cut="${i}" data-ck="len" value="${c.len}"></td>
          <td><select data-cut="${i}" data-ck="cm"><option value="carbide" ${c.cm === 'carbide' ? 'selected' : ''}>Carbide</option><option value="hss" ${c.cm === 'hss' ? 'selected' : ''}>HSS</option></select></td>
          <td><input type="text" data-cut="${i}" data-ck="name" value="${esc(c.name)}"></td><td><button class="ghost" data-del="${i}" title="Remove">✕</button></td></tr>`).join('')}</table>
        <div style="margin-top:12px;display:flex;gap:8px"><button class="btn" data-add="flat">+ End mill</button><button class="btn" data-add="vbit">+ V-bit</button></div>`;
    } else {
      body = `<div class="grid"><div><h3 style="margin:8px 0">Put these settings on every PC</h3>
        <p class="small">Export a settings file, then ask IT to copy it to:</p><ul class="small" style="line-height:1.6"><li>Windows: <code>C:\\ProgramData\\CoreCAM\\settings.json</code></li><li>Mac: <code>/Library/Application Support/CoreCAM/settings.json</code></li></ul>
        <p class="small mute">When CoreCAM starts it uses that file if it is newer than the settings already on the PC. Both machines and the PIN are included.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" data-do="export">Export settings file…</button><button class="btn" data-do="import">Import settings file…</button></div></div>
        <div><h3 style="margin:8px 0">PIN</h3>${SET.pinSet ? '' : msg('warn', 'This PC still uses the standard PIN. Change it so students can\'t.')}
        <div class="row"><label>New PIN (4 to 12 digits)</label><input id="np1" type="password" inputmode="numeric" maxlength="12"></div><div class="row"><label>New PIN again</label><input id="np2" type="password" inputmode="numeric" maxlength="12"></div>
        <button class="btn" data-do="pin" style="margin-top:8px">Change PIN</button>
        <h3 style="margin:22px 0 8px">Start again</h3><p class="small mute">Put everything for the ${esc(MACHINES[T.mid].name)} back to how CoreCAM was supplied.</p><button class="btn" data-do="reset">Reset this machine to defaults…</button></div></div>`;
    }
    box.innerHTML = `<div class="th"><h2>Technician settings</h2><div class="seg">${Object.values(MACHINES).map(M => `<button data-m="${M.id}" class="${T.mid === M.id ? 'on' : ''}">${M.name}</button>`).join('')}</div><span class="sp"></span><span class="small mute">Changes are saved straight away</span><button class="btn pri" data-do="close">Done</button></div>
      <div class="tabs">${[['machine', 'Machine and defaults'], ['materials', 'Materials'], ['cutters', 'Cutters'], ['deploy', 'Deploy, PIN and reset']].map(([k, t]) => `<button data-t="${k}" class="${T.tab === k ? 'on' : ''}">${t}</button>`).join('')}</div><div class="tb">${body}</div>`;
  };
  const changed = (cutters) => { if (cutters) SET.machines[T.mid].cuttersEdited = true; SET.machines[T.mid] = normMachine(T.mid, SET.machines[T.mid]); saveSettings(); };
  box.addEventListener('change', e => {
    const t = e.target, ms = SET.machines[T.mid], d = t.dataset;
    if (d.k) { ms[d.k] = t.type === 'checkbox' ? t.checked : d.k === 'dial' || t.type === 'text' || t.tagName === 'SELECT' ? t.value : parseFloat(t.value); changed(); paint(); }
    if (d.mat) { ms.materials[d.mat][d.mk] = t.type === 'checkbox' ? t.checked : parseFloat(t.value); changed(); paint(); }
    if (d.cut !== undefined) { const c = ms.cutters[+d.cut]; c[d.ck] = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' || t.type === 'text' ? t.value : parseFloat(t.value); changed(true); paint(); }
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, ms = SET.machines[T.mid];
    if (d.m) { T.mid = d.m; paint(); }
    else if (d.t) { T.tab = d.t; paint(); }
    else if (d.del !== undefined) { ms.cutters.splice(+d.del, 1); changed(true); paint(); }
    else if (d.add) { ms.cutters.push({ id: 'c' + Date.now().toString(36), type: d.add, dia: d.add === 'vbit' ? 6 : 3, angle: 90, tipD: 0, flutes: 2, len: d.add === 'vbit' ? 6 : 12, cm: 'carbide', on: true, name: '' }); changed(true); paint(); }
    else if (d.do === 'photo') {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
      i.onchange = async () => { const f = i.files[0]; if (!f) return; try { ms.photo = await shrinkPhoto(f); changed(); paint(); toast('Photo saved.'); } catch (err) { toast('That picture could not be used. Try a JPEG or PNG photo.'); } };
      i.click();
    }
    else if (d.do === 'nophoto') { ms.photo = 'none'; changed(); paint(); }
    else if (d.do === 'stdphoto') { ms.photo = ''; changed(); paint(); }
    else if (d.do === 'close') { m.remove(); afterSettings(); }
    else if (d.do === 'export') { await saveFiles([{ filename: 'settings.json', data: exportSettings() }]); }
    else if (d.do === 'import') {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json';
      i.onchange = () => { const f = i.files[0]; if (!f) return; f.text().then(t => { try { importSettings(t); toast('Settings imported.'); paint(); } catch (err) { toast(err.message || 'That file could not be read.'); } }); };
      i.click();
    } else if (d.do === 'pin') {
      const a = box.querySelector('#np1').value, c = box.querySelector('#np2').value;
      if (!/^\d{4,12}$/.test(a)) toast('Use 4 to 12 digits.'); else if (a !== c) toast('The two PINs are different.'); else { setPin(a); toast('PIN changed.'); paint(); }
    } else if (d.do === 'reset') { if (await askBox(`Reset all settings for the ${esc(MACHINES[T.mid].name)} to the defaults?`, 'Reset')) { resetMachine(T.mid); paint(); toast('Reset to defaults.'); } }
  });
  paint();
}
const isMillId = id => MACHINES[id].kind === 'mill';
// make a photo small enough to keep in the settings (and the deployed settings file): 900 × 600 JPEG, cropped to fit
function shrinkPhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const W = 900, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H;
      const k = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src = url;
  });
}
// settings changed: re-check the student's job against them
function afterSettings() {
  if (S.mid) {
    if (S.material && !(MS().materials[S.material] || {}).on) S.material = null;
    if (S.doc) { const old = S.ops; rebuildShapes(); S.ops = {}; for (const s of S.shapes) if (old[s.id]) S.ops[s.id] = old[s.id]; }
    ensureOps(); invalidate();
    if (S.step > 3) S.step = 3;
  }
  render();
}

/* ================= start ================= */
(async function start() {
  $('#ver').textContent = 'v' + APP_VERSION;
  loadSettings();
  if (await applySiteSettings()) console.info('CoreCAM: deployed settings applied');
  if (isWinApp()) setInterval(() => fetch('/cc-ping', { cache: 'no-store' }).catch(() => {}), 20000);
  render();
})();
