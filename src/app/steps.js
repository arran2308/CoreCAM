const { cutterText, speedText } = CORE;
/* What each step shows. Everything here is text; clicks are handled in main.js. */
const button = (label, name, data = {}, cls = '') => `<button class="button ${cls}" data-do="${name}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}>${label}</button>`;
const option = (name, id, on, picture, title, about, cls = '') => `<button class="option ${cls}" data-do="${name}" data-id="${id}" aria-pressed="${on}">${picture}<span><b>${title}</b>${about ? `<small>${about}</small>` : ''}</span></button>`;
const numberBox = (attrs, value, unit = 'mm') => `<label class="number"><input type="text" inputmode="decimal" autocomplete="off" ${attrs} value="${value === null || value === undefined ? '' : value}"><span>${unit}</span></label>`;
const listProblems = (step, pick = () => true) => problems(step).filter(p => !p.quiet && pick(p)).map(p => notice(p.level, esc(p.text) + (p.turn ? `<br>${button('Turn it 90°', 'turn', {}, 'small')}` : ''))).join('');
const CUT_WORDS = { outside: 'outline', inside: 'hole', pocket: 'pocket', engrave: 'engraved line', vcarve: 'V-carved shape', chamfer: 'chamfer' };
const cutList = f => andList(Object.entries(f.cuts).map(([k, n]) => n === 1 ? `the ${CUT_WORDS[k]}` : `${n} ${CUT_WORDS[k]}s`));
const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

const StepViews = [
  /* 1 Machine */
  () => `<div class="welcome"><h1>Turn a drawing into a finished part</h1><p class="lead">CoreCAM takes you from a DXF drawing to the files a CNC machine cuts from, one step at a time. You don't need to have used one before.</p>
    <h2>Which machine are you using?</h2><div class="machines">${Object.values(MACHINES).map(m => {
      const s = SETTINGS.machines[m.id], p = machinePhoto(m.id), [w, h] = largestPart(m.id);
      return `<button class="machine" data-do="machine" data-id="${m.id}" aria-pressed="${J.machine === m.id}"><span class="photo">${p ? `<img src="${esc(p)}" alt="">` : machineDrawing(m.id)}</span>
        <span class="about"><strong>${m.name}</strong><span>${m.what}. ${m.best}.</span>
        <span class="facts"><span>Cuts</span><b>${esc(andList(materialsFor(m.id).map((q, i) => i ? q.name === 'HDPE' ? q.name : q.name.toLowerCase() : q.name)))}</b><span>Largest part</span><b>${w} × ${h} mm</b><span>Runs from</span><b>${m.mill ? 'a USB stick' : `${esc(s.sender)} on the machine’s computer`}</b></span>
        <span class="button main">Use the ${m.short}</span></span></button>`; }).join('')}</div></div>`,

  /* 2 Drawing */
  () => {
    if (!J.doc) return `<h1>Open your drawing</h1><p class="lead">Use a DXF file of the outline you want to cut, drawn full size.</p>
      <div class="drop"><p>Drag a DXF file here</p>${button('Choose a DXF file', 'open', {}, 'main')}</div>
      ${J.readError ? notice('error', `<b>${esc(J.name)} could not be opened.</b> ${esc(J.readError)}`) : ''}
      <p>No drawing yet? Try the <button class="link" data-do="sample" data-id="keyring">key ring</button> or the <button class="link" data-do="sample" data-id="bracket">bracket</button>.</p>
      <h2>Before you export the DXF</h2><ul class="plain"><li>Draw in millimetres, at full size.</li><li>Keep only the lines to be cut. Remove borders, title blocks and dimensions.</li><li>Make sure outlines are closed, with no gaps.</li><li>Convert text to outlines or curves.</li></ul>`;
    const left = Object.entries(J.left), text = left.some(([k]) => /TEXT/.test(k)), other = left.filter(([k]) => !/TEXT/.test(k)), units = { mm: 'millimetres', cm: 'centimetres', m: 'metres', in: 'inches', ft: 'feet' }, r = J.report || {}, tiny = J.shapes.length && !J.fileUnit && J.unit === 'mm' && Math.max(...J.size) < 12;
    return `<h1>Check your drawing</h1><div class="file"><b>${esc(J.name)}.dxf</b>${button('Change', 'open', {}, 'small')}</div>
      ${J.shapes.length ? `<h2>Is it the right size?</h2><p class="size">${n1(J.size[0])} × ${n1(J.size[1])} <span>mm</span></p>
        <p>${J.fileUnit ? `The file was drawn in ${units[J.fileUnit]}.` : `The file doesn’t say which units it uses, so CoreCAM has read it in ${units[J.unit]}.`} If the size is wrong, choose the units it was drawn in.</p>
        <div class="switch">${[...new Set(['mm', 'cm', 'in', J.unit])].map(u => `<button data-do="unit" data-id="${u}" aria-pressed="${J.unit === u}">${units[u][0].toUpperCase() + units[u].slice(1)}</button>`).join('')}</div>
        ${tiny ? notice('warn', 'This is very small. If it was drawn in inches, choose Inches.') : ''}
        <p>${button(J.turned ? 'Turn it back' : 'Turn it 90°', 'turn', {}, 'small')}</p>
        <h2>Where is zero?</h2><p>Zero is the point you line the cutter up with at the machine. It is marked on the drawing.</p>
        <div class="options two">${option('zero', 'corner', J.zero === 'corner', zeroPicture(false), 'Front-left corner', 'Easiest to find', 'tall')}${option('zero', 'centre', J.zero === 'centre', zeroPicture(true), 'Centre', 'For round or symmetrical parts', 'tall')}</div>` : ''}
      ${listProblems(1)}
      ${text ? notice('warn', '<b>Text was left out.</b> Convert it to outlines or curves in your drawing program, then export the DXF again.') : ''}
      ${other.length ? notice('note', `Left out, because it can’t be cut: ${esc(other.map(([k, n]) => `${n} × ${k.toLowerCase()}`).join(', '))}.`) : ''}
      ${J.hidden ? notice('note', `${plural(J.hidden, 'item')} on hidden layers ${J.hidden === 1 ? 'was' : 'were'} left out.`) : ''}
      ${r.closed ? notice('warn', `${plural(r.closed, 'outline')} had a small gap, which has been closed. Check the shape looks right.`) : ''}
      ${r.repeated ? notice('note', `${plural(r.repeated, 'line')} drawn twice ${r.repeated === 1 ? 'was' : 'were'} removed.`) : ''}`;
  },

  /* 3 Material */
  () => {
    const m = materialInfo(), ready = m && J.thickness > 0, [w, h] = J.shapes.length && J.hold ? stockSize() : [0, 0];
    return `<h1>Choose the material</h1><p class="lead">This sets the speeds and how deep each pass is.</p>
      <div class="options two">${materialsFor(J.machine).map(q => option('material', q.id, J.material === q.id, `<i class="swatch" style="background:${q.tint[0]};border-color:${q.tint[1]}"></i>`, q.name, q.kinds)).join('')}</div>
      ${m ? notice('note', esc(m.note)) : ''}
      <h2>How thick is it?</h2><p>Measure it with callipers. Sheets are rarely exactly the size on the label.</p>
      <div class="row">${numberBox('data-set="thickness" aria-label="Thickness" placeholder="0"', J.thickness)}${m ? `<span class="chips">${m.sizes.map(t => `<button data-do="thickness" data-id="${t}" aria-pressed="${J.thickness === t}">${t}</button>`).join('')}</span>` : ''}</div>
      <h2>How is it held down?</h2><div class="options two">${kind().holds.map(k => option('hold', k, J.hold === k, holdPicture(k), HOLDS[k].name, HOLDS[k].about, 'tall')).join('')}</div>
      ${ready ? `<div class="need"><p>Cut a piece at least</p><p class="size">${w} × ${h} <span>mm</span></p><p>Hold it ${holdText()}.${J.hold === 'tape' ? '' : ` The ${J.hold === 'vice' ? 'jaws' : 'clamps'} are shown in red.`}</p></div>` : ''}
      ${listProblems(2)}`;
  },

  /* 4 Cuts */
  () => {
    const all = groups(), list = problems(3);
    return `<h1>Choose the cuts</h1><p class="lead">CoreCAM has suggested a cut for each shape. Check them all. You can also click a shape in the drawing.</p>
      ${list.filter(p => p.group === undefined && !p.quiet).map(p => notice(p.level, esc(p.text))).join('')}
      <div class="shapes">${all.map(g => {
        const c = cutOf(g), info = CUTS[c.type], open = J.selected === g.index, mine = list.filter(p => p.group === g.index), bad = mine.some(p => p.level === 'error');
        return `<div class="shape${open ? ' open' : ''}" data-key="g${g.index}"><button class="head" data-do="group" data-id="${g.index}" aria-expanded="${open}">${shapePicture(g.shape, info.colour)}<span><b>${esc(g.name)}</b><small style="color:${info.colour}">${info.name}${info.depth ? `, ${n1(c.depth, 2)} mm deep` : ''}${c.chamfer ? ', with a chamfer' : ''}</small></span>${g.ids.length > 1 ? `<em>× ${g.ids.length}</em>` : ''}${mine.length && !open ? `<i class="flag ${bad ? 'bad' : ''}">!</i>` : ''}</button>
          ${open ? `<div class="body"><div class="options">${cutChoices(g.shape).map(k => option('cut', k, c.type === k, cutPicture(k), CUTS[k].name, CUTS[k].about)).join('')}</div>
            ${info.depth ? `<div class="row field"><span>${c.type === 'vcarve' ? 'Deepest point' : 'Depth'}</span>${numberBox(`data-set="depth" data-id="${g.index}" aria-label="Depth"`, c.depth)}</div>` : ''}
            ${canChamfer(g.shape) ? `<div class="row field"><label class="tick"><input type="checkbox" data-set="chamfer" data-id="${g.index}"${c.chamfer ? ' checked' : ''}><span>Chamfer the top edge</span></label>${c.chamfer ? numberBox(`data-set="chamferwidth" data-id="${g.index}" aria-label="Chamfer width"`, c.chamfer) : ''}</div>` : ''}</div>` : ''}
          ${open || bad ? mine.map(p => notice(p.level, esc(p.text))).join('') : ''}</div>`; }).join('')}</div>`;
  },

  /* 5 Cutters */
  () => {
    if (!J.plan) return `<h1>Cutters</h1><p class="lead busy">Working out the toolpaths</p>`;
    const p = J.plan, many = p.files.length > 1, warn = problems(3).filter(q => q.level === 'warn');
    return `<h1>Collect ${many ? 'these cutters' : 'this cutter'}</h1><p class="lead">${many ? `There is one file for each cutter. Use them in this order.` : 'One cutter does the whole job.'} Estimated machine time: <b>${duration(p.minutes)}</b>.</p>
      <ol class="cutters">${p.files.map(f => `<li data-key="${f.cutter.id}"><span class="order" style="background:${fileColour(f.index)}">${f.index + 1}</span>${cutterPicture(f.cutter)}<div><h3>${cutterText(f.cutter)}</h3><p>${f.cutter.name ? esc(f.cutter.name) + '. ' : ''}Cuts ${cutList(f)}.</p>
        <p class="speed">${f.feeds.dial ? `Set the router dial to <b>${f.feeds.dial}</b> <span>${Math.round(f.feeds.rpm).toLocaleString('en-GB')} rpm</span>` : `The file sets <b>${Math.round(f.feeds.rpm).toLocaleString('en-GB')} rpm</b>`}</p>
        <dl><dt>Feed</dt><dd>${f.feeds.feed} mm/min</dd><dt>Each pass</dt><dd>${f.feeds.stepdown} mm deep</dd><dt>Time</dt><dd>${duration(f.minutes)}</dd></dl></div></li>`).join('')}</ol>
      ${warn.map(q => notice('warn', (q.group !== undefined ? `<b>${esc(groups()[q.group].name)}.</b> ` : '') + esc(q.text))).join('')}
      <details${groups().some(g => cutOf(g).cutter) ? ' open' : ''}><summary>Use a different cutter</summary><p>CoreCAM chooses the fewest cutters that do the job well. Change one only if you need to.</p>${groups().filter(g => CUTS[cutOf(g).type].bit).map(g => { const c = cutOf(g), id = p.pick[g.shape.id], auto = cutters().find(q => q.id === id);
        return `<label class="swap"><span>${esc(g.name)}<small>${CUTS[c.type].name}</small></span><select data-set="cutter" data-id="${g.index}"><option value="">Automatic${auto && !c.cutter ? ` (${esc(cutterName(auto))})` : ''}</option>${cutters().filter(q => suits(q, c.type)).map(q => `<option value="${esc(q.id)}"${c.cutter === q.id ? ' selected' : ''}>${esc(cutterName(q))}</option>`).join('')}</select></label>`; }).join('')}</details>`;
  },

  /* 6 Preview */
  () => J.plan ? `<h1>Watch it being cut</h1><p class="lead">Press play. It starts at the real speed of the machine, and you can speed it up.</p>
      <h2>Check before you go on</h2><ul class="checks"><li>Every shape you want is cut, and nothing else.</li><li>Holes and cut-outs go right through.</li>${cutsThrough() && M().tabCount ? '<li>Small tabs still hold the part at the end.</li>' : ''}<li>The cutter stays clear of the ${J.hold === 'vice' ? 'vice jaws' : J.hold === 'clamps' ? 'clamps' : 'screws or tape'}.</li></ul>
      <p>If something is wrong, go back to Cuts to change it, or correct the drawing and open it again.</p>
      <dl class="times">${J.plan.files.map(f => `<dt>File ${f.index + 1}, ${cutterName(f.cutter)}</dt><dd>${duration(f.minutes)}</dd>`).join('')}<dt>Estimated machine time</dt><dd>${duration(J.plan.minutes)}</dd></dl>` : `<h1>Preview</h1><p class="lead busy">Working out the toolpaths</p>`,

  /* 7 Save */
  () => J.plan ? `<h1>Save and run</h1><h2>1. Save the ${J.plan.files.length > 1 ? 'files' : 'file'}</h2><p>${kind().mill ? 'Choose the USB stick you will take to the mill.' : 'Choose somewhere the machine’s computer can open, such as your user area or a USB stick.'}${J.plan.files.length > 1 ? ' Run them in the order they are numbered.' : ''}</p>
      <ul class="names">${J.plan.files.map(f => `<li>${esc(fileName(f))}</li>`).join('')}</ul>${button(J.plan.files.length > 1 ? `Save ${J.plan.files.length} files` : 'Save the file', 'save', {}, 'main')}
      ${J.saved ? notice(J.saved.error ? 'error' : 'good', J.saved.error ? `<b>Not saved.</b> ${esc(J.saved.error)}` : `Saved in <b>${esc(J.saved.where)}</b>.`) : ''}
      <h2>2. Print the job sheet</h2><p>It has the cutters, speeds and every step at the machine, with a space for a technician to sign.</p>${button('Print the job sheet', 'print')}
      <h2>3. At the machine</h2><ol class="run">${runSteps().map(s => `<li>${s}</li>`).join('')}</ol>${notice('warn', 'Have a technician check your setup before you start the machine for the first time.')}` : `<h1>Save and run</h1><p class="lead busy">Working out the toolpaths</p>`
];

/* The steps at the machine, for this job. Used on screen and on the job sheet. */
function runSteps() {
  const f = J.plan.files, one = f[0], many = f.length > 1, mat = esc(materialInfo().name.toLowerCase()).replace('hdpe', 'HDPE'), [w, h] = stockSize(), r = layout().rect, m = M(), through = cutsThrough(), below = n1(m.through, 2);
  const zero = J.zero === 'centre' ? `the <b>centre</b> of the part, ${n1(-r[0], 0)} mm from the left edge of the material and ${n1(-r[1], 0)} mm from the front` : `the <b>front-left corner</b> of the part, ${n1(-r[0], 0)} mm in from the left edge of the material and ${n1(-r[1], 0)} mm in from the front`;
  const piece = `the ${mat} (at least ${w} × ${h} mm)`;
  if (kind().mill) return [
    'Put on safety glasses. Tie back long hair and loose clothing. Don’t wear gloves near the cutter.',
    J.hold === 'vice' ? `Grip ${piece} in the vice by its front and back edges, on parallels.${through ? ` The cutter goes ${below} mm below the material, so leave a gap under every through-cut.` : ''}` : `Clamp ${piece} to the table ${holdText().replace(/^with /, 'with ')}${through ? `, on a scrap plate. The cutter goes ${below} mm below the material` : ''}.`,
    `Fit cutter 1, the <b>${cutterText(one.cutter)}</b>.`,
    'Release the emergency stop, switch on, and home the machine: <b>F4 Go Home</b>, then <b>F6 All Go Home</b>.',
    `Use the edge finder to find zero: ${zero}. In <b>Coord Set (G54)</b>, choose <b>Clear X</b> and <b>Clear Y</b>.`,
    'Lower the cutter until it just grips a slip of paper on top of the material. Choose <b>Clear Z</b>, then raise the cutter.',
    `Plug in the USB stick, open file 1 with <b>Load NC</b> and check the picture.`,
    `Close the guard and press <b>Start</b>. The spindle runs at ${speedText(one.feeds)}. Stay with the machine, with the stop button in reach.`,
    ...(many ? ['When a file ends and the spindle has stopped, fit the next cutter and set <b>Z zero only</b>. Don’t change X or Y. Load and start the next file.'] : []),
    `When the job ends, brush the chips away (never by hand), take the part out and file off sharp edges.${through && m.tabCount ? ' Snap out the tabs and file them flat.' : ''}`
  ];
  return [
    'Put on safety glasses and switch on the dust extraction.',
    `Fix ${piece} square to the bed ${holdText()}.${through ? ' Put a spoil board underneath, because the cutter goes right through.' : ''}`,
    `Fit cutter 1, the <b>${cutterText(one.cutter)}</b>. Tighten the collet with both spanners.`,
    `Switch on the machine, open <b>${esc(m.sender)}</b>, connect, and <b>home</b> the machine.`,
    `Move the cutter to zero: ${zero}. Choose <b>Zero XY</b>.`,
    'Set Z zero on top of the material with the touch plate, or lower the cutter until it just grips a slip of paper. Choose <b>Zero Z</b>, then raise the cutter 10 mm.',
    'Open file 1 and check the picture matches your part.',
    `Set the router dial to <b>${speedText(one.feeds).replace('dial ', '')}</b>, close the guard and switch the router on.`,
    'Choose <b>Send</b>. Stay with the machine, with the stop button in reach. If it looks or sounds wrong, stop it.',
    ...(many ? ['When a file ends, switch the router off and let it stop. Fit the next cutter and set <b>Z zero only</b>. Don’t change X or Y. Set the dial for that cutter, then open and send the next file.'] : []),
    `When the job ends, switch the router off and vacuum the dust.${through && m.tabCount ? ' Snap the part out and sand the tabs flat.' : ''}`
  ];
}
