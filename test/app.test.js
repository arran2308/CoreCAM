// Uses CoreCAM the way a person does, in a real browser, and runs the G-code it makes through the independent simulator.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process');
const { launch, PAGE } = require('./browser.js'), { simulate } = require('./simulate.js');
const VERSION = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
let passed = 0, failed = 0; const ok = (c, m) => { if (c) passed++; else { failed++; console.log('FAIL', m); } };
const fuzz = f => path.join(__dirname, 'fuzz', f);

(async () => {
  const browser = await launch(), errors = [];
  async function open(options = {}, before, url = PAGE) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, ...options }), p = await context.newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await p.addInitScript(() => { delete window.showDirectoryPicker; }); if (before) await p.addInitScript(before); await p.goto(url); await p.waitForSelector('#content h1');
    const act = (name, id) => p.click(`[data-do=${name}]${id === undefined ? '' : `[data-id="${id}"]`}`);
    return { p, act, context, text: () => p.innerText('#content'), next: () => p.click('#next'), step: () => p.evaluate(() => J.step), canGo: () => p.isEnabled('#next'),
      planned: () => p.waitForFunction(() => J.plan || problems(3).some(q => q.level === 'error'), null, { timeout: 60000 }),
      load: async f => { const [c] = await Promise.all([p.waitForEvent('filechooser'), act('open')]); await c.setFiles(f); await p.waitForTimeout(150); },
      unlock: async (pin = '1234') => { await act('settings'); await p.fill('#pin', pin); await p.keyboard.press('Enter'); },
      job: () => p.evaluate(() => ({ files: J.plan.files.map(f => ({ index: f.index, cutter: f.cutter, cuts: f.cuts, feeds: f.feeds, gcode: f.gcode, minutes: f.minutes, name: fileName(f) })), minutes: J.plan.minutes, shapes: J.shapes.map(s => ({ ...s, xy: [...s.xy] })), cuts: J.cuts, thickness: J.thickness, machine: { ...M(), photo: '', post: kind().post }, origin: partOrigin() })) };
  }
  const prove = (job, name) => { const bad = simulate(job.files, job).problems; ok(!bad.length, `${name}: ${JSON.stringify(bad)}`); };

  { // ---- a whole job on the router
    const { p, act, next, step, canGo, text, planned, job } = await open();
    ok((await text()).includes('Genmitsu 4040-PRO MAX') && (await text()).includes('Warco DNC18'), 'both machines are offered'); ok(!/\babout\b/i.test(await text()), 'no vague wording');
    ok(await p.innerText('#version') === VERSION, 'the version is shown');
    await act('machine', 'genmitsu'); ok(await step() === 1 && !(await canGo()), 'a drawing is needed first');
    await act('sample', 'bracket'); ok(/120 × 60/.test(await text()), 'the size is shown'); await next();
    ok(!/Brass|Mild steel/.test(await text()), 'the router does not offer brass or steel'); ok(!(await canGo()), 'a material is needed');
    await act('material', 'wood'); await p.fill('[data-set=thickness]', '5,8'); ok(await p.evaluate(() => J.thickness) === 5.8, 'a decimal comma works'); await next();
    ok(await p.locator('.shape').count() === 6, 'identical shapes are grouped'); ok(!/V-carve|Chamfer/.test(await text()), 'no V-bit cuts without a V-bit');
    await act('group', 2); await act('cut', 'pocket'); await p.fill('[data-set=depth]', '3'); await p.waitForTimeout(350); ok(/Pocket, 3 mm deep/.test(await text()), 'a pocket with its depth');
    await p.fill('[data-set=depth]', '9'); await p.waitForTimeout(350); ok(!(await canGo()), 'a pocket deeper than the material is refused'); await p.fill('[data-set=depth]', '3'); await p.waitForTimeout(350);
    await next(); await planned(); await p.waitForTimeout(100); const j = await job();
    ok(j.files.every(f => [3, 5].includes(f.cutter.dia)), 'the supplied cutters are used'); ok(!/M3/.test(j.files[0].gcode) && /router dial to/.test(await text()), 'the dial is set by hand, so there is no M3'); prove(j, 'bracket on the router');
    await next(); await p.waitForTimeout(300); ok(await p.evaluate(() => Scene.start() !== false), 'the 3D view starts');
    ok(await p.evaluate(() => Player.speed) === 1, 'playback starts at real speed'); ok(await p.getAttribute('[data-do=speed][data-id="1"]', 'aria-pressed') === 'true', 'and says so');
    const [t, real] = await p.evaluate(() => new Promise(done => { Player.toggle(); const a = performance.now(); setTimeout(() => { Player.toggle(); done([Player.time * 60, (performance.now() - a) / 1000]); }, 1500); })); ok(Math.abs(t - real) < 0.4 * real, `one second of play is one second of cutting (${t.toFixed(2)} s in ${real.toFixed(2)} s)`);
    await act('mode', 'path'); ok(await p.evaluate(() => Scene.mode) === 'path', 'material can be switched to toolpath'); await act('mode', 'material'); await act('speed', 20); await act('end'); ok(/Finished/.test(await p.innerText('#clock')), 'skip to the end');
    ok(Math.abs(await p.evaluate(() => Player.total) - j.minutes) < 0.02 * j.minutes + 0.02, 'the preview takes as long as the estimate');
    await next(); ok(await step() === 6, 'save is reached'); const names = [];
    p.on('download', d => names.push(d.suggestedFilename())); await act('save'); await p.waitForTimeout(1200); ok(names.length === j.files.length && names.every(n => /^Bracket_\dof\d_\dmm\.nc$/.test(n)), `files saved: ${names}`); ok(/Saved in/.test(await text()), 'and the page says so');
    await p.evaluate(() => { window.print = () => {}; }); await act('print'); await p.emulateMedia({ media: 'print' }); const pdf = await p.pdf({ preferCSSPageSize: true }); ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length === 1, 'the job sheet is one page'); await p.emulateMedia({ media: 'screen' });
    await p.click('#steps button:nth-child(1)'); await act('back').catch(() => {}); await p.context().close();
  }
  { // ---- every cut on the mill, with V-bits, zero in the centre
    const { p, act, next, planned, job, text, unlock } = await open(); await unlock('9999'); ok(/not right/.test(await p.innerText('dialog')), 'a wrong PIN is refused'); await p.fill('#pin', '1234'); await p.keyboard.press('Enter');
    await p.click('[data-machine=dnc18]'); for (const i of [2, 3]) await p.check(`[data-cutter="${i}"][data-key2=on]`); await p.click('[data-done]');
    await act('machine', 'dnc18'); await act('sample', 'keyring'); await act('zero', 'centre'); await next(); ok(/Brass/.test(await text()) && /Mild steel/.test(await text()), 'the mill offers brass and steel');
    await act('material', 'alu'); await p.fill('[data-set=thickness]', '6'); await next();
    await act('group', 1); await act('cut', 'vcarve'); await act('group', 0); await p.click('.shape.open .tick'); await next(); await planned(); await p.waitForTimeout(100); const j = await job();
    ok(j.files.length === 3 && j.files.every(f => /M3 S\d+/.test(f.gcode) && /G54/.test(f.gcode) && /M30/.test(f.gcode) && /^[\x20-\x7e\n\r]*$/.test(f.gcode)), 'DDCS programs with the spindle speed'); prove(j, 'key ring on the mill');
    ok(j.files.some(f => f.cuts.chamfer) && j.files.some(f => f.cuts.outside), 'a chamfer is added to the cut-out, not instead of it');
    await p.click('details summary'); const id = await p.$eval('[data-set=cutter][data-id="0"]', e => [...e.options].find(o => /^3 mm/.test(o.text)).value); await p.selectOption('[data-set=cutter][data-id="0"]', id); await planned(); await p.waitForTimeout(200); await p.waitForFunction(() => J.plan);
    prove(await job(), 'key ring with a chosen cutter'); ok((await job()).files.some(f => f.cuts.outside && f.cutter.dia === 3), 'a chosen cutter is used'); await p.context().close();
  }
  { // ---- awkward drawings: each is either cut correctly or refused with a reason
    const { p, act, next, step, canGo, load, planned, job, text } = await open(); await act('machine', 'genmitsu');
    for (const f of fs.readdirSync(path.join(__dirname, 'fuzz')).sort()) {
      await load(fuzz(f)); const t = await text();
      if (!(await canGo())) { ok(/could not be opened|nothing|Text was left out|too big|larger|cut|outlines/i.test(t), `${f}: stopped with a reason`); await p.evaluate(() => { J.step = 1; refresh(); }); continue; }
      await next(); await act('material', 'wood'); await act('thickness', 6); if (!(await canGo())) { ok(await p.locator('.notice.error').count() > 0, `${f}: too big is explained`); await act('back'); continue; }
      await next(); await planned(); await p.waitForTimeout(250);
      if (!(await canGo())) { ok(await p.locator('.notice.error').count() > 0, `${f}: refused with a reason`); await p.evaluate(() => { J.step = 1; refresh(); }); continue; }
      await next(); await p.waitForTimeout(100); prove(await job(), f); await p.evaluate(() => { J.step = 1; refresh(); });
    }
    await load(fuzz('tiny.dxf')); ok(await step() === 1, 'a new drawing replaces the old one'); await p.context().close();
  }
  { // ---- technician settings
    const a = await open(); await a.unlock(); await a.p.fill('[data-cutter="0"][data-key2=dia]', '6'); await a.p.keyboard.press('Tab'); await a.p.click('[data-tab=materials]'); await a.p.uncheck('[data-mat=hdpe][data-key2=on]');
    await a.p.click('[data-tab=machine]'); await a.p.fill('[data-field=bedX]', '9999999'); await a.p.keyboard.press('Tab'); await a.p.waitForTimeout(60); ok(+(await a.p.inputValue('[data-field=bedX]')) < 9999999, 'silly numbers are limited'); await a.p.fill('[data-field=bedX]', '390'); await a.p.keyboard.press('Tab');
    await a.p.click('[data-tab=share]'); await a.p.fill('#pin1', '2468'); await a.p.fill('#pin2', '2468'); await a.p.click('[data-pin]'); const [d] = await Promise.all([a.p.waitForEvent('download'), a.p.click('[data-file=export]')]); const file = path.join(os.tmpdir(), 'corecam-settings.json'); await d.saveAs(file);
    const s = fs.readFileSync(file, 'utf8'); ok(!s.includes('2468') && JSON.parse(s).stamp > 0, 'exported without the PIN itself'); await a.p.click('[data-done]'); await a.p.reload(); await a.p.waitForSelector('#content h1');
    ok(await a.p.evaluate(() => SETTINGS.machines.genmitsu.cutters[0].dia === 6 && !SETTINGS.machines.genmitsu.materials.hdpe.on && Settings.isPin('2468')), 'settings last'); ok(/360 × /.test(await a.p.innerText('#content')) || /350 × /.test(await a.p.innerText('#content')) || /370 × |380 × /.test(await a.p.innerText('#content')), 'the largest part follows the travel');
    const b = await open(); await b.unlock(); await b.p.click('[data-tab=share]'); const [c] = await Promise.all([b.p.waitForEvent('filechooser'), b.p.click('[data-file=import]')]); await c.setFiles(file); await b.p.waitForTimeout(200); ok(await b.p.evaluate(() => SETTINGS.machines.genmitsu.cutters[0].dia === 6), 'settings are imported');
    await b.p.click('[data-reset]'); await b.p.click('dialog:last-of-type .main'); await b.p.waitForTimeout(100); ok(await b.p.evaluate(() => SETTINGS.machines.genmitsu.cutters[0].dia === 5), 'reset puts back the supplied cutters'); await a.context.close(); await b.context.close();
    const old = { v: 2, pin: JSON.parse(s).pin, pinSet: true, site: 0, machines: { genmitsu: { ...JSON.parse(s).machines.genmitsu, bedX: 377 }, dnc18: JSON.parse(s).machines.dnc18 } };
    const m = await open({}, `localStorage.setItem('corecam.v2', ${JSON.stringify(JSON.stringify(old))})`); ok(await m.p.evaluate(() => SETTINGS.machines.genmitsu.bedX === 377 && Settings.isPin('2468')), 'settings from version 2 are kept'); await m.context.close();
    const bad = await open({}, `localStorage.setItem('corecam.v3', '{broken')`); ok(await bad.p.evaluate(() => SETTINGS.machines.genmitsu.cutters.length > 0), 'damaged settings are replaced'); await bad.context.close();
    const mac = await open({}, `window.sent = []; window.webkit = { messageHandlers: { cc: { postMessage: m => { sent.push(m); return Promise.resolve(m.action === 'saveMany' ? '/Volumes/USB' : 'ok'); } } } }; window.__ccNative = { settings: null }; window.__ccSite = ${JSON.stringify(s)};`);
    ok(await mac.p.evaluate(() => SETTINGS.machines.genmitsu.cutters[0].dia === 6 && sent.some(q => q.action === 'storeSettings')), 'the Mac app’s deployed settings are used and kept');
    await mac.p.evaluate(t => window.__ccOpen(t, 'Dock.dxf'), fs.readFileSync(path.join(__dirname, '..', 'samples', 'bracket-sample.dxf'), 'utf8')); await mac.act('machine', 'genmitsu'); ok(/Dock\.dxf/.test(await mac.text()), 'a drawing opened from the Dock waits for the machine'); await mac.context.close();
  }
  { // ---- without a worker or 3D graphics
    const w = await open({}, () => { window.Worker = undefined; HTMLCanvasElement.prototype.getContext = (f => function (t, ...a) { return t === 'webgl2' ? null : f.call(this, t, ...a); })(HTMLCanvasElement.prototype.getContext); });
    await w.act('machine', 'genmitsu'); await w.act('sample', 'bracket'); await w.next(); await w.act('material', 'wood'); await w.act('thickness', 6); await w.next(); await w.next(); await w.planned(); await w.p.waitForTimeout(200); await w.next(); await w.p.waitForTimeout(200);
    ok(await w.step() === 5 && await w.p.isVisible('#bed'), 'the plan view stands in for 3D'); prove(await w.job(), 'without a worker'); await w.context.close();
  }
  if (process.argv[2]) { // ---- inside the Windows launcher (its test build)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-')), site = path.join(dir, 'settings.json'); const probe = await open(); const s = JSON.parse(await probe.p.evaluate(() => Settings.exportText())); s.machines.genmitsu.cutters[0].dia = 4; fs.writeFileSync(site, '\ufeff' + JSON.stringify(s)); await probe.context.close();
    const env = { ...process.env, CORECAM_SITE_SETTINGS: site, CORECAM_TEST_SAVE_DIR: dir }, run = () => spawn(process.argv[2], [], { env }), first = run(); await new Promise(r => setTimeout(r, 900));
    const ask = (url, o = {}) => new Promise((yes, no) => { const q = http.request('http://127.0.0.1:47821' + url, o, r => { let b = ''; r.on('data', c => { b += c; }); r.on('end', () => yes({ code: r.statusCode, body: b })); }); q.on('error', no); q.end(o.body); });
    ok((await ask('/cc-alive')).body === 'corecam ' + VERSION, 'the launcher says which version it is'); ok((await ask('/', { headers: { Host: 'evil.example' } })).code === 403, 'other host names are refused'); ok((await ask('/api/save', { method: 'POST', body: '{}' })).code === 403, 'saving needs the page’s token');
    const l = await open({}, undefined, 'http://127.0.0.1:47821/?ccwin=1'); await l.p.waitForTimeout(300); ok(await l.p.evaluate(() => SETTINGS.machines.genmitsu.cutters[0].dia) === 4, 'settings deployed by IT are used, even with a byte-order mark');
    await l.act('machine', 'genmitsu'); await l.act('sample', 'bracket'); await l.next(); await l.act('material', 'wood'); await l.act('thickness', 6); await l.next(); await l.next(); await l.planned(); await l.p.waitForTimeout(200); await l.next(); await l.next(); await l.act('save'); await l.p.waitForTimeout(500); ok(fs.readdirSync(dir).filter(f => f.endsWith('.nc')).length > 0, 'files are saved through the launcher');
    ok((await l.p.evaluate(() => fetch('/api/save', { method: 'POST', headers: { 'X-CC-Token': window.__ccToken }, body: JSON.stringify({ files: [{ filename: '..\\evil.nc', data: '' }] }) }).then(r => r.json()))).error, 'unsafe names are refused');
    const second = run(); const ended = await Promise.race([new Promise(r => second.on('exit', () => r(true))), new Promise(r => setTimeout(() => r(false), 3000))]); ok(ended, 'a second start uses the running copy');
    ok((await ask('/cc-close', { method: 'POST', headers: { 'X-CC-Close': '1' } })).code === 409, 'it will not close under an open window');
    first.kill(); await l.act('save'); await l.p.waitForTimeout(1000); ok(/Saved in/.test(await l.text()), 'saving still works if the launcher has gone'); await l.context.close();
  }
  ok(!errors.length, 'page errors: ' + [...new Set(errors)].slice(0, 4).join(' | '));
  await browser.close(); console.log(failed ? `${failed} FAILED, ${passed} passed` : `ALL PASS (${passed} checks)`); process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
