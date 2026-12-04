/* ================= GUIDED HELP ================= */
Object.assign(DEFAULT_SETTINGS, { guideOn: false, guideAsk: true });
if (settings.guideOn === undefined) settings.guideOn = false;
if (settings.guideAsk === undefined) settings.guideAsk = true;
MC.flags = MC.flags || {};
const GD = { section: null, i: 0, hidden: {}, steps: [] };
const curJobTool = () => (MC.progMeta && MC.progMeta.tool) || (S.results[0] ? tLabel(S.results[0].tool) + ' ' + toolDesc(S.results[0].tool) : S.tools[0] ? toolDesc(S.tools[0]) : 'the bit for this job');
const curRpm = () => (MC.progMeta && MC.progMeta.rpm) || (S.results[0] && S.results[0].job.rpm) || 0;

const GUIDES = {
  import: () => [
    { t: '#drop', h: 'Open your drawing', b: 'Export your part from your CAD program as a <b>DXF</b> file, then drag it onto this box or press <b>Choose file</b>. No drawing yet? <b>Load a sample part</b> to practise.', done: () => S.shapes.length > 0 },
    { t: '[data-unit]', h: 'Check the size', b: 'Make sure the size matches your drawing. If it is 25 times too small or too big, pick the units it was drawn in.', when: () => S.shapes.length > 0 },
    { t: '.origin', h: 'Choose the origin', b: 'X0 Y0 is the point you will zero the machine on. <b>Bottom-left</b> is easiest: it is the front-left corner of the part. <b>Centre</b> is handy when you want the part in the middle of a blank.', when: () => S.shapes.length > 0 },
    { t: '#next', h: 'Next: material', b: 'Press <b>Next</b> when the drawing looks right.', when: () => S.shapes.length > 0 }
  ],
  material: () => [
    { t: '.cards', h: 'Choose the material', b: 'This sets safe starting speeds. Read the note under the cards: aluminium and acrylic each need extra care.' },
    { t: '#thick', h: 'Measure the thickness', b: `Measure your actual sheet with callipers and type the value. The app adds ${fmt(settings.through, 1)} mm so parts cut cleanly through.` },
    { t: '.hold', h: 'Holding it down', b: 'The orange blocks show where to put the clamps. <b>Best fit</b> chooses the sides that need the least material. Choose <b>Tape or screws</b> for small or thin parts.' },
    { t: 'table.kv', h: 'How much material you need', b: `Your piece of material must be at least this big. It leaves a ${fmt(border(), 0)} mm border round the part for clamping and for the bit.` }
  ],
  tools: () => [
    { t: '.ttabs', h: 'Your tools', b: 'Most jobs need one tool. Use <b>+ Add tool</b> only if the drawing has holes smaller than your main bit, or you want to engrave with a V-bit.' },
    { t: '.cards', h: 'Tool type', b: 'Pick the type of bit you will fit: flat end mill for most cuts, V-bit for engraving, chamfer bit for bevelled edges.' },
    { t: '#dia', h: 'Enter the bit size', b: 'Read the diameter, flutes and cutting length from the bit or its packaging. The drawing updates as you type.' },
    { t: '.doc', h: 'Depth per pass', b: 'How deep each pass cuts. The recommended value is cautious. Only go deeper if a technician agrees.' }
  ],
  operations: () => [
    { t: '.clist', h: 'How each shape is cut', b: 'Each row is a shape, or a set of matching shapes. The colour matches the drawing. Click a row to highlight it.' },
    { t: '[data-gop]', h: 'Choose the cut', b: '<b>Cut out (outside)</b> cuts parts free, <b>Cut hole (inside)</b> cuts holes, <b>Pocket</b> clears an area to a depth, <b>Engrave</b> follows the line.' },
    { t: '.opts', h: 'Finishing and tabs', b: 'Tick <b>Finishing pass</b> for cleaner, more accurate edges. Keep <b>Holding tabs</b> on so parts do not break free while cutting.' }
  ],
  simulate: () => [
    { t: '#play', h: 'Play the simulation', b: 'Watch every pass. Check holes, pockets and cut-outs all happen where you expect.' },
    { t: '#vmode', h: 'Look around', b: 'Drag to orbit, scroll to zoom. Press <b>Material</b> to see the stock being cut away.' },
    { t: '.time', h: 'Running time', b: 'This is how long the machine will be cutting. Make sure you can stay with the machine for the whole time.' },
    isDDCS() ? { t: '#next', h: 'Save it', b: `Press <b>Save for USB stick</b>. After saving, CoreCAM shows how to run the files on the ${esc(prof().label)}. <b>How to run this</b> shows the same steps again.` }
      : { t: '#next', h: 'Run it', b: 'Press <b>Run on machine</b> to cut it from this app, with step-by-step help. Or use <b>Save G-code</b> if you will run it from Candle, UGS or gSender.' }
  ],
  machine: () => {
    const multi = MC.queue.length > 1;
    return [
      { t: null, h: 'Before you start', b: '<ul class="gl"><li>Wear eye protection. Tie back long hair; no loose sleeves, jewellery or gloves near the bit.</li><li>Find the <b>red emergency stop button</b> on the machine. Pressing it cuts power to the motors.</li><li>Make sure the bed is clear of tools and offcuts.</li></ul>', confirm: 'I know where the emergency stop is' },
      { t: null, h: 'Power on and plug in', b: 'Switch on the machine at its power switch (check the emergency stop is released: twist it clockwise). Plug the USB cable from the machine into this computer.<br><br>Leave the <b>router</b> (the motor that holds the bit) switched off for now.', confirm: 'The machine is on and plugged in' },
      { t: '#mPort', h: 'Connect', b: `Choose the port ending in <b>(USB)</b> and press <b>Connect</b>. Close Candle, UGS or gSender first: only one program can use the machine at a time.<br><br>No USB port? Use <b>Simulator</b> to practise.`, done: () => ctl.connected && !!ctl.version, alt: () => ctl.connected ? null : '#mConn' },
      { t: '.note.error [data-cmd="$H"]', h: 'Home the machine', b: 'The machine starts locked (<b>Alarm</b>) until it finds its home switches. Make sure nothing is in the way, then press <b>Home</b>. The bit will move up, then to the back corner.', done: () => !!MC.flags.homed, alt: () => '[data-cmd="$H"]' },
      { t: null, h: 'Clamp your material', b: `Place your material on the bed.${S.shapes.length ? (() => { const r = stockRect(); return ` It must be at least <b>${fmt(r[2] - r[0], 0)} × ${fmt(r[3] - r[1], 0)} mm</b>.`; })() : ''}<br><br>${S.shapes.length && clampPlan().mode === 'none' ? 'Fix it down with double-sided tape, or screws well away from the cuts.' : `Clamp it firmly with the T-track clamps where the <b>orange blocks</b> are in the drawing${S.shapes.length ? ` (${clampText(clampPlan())})` : ''}. Every clamp must be at least ${settings.clampClear} mm from any cut, so the router's collet nut cannot hit it.`}`, confirm: 'The material is clamped' },
      { t: null, h: 'Fit the bit', b: `With the router <b>switched off</b>, fit <b>${esc(curJobTool())}</b>.<ul class="gl"><li>Push the bit into the collet so at least three-quarters of the shank is inside.</li><li>Tighten the collet nut firmly with the two wrenches.</li><li>Never touch the bit while the router is running.</li></ul>`, confirm: 'The bit is fitted and tight' },
      { t: '.jog', open: 'move', h: originMode() === 'center' ? 'Move to the centre of the part' : 'Move to the part corner', b: `Use the arrow buttons to move the bit over ${originMode() === 'center' ? 'the <b>centre of where the part will be</b> (mark it on the material first)' : `the point <b>${fmt(border(), 0)} mm in from the front-left corner</b> of your material`}, just above the surface. Start with <b>10</b> mm steps, then <b>1</b> and <b>0.1</b> as you get close. Raise Z first so the bit cannot hit the clamps.`, confirm: 'The bit is in position' },
      { t: '[data-zero="XY"]', open: 'zero', h: 'Set X and Y zero', b: `Press <b>Zero X and Y here</b>. This tells the machine where the ${originMode() === 'center' ? 'centre' : 'bottom-left corner'} of the part is. Do not change X or Y zero again during this job.`, done: () => !!MC.flags.zeroXY },
      { t: '#mProbe', open: 'zero', h: 'Set Z zero with the touch plate', b: `Put the touch plate (${fmt(settings.plateT, 2)} mm thick) flat on top of the material, under the bit. Clip the magnet or crocodile clip onto the bit. Press <b>Probe Z</b>: the bit moves down slowly until it touches the plate. Then remove the plate and clip.`, done: () => !!MC.flags.probed },
      { t: '.mright .files, #mFromJob, #mOpen', h: 'Load the program', b: multi ? `This job has <b>${MC.queue.length} files</b>, one per tool. File 1 is loaded first.` : 'Load the file from Job setup, or open a G-code file.', done: () => !!MC.prog },
      { t: '#mcv', h: 'Check the preview', b: 'The orange tool marker shows where the bit is. The blue lines show the cuts. They should sit on your material, starting near the front-left corner. Use <b>Check</b> to test the file without moving.', confirm: 'The preview looks right' },
      { t: null, h: 'Switch on the router', b: `Turn on dust extraction. Then switch on the router and set its speed to ${curRpm() ? rpmTxt(curRpm()) : '<b>the speed shown for this job</b>'}. Close the enclosure or fit the guards.`, confirm: 'Router running, extraction on' },
      { t: '#mStart', h: 'Start the job', b: 'Press <b>Start</b>, read the checklist, then confirm. Keep a hand near the emergency stop for the first moves.', done: () => !!(ctl.job && ctl.job.state !== 'stopped' && !ctl.job.check) },
      { t: '.runbar', h: 'While it runs', b: '<ul class="gl"><li>Stay with the machine the whole time.</li><li><b>Pause</b> stops the movement; the router keeps turning.</li><li>If anything looks or sounds wrong, press the <b>emergency stop</b> on the machine, or <b>STOP</b> on screen.</li><li>Clear chips with the vacuum only when the machine is paused.</li></ul>', done: () => !!(ctl.job && ctl.job.state === 'done') || !!MC.toolChange },
      { t: '.tc', h: 'Tool change', b: 'Follow the four steps in the blue box: raise the bit, switch the router off, fit the next tool, then set <b>Z zero only</b> again with the touch plate.', when: () => multi, done: () => !MC.toolChange && ctl.job && ctl.job.state === 'done' && MC.qi === MC.queue.length - 1 },
      { t: null, h: 'Finish up', b: '<ul class="gl"><li>Switch the router off and wait for it to stop.</li><li>Raise the bit with the <b>Z+</b> jog button.</li><li>Vacuum the dust and chips, then unclamp the material.</li><li>Cut through the holding tabs with a knife or saw and sand them flush.</li><li>Leave the machine clean for the next person.</li></ul>', confirm: 'All done' }
    ];
  }
};
const SECTION_OF_STEP = ['import', 'material', 'tools', 'operations', 'simulate'];
const SECTION_NAME = { import: 'Drawing', material: 'Material', tools: 'Tools', operations: 'Cuts', simulate: 'Preview', machine: 'Running the machine' };
const curSection = () => S.mode === 'machine' ? 'machine' : SECTION_OF_STEP[S.step];

function guideEnter(force) {
  const sec = curSection();
  if (!settings.guideOn && !force) { guideHide(); return; }
  if (GD.section !== sec || force) { GD.section = sec; GD.i = 0; if (force) GD.hidden[sec] = false; }
  if (GD.hidden[sec]) { guideHide(); return; }
  guidePaint();
}
function guideSteps() { return (GUIDES[GD.section] ? GUIDES[GD.section]() : []).filter(s => !s.when || s.when()); }
function guideTarget(st) {
  if (!st.t) return null;
  for (const sel of st.t.split(',')) { const e = document.querySelector(sel.trim()); if (e && e.offsetParent !== null) return e; }
  const a = st.alt && st.alt(); if (a) { const e = document.querySelector(a); if (e && e.offsetParent !== null) return e; }
  return null;
}
function guideHide() { const g = $('#guide'); if (g) g.hidden = true; document.querySelectorAll('.g-hl').forEach(e => e.classList.remove('g-hl')); }
function guidePaint() {
  const steps = guideSteps(); GD.steps = steps;
  if (!steps.length) { guideHide(); return; }
  GD.i = Math.max(0, Math.min(GD.i, steps.length - 1));
  const st = steps[GD.i], g = $('#guide');
  if (st.open && S.mode === 'machine' && !MC.open[st.open]) { MC.open[st.open] = true; mrender(); return; }
  const auto = !!st.done, isDone = auto && st.done();
  g.hidden = false;
  g.innerHTML = `<div class="gtop"><span>${esc(SECTION_NAME[GD.section])} · ${GD.i + 1} of ${steps.length}</span><button type="button" class="gx" id="gClose" aria-label="Hide guide">×</button></div>
    <div class="gbar"><i style="width:${((GD.i + 1) / steps.length * 100).toFixed(0)}%"></i></div>
    <h4>${st.h}</h4><div class="gb">${st.b}</div>
    ${isDone ? '<div class="gok">✓ Done</div>' : auto ? '<div class="gwait">Waiting for you to do this…</div>' : ''}
    <div class="gbtns"><button type="button" class="gbtn ghost" id="gBack" ${GD.i ? '' : 'disabled'}>Back</button>
    ${GD.i < steps.length - 1 ? `<button type="button" class="gbtn" id="gNext">${st.confirm && !isDone ? esc(st.confirm) : isDone ? 'Next' : auto ? 'Skip' : 'Next'}</button>` : `<button type="button" class="gbtn" id="gEnd">${st.confirm ? esc(st.confirm) : 'Finish'}</button>`}</div>
    <button type="button" class="glink" id="gOff">Turn guidance off</button>`;
  guideHighlight();
}
function guideHighlight() {
  document.querySelectorAll('.g-hl').forEach(e => e.classList.remove('g-hl'));
  if ($('#guide').hidden || !GD.steps.length) return;
  const e = guideTarget(GD.steps[GD.i]);
  if (e) { e.classList.add('g-hl'); if (!GD.scrolled || GD.scrolled !== GD.section + GD.i) { GD.scrolled = GD.section + GD.i; e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
}
function guideRefresh() { if (!settings.guideOn) { guideHide(); return; } if (GD.section !== curSection()) guideEnter(); else if (!$('#guide').hidden) guidePaint(); }
setInterval(() => {
  if (!settings.guideOn || $('#guide').hidden || !GD.steps.length) return;
  const st = GD.steps[GD.i];
  const key = GD.section + ':' + GD.i;
  if (st && st.done && st.done() && GD.adv !== key) { GD.adv = key; guidePaint(); setTimeout(() => { if (GD.section + ':' + GD.i === key && GD.i < GD.steps.length - 1) GD.i++; guidePaint(); }, 900); }
  else if (document.querySelectorAll('.g-hl').length === 0) guideHighlight();
}, 400);
$('#guide').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'gNext') { GD.i++; guidePaint(); }
  else if (b.id === 'gBack') { GD.i--; guidePaint(); }
  else if (b.id === 'gEnd' || b.id === 'gClose') { GD.hidden[GD.section] = true; guideHide(); if (b.id === 'gEnd') toast('Guide finished. Press Guide in the top bar to see it again.'); }
  else if (b.id === 'gOff') { setGuide(false); toast('Guidance off. Turn it back on with Guide in the top bar.'); }
});
function setGuide(on) {
  settings.guideOn = on; saveSettings();
  $('#guideBtn').classList.toggle('on', on); $('#guideBtn').setAttribute('aria-pressed', on);
  if (on) { GD.hidden = {}; guideEnter(true); } else guideHide();
}
$('#guideBtn').onclick = () => { if (!settings.guideOn) setGuide(true); else if ($('#guide').hidden) guideEnter(true); else setGuide(false); };
$('#guideBtn').classList.toggle('on', !!settings.guideOn); $('#guideBtn').setAttribute('aria-pressed', !!settings.guideOn);

// machine progress flags the walkthrough watches
ctl.on('sent', l => { if (/^\$H\s*$/i.test(l)) MC.flags.homing = true; });
ctl.on('status', st => {
  if (/^Home/.test(st.state)) MC.flags.homing = true; // homing started from anywhere (console, another button, the machine itself)
  if (MC.flags.homing && st.state === 'Idle') { MC.flags.homing = false; MC.flags.homed = true; }
});
ctl.on('disconnect', () => { MC.flags = {}; });
ctl.on('probe', p => { if (p.ok) MC.flags.probePending = true; });
ctl.on('sent', l => {
  if (/^G10 L20 P1/.test(l) && /X0/.test(l) && /Y0/.test(l)) MC.flags.zeroXY = true;
  if (/^G10 L20 P1 Z/.test(l) && MC.flags.probePending) { MC.flags.probed = true; MC.flags.probePending = false; }
  if (/^G10 L20 P1 Z0$/.test(l) && MC.toolChange) MC.flags.probed = true;
});

// ask once at start-up
document.addEventListener('change', e => { if (e.target.id === 'gNoAsk') GD.noAsk = e.target.checked; });
setTimeout(async () => {
  if (!settings.guideAsk) { guideEnter(); return; }
  const r = await modal('Welcome to CoreCAM', `<p>Would you like step-by-step guidance? A small panel will explain each screen and walk you through setting up and running the machine.</p>
    <label class="minichk" style="margin-top:12px"><input type="checkbox" id="gNoAsk"> Don't ask me again when the app starts</label>
    <p class="hint" style="margin-top:10px">You can switch guidance on or off at any time with <b>Guide</b> in the top bar.</p>`, [['No thanks'], ['Turn on guidance', 'primary']]);
  if (GD.noAsk) settings.guideAsk = false;
  setGuide(r === 1);
}, 350);
