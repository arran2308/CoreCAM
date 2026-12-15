/* ================= the guided steps ================= */
const panel = $('#panel');
const STEP_HINT = [
  'Choose the machine you will use.',
  'Open your DXF drawing and check its size.',
  'Choose your material and measure it.',
  'Check how each shape will be cut.',
  'These are the cutters you need, in order.',
  'Watch the job being cut. Check it does what you expect.',
  'Save the files and print your job sheet.'
];
function toast(t, ms = 2600) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), ms); }
const probList = (ps, keys) => ps.filter(p => !keys || keys.includes(p[1]) || keys.some(k => k.endsWith('*') && p[1].startsWith(k.slice(0, -1)))).map(p => msg(p[0], esc(p[2]))).join('');

function go(step) {
  step = Math.max(0, Math.min(STEPS.length - 1, step));
  if (step > S.step) for (let k = S.step; k < step; k++) if (blocking(k).length) { step = k; break; }
  if (step >= 4) compute();
  if (step >= 5 && (!S.results.length || S.err)) step = Math.min(step, 4);
  S.step = step; S.maxStep = Math.max(S.maxStep, step);
  if (step === 5) { P.t = 0; P.file = 'all'; setupPlayback(); }
  if (step !== 5) setPlay(false);
  V.key = ''; cam.key = '';
  render();
  panel.scrollTop = 0;
}
function render() {
  $('#main').classList.toggle('wide', S.step === 0);
  $('#mpill').textContent = S.mid ? MD().name : '';
  // step bar
  let h = '';
  STEPS.forEach((n, i) => {
    if (i) h += '<span class="bar"></span>';
    const can = i <= S.maxStep && S.mid;
    h += `<button data-step="${i}" class="${i === S.step ? 'on' : i < S.maxStep || (i <= S.maxStep && i !== S.step) ? 'done' : ''}" ${can ? '' : 'disabled'}><i>${i < S.step ? '✓' : i + 1}</i>${n}</button>`;
  });
  $('#steps').innerHTML = h;
  panel.innerHTML = [stepMachine, stepDrawing, stepMaterial, stepCuts, stepCutters, stepPreview, stepSave][S.step]();
  renderView();
  renderFoot();
}
function renderFoot() {
  const b = blocking(S.step);
  $('#back').style.visibility = S.step ? 'visible' : 'hidden';
  const nx = $('#next');
  nx.style.display = S.step === 0 || S.step === 6 ? 'none' : '';
  nx.disabled = !!b.length || (S.step === 4 && (!S.results.length || !!S.err));
  nx.textContent = S.step === 5 ? 'Looks right: save ›' : `Next: ${STEPS[S.step + 1]} ›`;
  const hint = $('#hint');
  hint.className = b.length ? 'bad' : '';
  hint.textContent = b.length ? b[0][2] : S.step === 1 && !S.shapes.length ? 'Open your DXF file to carry on.' : STEP_HINT[S.step];
}
// after a change that doesn't need the whole panel rebuilt (typing a number)
function refresh(parts) {
  for (const id of parts || []) { const el = document.getElementById(id); if (el) el.innerHTML = PARTS[id](); }
  renderView(); renderFoot();
}
const PARTS = {
  'p-need': () => needCard(),
  'p-probs': () => probList(problems(S.step).filter(p => p[1] !== 'nodoc' && (p[1] !== 'drawing' || S.step === 1))),
  'p-files': () => filesHTML()
};
function renderView() {
  const st = S.step;
  let top = '';
  if (st === 3) top = `<div class="legend">${CUT_ORDER.filter(k => S.shapes.some(s => S.ops[s.id] && S.ops[s.id].type === k)).map(k => `<span><b style="background:${CUTCOL[k]}"></b>${CUTS[k].name}</span>`).join('')}</div>`;
  if (st === 2 && S.material && clampPlan().pads.length) top = `<div class="legend"><span><b class="pad" ${clampPlan().jaws ? 'style="background:#5a6372"' : ''}></b>${clampPlan().jaws ? 'Vice jaws' : 'Clamp here'}</span><span><b style="background:#18202e"></b>Your part</span></div>`;
  if (st === 4 && S.results.length) top = `<div class="legend">${S.results.map(r => `<span><b style="background:${FILECOL[r.index % FILECOL.length]}"></b>File ${r.index + 1}: ${cutterName(r.cutter)}</span>`).join('')}</div>`;
  if (st === 5 && S.results.length) {
    top = `<div class="seg" id="vmode"><button data-v="3d" class="${V.mode === '3d' ? 'on' : ''}">3D</button><button data-v="2d" class="${V.mode === '2d' ? 'on' : ''}">From above</button></div>`;
    if (S.results.length > 1) top += `<div class="seg" id="vfile"><button data-f="all" class="${P.file === 'all' ? 'on' : ''}">All files</button>${S.results.map(r => `<button data-f="${r.index}" class="${P.file === String(r.index) ? 'on' : ''}">File ${r.index + 1}</button>`).join('')}</div>`;
  }
  $('#vtop').innerHTML = top;
  $('#play').classList.toggle('show', st === 5 && S.results.length > 0);
  $('#vhint').textContent = !S.shapes.length ? '' : st === 5 && V.mode === '3d' ? 'Drag to turn · Shift-drag to move · Scroll to zoom · Double-click to reset' : st === 3 ? 'Click a shape to choose its cut · Scroll to zoom · Double-click to reset' : 'Drag to move · Scroll to zoom · Double-click to reset';
  draw();
}

/* ---------- step 1: machine ---------- */
function stepMachine() {
  const card = id => {
    const M = MACHINES[id], ms = SET.machines[id], photo = machinePhoto(id);
    const mats = MATERIALS.filter(m => ms.materials[m.id] && ms.materials[m.id].on);
    return `<button class="choice mcard ${S.mid === id ? 'on' : ''}" data-act="machine" data-id="${id}">
      <div class="pic${photo ? ' photo' : ''}">${photo ? `<img src="${photo}" alt="${esc(M.name)}">` : machinePic[id]}</div>
      <div class="body"><div class="t">${M.name}</div><div class="role">${M.kind === 'mill' ? 'CNC milling machine' : 'CNC router'}</div>
        <dl class="spec"><dt>Materials</dt><dd><span class="chips">${mats.map(m => `<span>${m.name}</span>`).join('')}</span></dd>
        <dt>Maximum part size</dt><dd>${ms.bedX - 2 * ms.margin} × ${ms.bedY - 2 * ms.margin} mm</dd>
        <dt>Running the job</dt><dd>${M.kind === 'mill' ? 'From a USB stick in the DDCS Expert controller' : `With ${esc(ms.sender)} on the computer beside the machine`}</dd></dl>
        <span class="go">Use the ${M.kind === 'mill' ? 'DNC18' : 'Genmitsu'} ›</span></div></button>`;
  };
  return `<div class="welcome"><h2>Welcome to CoreCAM</h2><p class="lead">CoreCAM turns your drawing into the files a CNC machine needs to cut it. It guides you one step at a time: no experience needed.</p></div>
    <div class="q" style="margin-top:6px">Which machine are you using?</div>
    <div class="choices two">${card('genmitsu')}${card('dnc18')}</div>
    ${msg('info', 'Wood, plastics and thin aluminium go on the <b>Genmitsu</b>. Aluminium, brass and steel parts go on the <b>Warco DNC18</b>. If your job doesn\'t fit either, speak to a technician.')}
    <div class="flow"><span class="lbl">How it works</span>${STEPS.map((n, i) => `<span class="st"><i>${i + 1}</i>${n}</span>`).join('<span class="ar">›</span>')}</div>`;
}
const machinePhoto = id => { const p = SET.machines[id].photo; return p === 'none' ? '' : p || MACHINES[id].photo || ''; };
// a DXF opened from outside the page (Mac: Dock icon, Open With, File > Open)
let pendingDXF = null;
window.__ccOpen = (text, name) => {
  if (!S.mid) { pendingDXF = [text, name]; toast('Choose your machine, then your drawing will open.', 3500); return; }
  loadText(text, name); S.step = 1; render();
};
function chooseMachine(id) {
  if (pendingDXF) { const [t, n] = pendingDXF; pendingDXF = null; S.mid = id; SET.last = id; saveSettings(); S.hold = isMill() ? 'vice' : 'clamps'; loadText(t, n); go(1); return; }
  if (S.mid !== id) {
    S.mid = id; SET.last = id; saveSettings();
    if (S.material && !(MS().materials[S.material] || {}).on) S.material = null;
    S.hold = isMill() ? 'vice' : 'clamps';
    for (const k in S.ops) S.ops[k].cutter = null;
    if (S.doc) rebuildShapes();
    invalidate();
  }
  go(1);
}

/* ---------- step 2: drawing ---------- */
function stepDrawing() {
  let h = `<h2>Open your drawing</h2><p class="lead">Use a <b>DXF</b> file of the outline you want to cut, drawn to full size. Export it from your CAD program (Fusion, Onshape, SolidWorks, Inkscape, 2D Design and others can all save DXF).</p>`;
  if (!S.doc) {
    h += `<div class="drop" id="drop">${ICON.upload}<p><b>Drag your DXF file here</b></p><button class="btn pri" data-act="open">Choose DXF file…</button><p class="small mute" style="margin-top:12px">No drawing yet? Try a sample: <button class="linkb" data-act="sample" data-id="keyring">key ring</button> or <button class="linkb" data-act="sample" data-id="bracket">bracket</button></p></div>`;
    if (S.loadError) h += msg('error', `<b>That file could not be opened.</b> ${esc(S.loadError)} Check it is a DXF file (not DWG, SVG or PDF), then try saving it again from your CAD program.`);
    h += `<div class="card" style="margin-top:16px"><h3>Getting a good DXF</h3><ul class="small mute" style="padding-left:18px;margin:0;line-height:1.6"><li>Draw in <b>millimetres</b>, full size.</li><li>Only include the lines you want cut: no borders, title blocks or dimensions.</li><li>Outlines should be closed shapes (no gaps).</li><li>Text must be turned into outlines/curves first.</li></ul></div>`;
    return h;
  }
  const notes = (S.notes || []).map(n => msg(n.level === 'warn' ? 'warn' : 'info', esc(n.text))).join('');
  const sk = Object.entries(S.skipped || {}).filter(([k]) => k !== 'POINT');
  const skTxt = sk.length ? msg('warn', `Some things in the file can't be cut and were left out: ${sk.map(([k, n]) => `${n} × ${esc(k.toLowerCase())}`).join(', ')}.${sk.some(([k]) => /TEXT/.test(k)) ? ' <b>Text must be converted to outlines in your CAD program</b> before it can be cut.' : ''}`) : '';
  h += `<div class="card"><div class="field"><div style="flex:1"><div class="mute small">Drawing</div><div style="font-weight:650;font-size:16px;word-break:break-all">${esc(S.fileName)}.dxf</div></div><button class="btn" data-act="open">Change…</button></div></div>`;
  if (!S.shapes.length) return h + skTxt + `<div id="p-probs">${PARTS['p-probs']()}</div>`;
  h += `<div class="q"><span class="n">1</span>Is this the right size?</div>
    <div class="card"><dl class="facts"><dt>Width (X)</dt><dd>${fmt(S.size[0], 1)} mm</dd><dt>Height (Y)</dt><dd>${fmt(S.size[1], 1)} mm</dd><dt>Shapes</dt><dd>${S.shapes.length}</dd></dl>
    <p class="small mute" style="margin-top:12px">${S.unitFromFile ? `The file says it was drawn in <b>${{ mm: 'millimetres', cm: 'centimetres', in: 'inches' }[S.unit]}</b>.` : `The file doesn't say which units it uses. CoreCAM has assumed <b>${{ mm: 'millimetres', cm: 'centimetres', in: 'inches' }[S.unit]}</b>.`} If the size is wrong, choose the units it was drawn in:</p>
    <div class="seg" style="margin-top:4px">${['mm', 'cm', 'in'].map(u => `<button data-act="unit" data-id="${u}" class="${S.unit === u ? 'on' : ''}">${{ mm: 'Millimetres', cm: 'Centimetres', in: 'Inches' }[u]}</button>`).join('')}</div></div>
    <div class="q"><span class="n">2</span>Where will you set zero on the material?</div>
    <p class="small mute" style="margin-top:-2px">This is the point you will line the cutter up with on the machine. Corner is easiest.</p>
    <div class="choices two">
      <button class="choice col ${S.origin === 'bl' ? 'on' : ''}" data-act="origin" data-id="bl">${originPic('bl')}<div class="t">Front-left corner</div><div class="s">of the part (recommended)</div></button>
      <button class="choice col ${S.origin === 'center' ? 'on' : ''}" data-act="origin" data-id="center">${originPic('center')}<div class="t">Centre</div><div class="s">of the part</div></button></div>
    ${notes}${skTxt}<div id="p-probs">${PARTS['p-probs']()}</div>`;
  return h;
}
function openFile() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.dxf,.DXF'; i.onchange = () => i.files[0] && readFile(i.files[0]); i.click(); }
function readFile(f) {
  if (!/\.dxf$/i.test(f.name)) { S.doc = null; S.loadError = `"${f.name}" is not a .dxf file.`; render(); return; }
  if (f.size > 40e6) { S.doc = null; S.loadError = 'The file is too big (over 40 MB).'; render(); return; }
  const r = new FileReader(); r.onload = () => { loadText(String(r.result), f.name); render(); }; r.onerror = () => { S.loadError = 'The file could not be read.'; render(); }; r.readAsText(f);
}

/* ---------- step 3: material ---------- */
function needCard() {
  if (!S.material || !(S.thickness > 0)) return '';
  const [w, h] = stockSize();
  return `<div class="card" style="border-color:#bcd0f5;background:#f6f9ff"><h3>You need a piece of ${esc(mat().name.toLowerCase())}</h3><p style="font-size:20px;font-weight:700;margin:4px 0">at least ${fmt(w, 0)} × ${fmt(h, 0)} mm</p><p class="small mute" style="margin:0">${fmt(S.thickness, 2)} mm thick. It is held ${holdText()}.${S.hold === 'clamps' ? ' The extra width at the clamped ends keeps the cutter well away from the clamps.' : S.hold === 'vice' ? ' The extra width at the front and back keeps the cutter clear of the vice jaws and parallels.' : ''}</p></div>`;
}
function stepMaterial() {
  const mats = matsAvail(), m = S.material ? MATERIALS.find(x => x.id === S.material) : null;
  const holds = isMill() ? [['vice', 'Machine vice', 'Best for small parts. Use parallels underneath.'], ['clamps', 'Clamps', 'For larger plates, clamped to the table.']] : [['clamps', 'Clamps', 'Clamps hold the ends of the sheet.'], ['tape', 'Tape or screws', 'Double-sided tape, or screws in the waste.']];
  const common = { wood: [3, 6, 9, 12, 18], acrylic: [3, 5, 6, 10], hdpe: [3, 6, 10, 12], alu: [2, 3, 5, 6, 10], brass: [3, 5, 6, 10], steel: [3, 5, 6, 10] }[S.material] || [];
  return `<h2>Material</h2><p class="lead">What are you cutting it from? CoreCAM picks the right speeds for the material you choose.</p>
    <div class="q"><span class="n">1</span>Choose the material</div>
    <div class="choices two">${mats.map(x => `<button class="choice ${S.material === x.id ? 'on' : ''}" data-act="mat" data-id="${x.id}"><span class="swatch" style="background:linear-gradient(135deg,${x.col[0]},${x.col[1]})"></span><span><div class="t">${x.name}</div><div class="s">${x.sub}</div></span></button>`).join('')}</div>
    ${m ? msg('info', esc(m.note)) : ''}
    <div class="q"><span class="n">2</span>Measure how thick it is</div>
    <div class="card"><div class="field"><label class="num"><input id="thick" type="number" min="0.2" max="200" step="0.05" inputmode="decimal" value="${S.thickness || ''}" placeholder="e.g. 6"><span>mm</span></label>
      <span class="small mute">Use callipers. Sheets are rarely exactly the size printed on them.</span></div>
      ${common.length ? `<div class="small mute" style="margin-top:10px">Common sizes: ${common.map(t => `<button class="linkb" data-act="thick" data-id="${t}">${t}</button>`).join(' · ')}</div>` : ''}</div>
    <div class="q"><span class="n">3</span>How will it be held down?</div>
    <div class="choices two">${holds.map(([k, t, s]) => `<button class="choice col ${S.hold === k ? 'on' : ''}" data-act="hold" data-id="${k}">${holdPic(k)}<div class="t">${t}</div><div class="s">${s}</div></button>`).join('')}</div>
    <div id="p-need" style="margin-top:16px">${needCard()}</div><div id="p-probs">${PARTS['p-probs']()}</div>`;
}

/* ---------- step 4: cuts ---------- */
function stepCuts() {
  ensureOps();
  const groups = cutGroups();
  let h = `<h2>Cuts</h2><p class="lead">CoreCAM has guessed how to cut each shape: <b>outlines are cut out</b>, <b>shapes inside are cut as holes</b>, and single lines are engraved. Check each one and change any that are wrong. Click a shape in the picture to find it here.</p>`;
  for (const g of groups) {
    const o = S.ops[g.ids[0]], sel = S.sel !== null && g.ids.includes(S.sel), c = CUTS[o.type];
    h += `<div class="grp ${sel ? 'sel' : ''}" id="grp${g.i}"><div class="hd" data-act="selg" data-id="${g.i}"><span class="dot" style="background:${CUTCOL[o.type]}"></span><span class="nm">${esc(groupLabel(g))}</span><span class="tag">${c.name}</span></div>
      <div class="cutpick">${cutsFor(g.s).map(k => `<button data-act="cut" data-id="${g.i}" data-cut="${k}" class="${o.type === k ? 'on' : ''}" style="${o.type === k ? `background:${CUTCOL[k]};border-color:${CUTCOL[k]}` : ''}">${cutGlyph(k)}${CUTS[k].short}</button>`).join('')}</div>`;
    if (sel || groups.length <= 4) h += `<div class="tip">${cutPic(o.type)}<span>${c.tip}</span></div>`;
    if (c.depth) h += `<div class="opts"><span>Depth</span><label class="num sm"><input type="number" data-depth="${g.i}" min="0.05" step="0.1" value="${o.depth}"><span>mm</span></label>${o.type === 'vcarve' ? '<span class="small mute">deepest point; narrow parts stay shallower</span>' : o.type === 'engrave' ? '<span class="small mute">0.3 to 1 mm is usual</span>' : ''}</div>`;
    if (c.width) h += `<div class="opts"><span>Chamfer width</span><label class="num sm"><input type="number" data-width="${g.i}" min="0.1" step="0.1" value="${o.width}"><span>mm</span></label></div>`;
    h += `</div>`;
  }
  const outs = S.shapes.filter(s => S.ops[s.id].type === 'outside').length;
  if (!outs && S.shapes.some(s => s.closed)) h += msg('info', 'Nothing is set to <b>Cut out</b>, so the part will stay attached to the sheet. That is fine for signs and engraving.');
  if (outs) h += msg('info', `Cut-out parts are held by ${MS().tabCount} small <b>tabs</b> so they don't come loose at the end. Snap them out afterwards and file or sand the bumps flat.`);
  return h + `<div id="p-probs">${probList(problems(3).filter(p => p[1].startsWith('g') || p[1] === 'cuts'))}</div>`;
}
function selectShape(id) {
  S.sel = id; render();
  const g = groupOf(id), el = g && document.getElementById('grp' + g.i);
  if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- step 5: cutters ---------- */
function warnText(w) { const g = w.shape !== undefined && groupOf(w.shape); return g ? w.text.replace(/shape \d+/i, groupLabel(g)).replace(/^Shape \d+/, groupLabel(g)) : w.text; }
function filesHTML() {
  if (S.err) return msg('error', esc(S.err));
  if (!S.results.length) return '';
  const tot = totals(), ms = MS();
  let h = `<div class="total"><span>${S.results.length} cutter${S.results.length > 1 ? 's' : ''} · ${S.results.length} file${S.results.length > 1 ? 's' : ''}</span><span>Estimated machine time: ${fmtT(tot)}</span></div>`;
  for (const r of S.results) {
    const c = r.cutter, j = r.job, cuts = {}; for (const g of r.plan.groups) cuts[g.type] = (cuts[g.type] || 0) + 1;
    h += `<div class="card file"><div class="no">${r.index + 1}</div><div class="bit">${cutterPic(c, 70)}</div><div class="info"><div class="t">${esc(cutterDesc(c))}</div>${c.name ? `<div class="small mute">${esc(c.name)}</div>` : ''}
      <div class="for">For: ${Object.entries(cuts).map(([k, n]) => `${n} × ${CUTS[k].name.toLowerCase()}`).join(', ')}</div>
      <div class="kv"><div class="speed"><span>${ms.spindleControl ? 'Spindle speed (set by the file)' : 'Set the router speed dial to'}</span><b>${speedText(S.mid, j.f)}</b></div>
      <div><span>Feed</span><b>${j.feed} mm/min</b></div><div><span>Depth per pass</span><b>${j.stepdown} mm</b></div><div><span>Time</span><b>${fmtT(r.out.minutes)}</b></div><div><span>File</span><b style="font-size:12px;word-break:break-all">${esc(fileName(r))}</b></div></div></div></div>`;
  }
  return h;
}
function stepCutters() {
  compute();
  const ws = [...new Set((S.warnings || []).map(warnText))];
  let h = `<h2>Cutters</h2><p class="lead">These are the cutters for your job${S.results.length > 1 ? `, <b>in the order you will use them</b>. Each cutter has its own file` : ''}. Collect them before you go to the machine.</p><div id="p-files">${filesHTML()}</div>`;
  h += ws.map(t => msg('warn', esc(t))).join('');
  h += `<div id="p-probs">${probList(problems(4).filter(p => p[1] !== 'plan'))}</div>`;
  // optional: change the cutter for a group
  const pick = autoCutters(), rows = cutGroups().filter(g => S.ops[g.ids[0]].type !== 'none');
  h += `<details class="more" ${rows.some(g => S.ops[g.ids[0]].cutter) ? 'open' : ''}><summary>Use a different cutter (optional)</summary><p class="small mute">CoreCAM uses as few cutters as it can. Only change these if a technician tells you to.</p>`;
  for (const g of rows) {
    const o = S.ops[g.ids[0]], opts = lib().filter(c => cutterSuits(c, o.type));
    h += `<div class="chg"><span><span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${CUTCOL[o.type]}"></span> ${esc(groupLabel(g))} <span class="mute small">(${CUTS[o.type].name.toLowerCase()})</span></span>
      <select data-cutter="${g.i}"><option value="">Automatic${pick[g.s.id] ? ': ' + esc(cutterName(cutterById(pick[g.s.id]))) : ''}</option>${opts.map(c => `<option value="${c.id}" ${o.cutter === c.id ? 'selected' : ''}>${esc(cutterName(c))}${c.type === 'flat' ? ` (${fmt(c.len, 0)} mm long)` : ''}</option>`).join('')}</select></div>`;
  }
  return h + '</details>';
}

/* ---------- step 6: preview ---------- */
function stepPreview() {
  const tot = totals();
  return `<h2>Preview</h2><p class="lead">Press <b>play</b> to watch your job being cut. This is your chance to spot mistakes before you use the machine.</p>
    <div class="card"><h3>Check that:</h3><ul class="small" style="padding-left:18px;margin:6px 0 0;line-height:1.7">
      <li>every shape you want is cut, and nothing else;</li><li>holes and cut-outs go all the way through;</li><li>pockets and engraving are on the right shapes;</li>${throughCuts() ? '<li>the part is still held by small tabs at the end;</li>' : ''}<li>the cutter never goes near the ${S.hold === 'vice' ? 'vice jaws' : S.hold === 'clamps' ? 'orange clamps' : 'screws or tape'}.</li></ul></div>
    <div class="card"><dl class="facts">${S.results.map(r => `<dt>File ${r.index + 1}</dt><dd>${esc(cutterName(r.cutter))} · ${fmtT(r.out.minutes)}</dd>`).join('')}<dt>Total</dt><dd>${fmtT(tot)} on the machine (estimated)</dd></dl>
    <p class="small mute" style="margin:10px 0 0">Allow extra time for setting up and changing cutters.</p></div>
    ${msg('info', 'Something wrong? Go <b>Back</b> to change the cuts, or fix your drawing and open it again.')}`;
}

/* ---------- step 7: save and run ---------- */
function runSteps() {
  const ms = MS(), mill = isMill(), n = S.results.length, r0 = S.results[0], m = mat();
  const [w, h] = stockSize(), many = n > 1;
  const zeroXY = S.origin === 'center' ? 'the <b>centre</b> of where the part will be' : 'the <b>front-left corner</b> of the part (the cut starts ' + fmt(-clampPlan().rect[0], 0) + ' mm in from the left edge and ' + fmt(-clampPlan().rect[1], 0) + ' mm in from the front edge of the material)';
  const L = [];
  if (!mill) {
    L.push(`Put on safety glasses. Check the dust extraction is on and working.`);
    L.push(`Fix the ${esc(m.name.toLowerCase())} (at least ${fmt(w, 0)} × ${fmt(h, 0)} mm) square to the bed ${holdText()}${throughCuts() ? ', on a spoil board so the cutter doesn\'t cut into the bed' : ''}. Check nothing will be in the cutter's way.`);
    L.push(`Fit cutter 1, the <b>${esc(cutterDesc(r0.cutter))}</b>, in the router. Tighten the collet nut with both spanners.`);
    L.push(`Switch on the machine and open <b>${esc(ms.sender)}</b>. Connect, then <b>Home</b> the machine.`);
    L.push(`Jog the cutter to ${zeroXY}, then click <b>Zero XY</b>.`);
    L.push(`Set Z zero on the top of the material: use the Z probe (touch plate) under the cutter, or lower the cutter until it just grips a sheet of paper, then click <b>Zero Z</b>. Raise the cutter 10 mm.`);
    L.push(`Open file 1 (<code>${esc(fileName(r0))}</code>) and check the picture matches your part.`);
    L.push(`Turn the router speed dial to <b>${speedText(S.mid, r0.job.f)}</b>, close the guard / enclosure and switch the router on.`);
    L.push(`Click <b>Send</b>. Stay with the machine the whole time, with your hand near the stop button. If anything looks or sounds wrong, stop it.`);
    if (many) L.push(`When a file finishes, switch the router off and wait for it to stop. Fit the next cutter, set <b>Z zero only</b> again (<b>do not</b> change X/Y zero), set the dial for that file, open the file and send it. Repeat for every file in the list.`);
    L.push(`When it's done, switch the router off, vacuum the dust, then remove the material.${throughCuts() ? ' Snap the part out of the sheet and sand or file the tabs flat.' : ''}`);
  } else {
    L.push(`Put on safety glasses and tie back long hair and loose clothing. No gloves near the spinning cutter.`);
    L.push(`Put the USB stick with your files into the DDCS controller.`);
    L.push(S.hold === 'vice' ? `Clamp the ${esc(m.name.toLowerCase())} (at least ${fmt(w, 0)} × ${fmt(h, 0)} mm) in the vice${throughCuts() ? ` on parallels, with a gap under every through-cut (it goes ${fmt(ms.through, 1)} mm below the material)` : ''}. Tap it down and tighten.` : `Clamp the ${esc(m.name.toLowerCase())} (at least ${fmt(w, 0)} × ${fmt(h, 0)} mm) to the table at the orange clamp positions, on a sacrificial plate or parallels${throughCuts() ? ` (through-cuts go ${fmt(ms.through, 1)} mm below the material)` : ''}.`);
    L.push(`Fit cutter 1, the <b>${esc(cutterDesc(r0.cutter))}</b>, in the spindle.`);
    L.push(`Release the emergency stop and switch on. <b>Home</b> the machine (F4 Go Home, then F6 All Go Home).`);
    L.push(`Use the edge finder to find ${zeroXY}. In Coord Set (G54), <b>Clear X</b> and <b>Clear Y</b>.`);
    L.push(`Touch the cutter onto the top of the material (use a slip of paper), then <b>Clear Z</b>. Raise Z.`);
    L.push(`Load file 1 (<code>${esc(fileName(r0))}</code>) from the USB stick with <b>Load NC</b> and check the picture.`);
    L.push(`Close the guard. Press <b>Start</b>. The spindle starts by itself at ${speedText(S.mid, r0.job.f)}. Stay with the machine with your hand near the stop button.`);
    if (many) L.push(`When a file finishes and the spindle has stopped, fit the next cutter, set <b>Z zero only</b> again (<b>do not</b> change X/Y), then load and start the next file. Repeat for every file.`);
    L.push(`When finished, stop the spindle, clear chips with a brush (never your hands), remove the part and file off sharp edges.`);
  }
  return L;
}
function stepSave() {
  compute();
  const mill = isMill(), names = S.results.map(fileName);
  return `<h2>Save and run</h2><p class="lead">Nearly there. Save your files${mill ? ' onto a USB stick' : ''}, print the job sheet, then take them to the ${esc(MD().name)}.</p>
    <div class="card"><h3>1. Save your ${names.length > 1 ? names.length + ' files' : 'file'}</h3><ol class="files">${names.map(n => `<li>${esc(n)}</li>`).join('')}</ol>
      <p class="small mute">${mill ? 'Choose your USB stick as the place to save them.' : `Save them somewhere you can open them on the computer next to the machine (for example your user area or a USB stick).`} The number in each name is the order to run them in.</p>
      <button class="btn pri big" data-act="save">Save files…</button><div id="saved"></div></div>
    <div class="card"><h3>2. Print your job sheet</h3><p class="small mute">It lists the cutters, speeds and every step at the machine, with space for a technician to sign it off.</p><button class="btn" data-act="print">Print job sheet…</button></div>
    <div class="card"><h3>3. At the machine</h3><ol style="padding-left:20px;margin:8px 0 0;line-height:1.5;font-size:14px">${runSteps().map(s => `<li style="margin-bottom:6px">${s}</li>`).join('')}</ol></div>
    ${msg('warn', '<b>Always have a technician check your setup</b> before you start the machine for the first time.')}
    <div style="text-align:center;margin-top:16px"><button class="btn" data-act="newjob">Start a new job</button></div>`;
}

/* ---------- saving files ---------- */
async function saveFiles(list, label) {
  // Mac app: native save panel
  if (nativeBridge()) {
    try { const r = await nativeCall({ action: 'saveMany', files: list }); if (r === 'cancel') return null; if (r && r !== 'error') return String(r); } catch (e) { /* fall through */ }
  }
  // Windows app: the launcher shows a Windows folder chooser (works with USB sticks)
  if (isWinApp() && window.__ccToken) {
    try {
      const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CC-Token': window.__ccToken }, body: JSON.stringify({ files: list }) });
      const j = await r.json(); if (j.cancel) return null; if (j.ok) return j.folder; if (j.error) throw new Error(j.error);
    } catch (e) { console.warn(e); }
  }
  if (window.showDirectoryPicker) {
    try {
      const dir = await window.showDirectoryPicker({ id: 'corecam', mode: 'readwrite', startIn: 'documents' });
      for (const f of list) { const fh = await dir.getFileHandle(f.filename, { create: true }); const w = await fh.createWritable(); await w.write(f.data); await w.close(); }
      return dir.name;
    } catch (e) { if (e && e.name === 'AbortError') return null; console.warn(e); }
  }
  for (const f of list) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.data], { type: 'text/plain' })); a.download = f.filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    await new Promise(r => setTimeout(r, 350));
  }
  return 'your Downloads folder';
}
async function doSave() {
  compute();
  const where = await saveFiles(fileList());
  if (!where) return;
  const el = $('#saved'); if (el) el.innerHTML = msg('good', `Saved ${S.results.length} file${S.results.length > 1 ? 's' : ''} to <b>${esc(where)}</b>.`);
}

/* ---------- job sheet ---------- */
function stockSVG() {
  const cp = clampPlan(), r = cp.rect, W = r[2] - r[0], H = r[3] - r[1], k = Math.min(300 / W, 190 / H), [ox, oy] = partOff();
  const X = x => (x - r[0]) * k + 30, Y = y => (r[3] - y) * k + 12;
  let s = `<svg viewBox="0 0 ${W * k + 60} ${H * k + 44}" width="${W * k + 60}" height="${H * k + 44}" style="max-width:100%;font-family:inherit"><rect x="${X(r[0])}" y="${Y(r[3])}" width="${W * k}" height="${H * k}" fill="#f3ecdd" stroke="#555"/>`;
  if (cp.jaws) s += `<rect x="${X(r[0])}" y="${Y(r[3]) - 6}" width="${W * k}" height="6" fill="#8a93a3"/><rect x="${X(r[0])}" y="${Y(r[1])}" width="${W * k}" height="6" fill="#8a93a3"/>`;
  else for (const p of cp.pads) s += `<rect x="${X(p[0])}" y="${Y(p[3])}" width="${(p[2] - p[0]) * k}" height="${(p[3] - p[1]) * k}" fill="#f59e0b" stroke="#a35b00"/>`;
  for (const sh of S.shapes) { const o = S.ops[sh.id]; if (o.type === 'none') continue; s += `<path d="${sh.pts.map((q, i) => (i ? 'L' : 'M') + X(q[0] + ox).toFixed(1) + ' ' + Y(q[1] + oy).toFixed(1)).join('')}${sh.closed ? 'Z' : ''}" fill="none" stroke="${CUTCOL[o.type]}" stroke-width="1.2"/>`; }
  s += `<circle cx="${X(0)}" cy="${Y(0)}" r="5" fill="#fff" stroke="#000" stroke-width="1.6"/><circle cx="${X(0)}" cy="${Y(0)}" r="1.6"/><text x="${X(0) + 8}" y="${Y(0) + 14}" font-size="10" font-weight="700">ZERO</text>`;
  s += `<text x="${X(r[0]) + W * k / 2}" y="${H * k + 38}" font-size="11" text-anchor="middle">${fmt(W, 0)} mm</text><text x="14" y="${Y(r[3]) + H * k / 2}" font-size="11" text-anchor="middle" transform="rotate(-90 14 ${Y(r[3]) + H * k / 2})">${fmt(H, 0)} mm</text><text x="${X(r[0]) + W * k / 2}" y="${H * k + 25}" font-size="9" text-anchor="middle" fill="#666">front of the machine${cp.jaws ? ' (grey: vice jaws)' : ''}</text></svg>`;
  return s;
}
function sheetHTML() {
  const m = mat(), [w, h] = stockSize(), ms = MS(), d = new Date();
  const rows = S.results.map(r => `<tr><td><b>${r.index + 1}</b></td><td>${esc(cutterDesc(r.cutter))}${r.cutter.name ? `<br><small>${esc(r.cutter.name)}</small>` : ''}</td><td class="speedcell">${speedText(S.mid, r.job.f)}</td><td>${r.job.feed} mm/min</td><td>${fmtT(r.out.minutes)}</td><td style="font-family:monospace;font-size:9pt">${esc(fileName(r))}</td></tr>`).join('');
  return `<div class="js"><div style="display:flex;justify-content:space-between;align-items:flex-end"><div><h1>Job sheet: ${esc(S.fileName)}</h1><div>${esc(MD().name)} · made with CoreCAM ${APP_VERSION} on ${d.toLocaleDateString('en-GB')}</div></div><div style="text-align:right">Name: ______________________<br><br>Group: ______________________</div></div>
    <div class="two" style="margin-top:5mm"><div><h2 style="margin-top:0">The job</h2><table>
      <tr><th>Material</th><td>${esc(m.name)}, <b>${fmt(S.thickness, 2)} mm</b> thick</td></tr><tr><th>Piece needed</th><td>at least <b>${fmt(w, 0)} × ${fmt(h, 0)} mm</b></td></tr>
      <tr><th>Part size</th><td>${fmt(S.size[0], 1)} × ${fmt(S.size[1], 1)} mm</td></tr><tr><th>Zero (X0 Y0)</th><td>${esc(originText())}</td></tr><tr><th>Z zero</th><td>top of the material</td></tr>
      <tr><th>Held by</th><td>${holdText()}</td></tr><tr><th>Machine time</th><td>${fmtT(totals())} (estimated)</td></tr></table></div>
      <div><h2 style="margin-top:0">Layout (from above)</h2>${stockSVG()}</div></div>
    <h2>Cutters and files, in order</h2><table><tr><th>#</th><th>Cutter</th><th>${ms.spindleControl ? 'Spindle' : 'Router dial'}</th><th>Feed</th><th>Time</th><th>File</th></tr>${rows}</table>
    <h2>At the machine</h2><ol>${runSteps().map(s => `<li>${s}</li>`).join('')}</ol>
    <h2>Checked</h2><div class="boxes"><div>Setup checked by (technician)</div><div>Date</div><div>Finished part OK</div></div></div>`;
}
function printSheet() {
  compute();
  $('#sheet').innerHTML = sheetHTML();
  if (nativeBridge()) { nativeCall({ action: 'print' }).catch(() => window.print()); return; }
  window.print();
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const st = e.target.closest('[data-step]'); if (st && !st.disabled) { go(+st.dataset.step); return; }
  const b = e.target.closest('[data-act]'); if (!b || !panel.contains(b)) return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'machine': chooseMachine(id); break;
    case 'open': openFile(); break;
    case 'sample': loadText(SAMPLES[id], id === 'keyring' ? 'key-ring-sample' : 'bracket-sample'); render(); break;
    case 'unit': setUnit(id); render(); break;
    case 'origin': S.origin = id; invalidate(); render(); break;
    case 'mat': S.material = id; invalidate(); render(); break;
    case 'thick': S.thickness = +id; invalidate(); render(); break;
    case 'hold': S.hold = id; invalidate(); render(); break;
    case 'selg': { const g = cutGroups()[+id]; S.sel = S.sel !== null && g.ids.includes(S.sel) ? null : g.ids[0]; render(); break; }
    case 'cut': { const g = cutGroups()[+id]; setGroupCut(g, b.dataset.cut); S.sel = g.ids[0]; render(); break; }
    case 'save': doSave(); break;
    case 'print': printSheet(); break;
    case 'newjob': newJob(); break;
  }
});
panel.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'thick') { const v = parseFloat(t.value); S.thickness = v > 0 && v <= 200 ? v : null; invalidate(); refresh(['p-need', 'p-probs']); }
});
panel.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.depth !== undefined || d.width !== undefined) {
    const g = cutGroups()[+(d.depth ?? d.width)], v = parseFloat(t.value);
    for (const id of g.ids) S.ops[id][d.depth !== undefined ? 'depth' : 'width'] = v > 0 ? Math.min(v, 200) : 0;
    invalidate(); render();
  }
  if (d.cutter !== undefined) { const g = cutGroups()[+d.cutter]; for (const id of g.ids) S.ops[id].cutter = t.value || null; invalidate(); render(); }
});
$('#vtop').addEventListener('click', e => {
  const v = e.target.closest('[data-v]'); if (v) { V.mode = v.dataset.v; V.key = ''; renderView(); return; }
  const f = e.target.closest('[data-f]'); if (f) { P.file = f.dataset.f; P.t = 0; buildSim(); setPlay(false); renderView(); }
});
$('#next').onclick = () => go(S.step + 1);
$('#back').onclick = () => go(S.step - 1);
// drag and drop a DXF anywhere
window.addEventListener('dragover', e => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.add('over'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) { const d = $('#drop'); if (d) d.classList.remove('over'); } });
window.addEventListener('drop', e => {
  e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return;
  if (!S.mid) { toast('Choose your machine first.'); return; }
  readFile(f); if (S.step !== 1) { S.step = 1; }
});
window.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea') || document.querySelector('.modal')) return;
  if (S.step === 5 && e.key === ' ') { e.preventDefault(); setPlay(!P.playing); }
});
