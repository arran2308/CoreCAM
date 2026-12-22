/* Ties the steps together: what is on screen, what a click does, when a step can be left. */
let shownStep = -1, waitingFile = null;
function refresh() {
  if (J.step >= 3 && J.shapes.length) requestPlan();
  const st = J.step, stop = stopsAt(st), waiting = st >= 3 && !J.plan && !stop;
  document.body.dataset.step = st;
  show($('#steps'), STEPS.map((n, i) => `<li><button data-do="step" data-id="${i}"${i === st ? ' aria-current="step"' : ''}${J.machine && i <= J.reached ? '' : ' disabled'} class="${i < st ? 'done' : ''}">${n}</button></li>`).join(''));
  $('#rail').style.setProperty('--at', st);
  $('#with').textContent = J.machine ? kind().name : '';
  show($('#content'), StepViews[st]());
  $('#panel footer').hidden = !st;
  const next = $('#next'); next.hidden = st === 6; next.disabled = !!stop || waiting; next.textContent = st < 6 ? `Next: ${STEPS[st + 1].toLowerCase()}` : '';
  $('#hint').textContent = stop ? stop.text : waiting ? 'Working out the toolpaths' : '';
  $('#newjob').hidden = !J.doc;
  const deep = st >= 5, canPlay = deep && J.plan && J.plan.files.length > 0;
  const flat3d = !canPlay || !Scene.start(); $('#scene').hidden = flat3d; $('#bed').hidden = !flat3d; $('#player').hidden = !(canPlay && st === 5);
  if (canPlay && !Player.ready) Player.load();
  if (canPlay) playerTools();
  if (shownStep !== st) { $('#content').scrollTop = 0; if (shownStep >= 0) scrollTo(0, 0); shownStep = st; if (st !== 5) Player.stop(); if (st === 6 && canPlay) Player.scrub(1); if (st === 5 && canPlay) Player.seek(0); Bed.fit(); if (st) { const h = $('#content h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } } }
  Bed.draw(); Scene.draw();
}
function playerTools() {
  show($('#tools'), `<div class="switch">${[['material', 'Material'], ['path', 'Toolpath']].map(([k, t]) => `<button data-do="mode" data-id="${k}" aria-pressed="${Scene.mode === k}">${t}</button>`).join('')}</div>${J.plan.files.length > 1 ? `<div class="switch"><button data-do="playfile" data-id="all" aria-pressed="${Player.which === 'all'}">Whole job</button>${J.plan.files.map(f => `<button data-do="playfile" data-id="${f.index}" aria-pressed="${Player.which === f.index}">File ${f.index + 1}</button>`).join('')}</div>` : ''}<div class="switch"><button data-do="view" data-id="above">From above</button><button data-do="view" data-id="front">Reset view</button></div>`);
  show($('#speeds'), Player.SPEEDS.map(v => `<button data-do="speed" data-id="${v}" aria-pressed="${Player.speed === v}">${v === 1 ? 'Real speed' : v + '×'}</button>`).join(''));
}
function goTo(step) {
  step = Math.max(J.machine ? 1 : 0, Math.min(6, step)); if (step > J.step) for (let k = J.step; k < step; k++) if (stopsAt(k)) { step = k; break; }
  if (step > 4 && !(J.plan && J.plan.files.length)) step = Math.min(step, 4);
  J.step = step; J.reached = Math.max(J.reached, step); refresh();
}
function useMachine(id) {
  if (J.machine !== id) { J.machine = id; J.hold = kind().holds[0]; if (J.material && !materialsFor(id).some(m => m.id === J.material)) J.material = null; J.reached = Math.min(J.reached, 1); if (J.doc) settleCuts(); }
  if (waitingFile) { openDrawing(...waitingFile); waitingFile = null; }
  J.step = 1; J.reached = Math.max(1, J.reached); refresh();
}
function settingsChanged() { if (J.machine) { if (J.material && !materialsFor(J.machine).some(m => m.id === J.material)) { J.material = null; J.step = Math.min(J.step, 2); } settleCuts(); if (J.step > 3) J.step = 3; J.reached = Math.min(J.reached, Math.max(J.step, 3)); } refresh(); }
function readFile(f) {
  if (!/\.dxf$/i.test(f.name)) { Object.assign(J, freshJob(), { name: f.name, readError: 'It is not a DXF file. Export the drawing as a DXF and try again.' }); J.step = 1; refresh(); return; }
  f.text().then(t => { openDrawing(t, f.name); J.step = 1; refresh(); }, () => { Object.assign(J, freshJob(), { name: f.name, readError: 'The file could not be read.' }); refresh(); });
}
window.__ccOpen = (text, name) => { if (!J.machine) { waitingFile = [text, name]; toast('Choose the machine first. Your drawing will then open.'); } else { openDrawing(text, name); J.step = 1; refresh(); } }; // Mac app

const ACTIONS = {
  machine: d => useMachine(d.id), step: d => goTo(+d.id), next: () => goTo(J.step + 1), back: () => { J.step = J.step === 1 ? 0 : J.step - 1; refresh(); },
  open: () => chooseFile('.dxf', readFile), sample: d => { openDrawing(SAMPLES[d.id], d.id === 'keyring' ? 'Key ring' : 'Bracket'); refresh(); },
  unit: d => { J.unit = d.id; measure(); refresh(); }, turn: () => { J.turned = !J.turned; measure(); refresh(); }, zero: d => { J.zero = d.id; Bed.fit(); refresh(); },
  material: d => { J.material = d.id; settleCuts(); refresh(); }, thickness: d => { J.thickness = +d.id; settleCuts(); refresh(); }, hold: d => { J.hold = d.id; refresh(); },
  group: d => { const i = +d.id; J.selected = J.selected === i && !d.reveal ? null : i; refresh(); if (d.reveal) { const el = $(`[data-key="g${i}"]`); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } },
  cut: d => { const g = groups()[J.selected], c = cutOf(g); if (c.type !== d.id) setCut(g, { type: d.id, own: true, depth: 0, ownDepth: false, chamfer: 0, cutter: null }); else setCut(g, { own: true }); refresh(); },
  mode: d => { Scene.mode = d.id; refresh(); }, view: d => Scene.view(d.id), play: () => Player.toggle(), end: () => Player.scrub(1), speed: d => { Player.setSpeed(+d.id); refresh(); }, playfile: d => { Player.load(d.id === 'all' ? 'all' : +d.id); refresh(); },
  save: async () => { const files = J.plan.files.map(f => ({ filename: fileName(f), data: f.gcode })); try { const where = await Platform.save(files); if (where) J.saved = { where }; } catch (e) { J.saved = { error: e.message }; } refresh(); },
  print: () => { $('#sheet').innerHTML = sheetPage(); Platform.print(); },
  newjob: async () => { if (J.step > 1 && !(await confirmBox('Start a new job? This one will be cleared.', 'Start a new job'))) return; Object.assign(J, freshJob(), { step: J.machine ? 1 : 0, reached: 1, plan: null, saved: null }); planKey = ''; planId++; refresh(); },
  settings: () => Workshop.ask()
};
const act = (name, data) => ACTIONS[name] && ACTIONS[name](data || {});
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) act(b.dataset.do, b.dataset); });
const readNumber = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.min(n, 300) : 0; };
let typing = 0;
$('#content').addEventListener('input', e => {
  const d = e.target.dataset, v = e.target.value;
  if (d.set === 'thickness') { J.thickness = readNumber(v) || null; settleCuts(); refresh(); }
  if (d.set === 'depth' || d.set === 'chamferwidth') { const g = groups()[+d.id], n = readNumber(v); setCut(g, d.set === 'depth' ? { depth: n, ownDepth: true, own: true } : { chamfer: n || 0.01 }); clearTimeout(typing); typing = setTimeout(refresh, 250); }
});
$('#content').addEventListener('change', e => {
  const d = e.target.dataset; if (!d.set) return; const g = groups()[+d.id];
  if (d.set === 'chamfer') setCut(g, { chamfer: e.target.checked ? 1 : 0 }); else if (d.set === 'cutter') setCut(g, { cutter: e.target.value || null }); else return;
  refresh();
});
$('#scrub').addEventListener('input', e => Player.scrub(e.target.value / 2000));
document.addEventListener('keydown', e => { if (J.step === 5 && e.key === ' ' && !e.target.closest('input[type=text], select, button, dialog, summary')) { e.preventDefault(); Player.toggle(); } });
for (const t of ['dragover', 'dragleave', 'drop']) window.addEventListener(t, e => { e.preventDefault(); document.body.classList.toggle('dropping', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) { if (J.machine) readFile(e.dataTransfer.files[0]); else toast('Choose the machine first.'); } });
new ResizeObserver(() => { Bed.draw(); Scene.draw(); }).observe($('#stage'));

(async () => {
  Settings.load(); $('#version').textContent = APP_VERSION; Platform.stayAwake();
  await Settings.applyDeployed(); refresh(); document.fonts.ready.then(() => Bed.draw());
})();
