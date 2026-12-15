// Walks a student through a whole job on each machine, screenshots every step, checks the files.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'), path = require('path');
const sim = require('./grbl-sim.js');
const SH = path.join(__dirname, 'shots'); fs.mkdirSync(SH, { recursive: true });
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--disable-background-networking', '--disable-component-update'] });
  for (const [mid, mat, thick, sample] of [['genmitsu', 'wood', 6, 'keyring'], ['dnc18', 'alu', 6, 'bracket']]) {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 880 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto('file://' + path.join(__dirname, '../dist/corecam.html'));
    const shot = async n => { await p.waitForTimeout(250); await p.screenshot({ path: `${SH}/${mid}-${n}.png` }); };
    await p.click(`[data-act=machine][data-id=${mid}]`); await shot('1-drawing-empty');
    await p.click(`[data-act=sample][data-id=${sample}]`); await shot('2-drawing');
    ok(await p.isEnabled('#next'), `${mid}: drawing step can continue`);
    await p.click('#next'); await shot('3-material-empty');
    ok(!(await p.isEnabled('#next')), `${mid}: material step blocked until chosen`);
    await p.click(`[data-act=mat][data-id=${mat}]`);
    await p.fill('#thick', String(thick)); await shot('4-material');
    ok(await p.isEnabled('#next'), `${mid}: material step can continue`);
    await p.click('#next'); await shot('5-cuts');
    // make the biggest inner circle a pocket, and the engraved lines a V-carve check where possible
    const groups = await p.$$eval('.grp .nm', els => els.map(e => e.textContent));
    console.log('     groups:', groups.join(' | '));
    const circ = groups.findIndex(g => /circle Ø22/.test(g));
    if (circ >= 0) { await p.click(`[data-act=cut][data-id="${circ}"][data-cut=pocket]`); await shot('6-cuts-pocket'); }
    await p.click('#next'); await shot('7-cutters');
    const files = await p.$$eval('.file .t', els => els.map(e => e.textContent));
    console.log('     files:', files.join(' | '));
    ok(files.length >= 1, `${mid}: at least one file`);
    await p.click('#next'); await p.waitForTimeout(400); await shot('8-preview-start');
    await p.$eval('#scrub', e => { e.value = 500; e.dispatchEvent(new Event('input')); }); await shot('9-preview-half');
    await p.$eval('#scrub', e => { e.value = 1000; e.dispatchEvent(new Event('input')); }); await shot('10-preview-end');
    await p.click('[data-v="2d"]'); await shot('11-preview-top');
    await p.click('#next'); await shot('12-save');
    // save: no picker in tests, so downloads are used
    await p.evaluate(() => { window.showDirectoryPicker = undefined; });
    const dl = []; p.on('download', d => dl.push(d));
    await p.click('[data-act=save]'); await p.waitForTimeout(400 * (files.length + 2));
    ok(dl.length === files.length, `${mid}: ${dl.length} files downloaded`);
    for (const d of dl) {
      const f = await d.path(), g = fs.readFileSync(f, 'utf8'), name = d.suggestedFilename();
      const prog = sim.parseProgram(g);
      const words = new Set(); for (const L of g.split('\n')) { const s = L.replace(/\(.*?\)/g, '').replace(/;.*/, ''); for (const m of s.matchAll(/([A-Z])(-?[\d.]+)/g)) words.add(m[1] === 'G' || m[1] === 'M' ? m[1] + (+m[2]) : m[1]); }
      const allowed = mid === 'dnc18' ? 'G0 G1 G4 G17 G21 G40 G49 G54 G80 G90 M3 M5 M30 X Y Z F S P' : 'G0 G1 G4 G17 G21 G90 G94 M2 M3 M5 X Y Z F S P';
      const bad = [...words].filter(w => !allowed.split(' ').includes(w));
      ok(!bad.length && !prog.errors?.length, `${mid}: ${name} uses only supported words${bad.length ? ' BAD: ' + bad : ''}`);
      fs.writeFileSync(`${SH}/${name}`, g);
    }
    // job sheet
    await p.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await p.click('[data-act=print]');
    ok(await p.evaluate(() => window.__printed && document.querySelector('#sheet').innerHTML.length > 1000), `${mid}: job sheet built`);
    await p.emulateMedia({ media: 'print' }); await p.pdf({ path: `${SH}/${mid}-jobsheet.pdf`, format: 'A4' }); await p.emulateMedia({ media: 'screen' });
    ok(!errs.length, `${mid}: no page errors ${errs.join('; ')}`);
    await ctx.close();
  }
  await b.close();
})();
