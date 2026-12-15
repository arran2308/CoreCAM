// Technician PIN and settings, deployed settings, awkward drawings, units, origin, every cut type.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'), path = require('path');
const SH = path.join(__dirname, 'shots'); fs.mkdirSync(SH, { recursive: true });
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const URL = 'file://' + path.join(__dirname, '../dist/corecam.html');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--disable-background-networking', '--disable-component-update'] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 880 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL);
  // ---- technician
  await p.click('#techbtn'); await p.fill('#pin', '0000'); await p.keyboard.press('Enter');
  ok((await p.textContent('#pinmsg')).includes('not right'), 'wrong PIN refused');
  await p.fill('#pin', '1234'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await p.isVisible('.tech'), 'default PIN 1234 opens technician area');
  await p.screenshot({ path: `${SH}/tech-1-machine.png` });
  await p.click('[data-t=materials]'); await p.screenshot({ path: `${SH}/tech-2-materials.png` });
  await p.click('[data-t=cutters]'); await p.screenshot({ path: `${SH}/tech-3-cutters.png` });
  // turn off the 3.175 mm cutter on the Genmitsu: jobs should then use the 2 mm one
  await p.uncheck('[data-cut="0"][data-ck=on]');
  await p.click('[data-t=deploy]'); await p.screenshot({ path: `${SH}/tech-4-deploy.png` });
  await p.fill('#np1', '2468'); await p.fill('#np2', '2468'); await p.click('[data-do=pin]');
  const dl = p.waitForEvent('download'); await p.evaluate(() => { window.showDirectoryPicker = undefined; }); await p.click('[data-do=export]');
  const exp = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'));
  ok(exp.v === 2 && exp.stamp > 0 && exp.machines.genmitsu.cutters[0].on === false, 'settings exported with the change');
  await p.click('[data-do=close]');
  // persisted?
  await p.reload(); await p.click('#techbtn'); await p.fill('#pin', '1234'); await p.keyboard.press('Enter');
  ok(await p.isVisible('#pinmsg') && (await p.textContent('#pinmsg')).includes('not right'), 'old PIN no longer works after change');
  await p.fill('#pin', '2468'); await p.keyboard.press('Enter'); await p.click('[data-do=close]');
  // job with the 3.175 turned off
  await p.click('[data-act=machine][data-id=genmitsu]'); await p.click('[data-act=sample][data-id=keyring]'); await p.click('#next');
  await p.click('[data-act=mat][data-id=acrylic]'); await p.fill('#thick', '3'); await p.click('#next'); await p.click('#next');
  const files = await p.$$eval('.file .t', els => els.map(e => e.textContent));
  ok(files.some(f => f.startsWith('3 mm')) && !files.some(f => f.startsWith('5 mm')), 'cutter choice follows technician settings: ' + files.join(' | '));
  // ---- deployed (site) settings override local ones when newer
  const site = JSON.parse(JSON.stringify(exp)); site.stamp = Date.now() + 1000; site.machines.genmitsu.cutters[0].on = true; site.machines.genmitsu.tabCount = 2;
  await p.addInitScript(s => { window.__ccSite = s; }, JSON.stringify(site));
  await p.reload(); await p.waitForTimeout(200);
  const st = await p.evaluate(() => ({ on: SET.machines.genmitsu.cutters[0].on, tabs: SET.machines.genmitsu.tabCount, site: SET.site }));
  ok(st.on === true && st.tabs === 2 && st.site === site.stamp, 'newer deployed settings applied');
  await p.evaluate(() => { SET.machines.genmitsu.tabCount = 5; saveSettings(); });
  await p.reload(); await p.waitForTimeout(200);
  ok(await p.evaluate(() => SET.machines.genmitsu.tabCount) === 5, 'same deployed file is not applied twice (local change kept)');
  // ---- every cut type on one drawing, both machines
  for (const mid of ['genmitsu', 'dnc18']) {
    await p.evaluate(() => localStorage.clear()); await p.reload();
    await p.evaluate(m => { loadSettings(); for (const c of SET.machines[m].cutters) c.on = true; saveSettings(); }, mid);
    await p.click(`[data-act=machine][data-id=${mid}]`); await p.click('[data-act=sample][data-id=bracket]');
    await p.click('[data-act=unit][data-id=cm]'); ok(Math.round(await p.evaluate(() => S.size[0])) === 1200, `${mid}: units change size (cm)`);
    await p.click('[data-act=unit][data-id=mm]');
    await p.click('[data-act=origin][data-id=center]'); await p.click('#next');
    await p.click('[data-act=mat][data-id=alu]'); await p.fill('#thick', '6'); await p.click('#next');
    const names = await p.$$eval('.grp .nm', els => els.map(e => e.textContent));
    const gi = re => names.findIndex(n => re.test(n));
    await p.click(`[data-act=cut][data-id="${gi(/circle Ø22/)}"][data-cut=pocket]`);
    await p.click(`[data-act=cut][data-id="${gi(/inner shape/)}"][data-cut=vcarve]`);
    await p.click(`[data-act=cut][data-id="${gi(/4 × circle/)}"][data-cut=chamfer]`);
    await p.screenshot({ path: `${SH}/${mid}-allcuts-cuts.png` });
    await p.click('#next');
    const fl = await p.$$eval('.file .t', els => els.map(e => e.textContent));
    ok(fl.length >= 2, `${mid}: all cut types → ${fl.join(' | ')}`);
    await p.screenshot({ path: `${SH}/${mid}-allcuts-cutters.png` });
    await p.click('#next'); await p.$eval('#scrub', e => { e.value = 1000; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
    await p.screenshot({ path: `${SH}/${mid}-allcuts-preview.png` });
    const g = await p.evaluate(() => S.results.map(r => r.out.gcode));
    // centre origin: the part spans negative and positive X
    const xs = g.join('\n').match(/X-?[\d.]+/g).map(v => +v.slice(1));
    ok(Math.min(...xs) < -50 && Math.max(...xs) > 50, `${mid}: centre origin puts zero in the middle (${Math.min(...xs)} … ${Math.max(...xs)})`);
  }
  // ---- supplied cutters: 5 mm 2-flute and 3 mm 4-flute, chosen automatically
  await p.evaluate(() => localStorage.clear()); await p.reload();
  const auto = await p.evaluate(() => {
    const sq = (x, y, w, h) => `0\nLWPOLYLINE\n8\n0\n90\n4\n70\n1\n10\n${x}\n20\n${y}\n10\n${x + w}\n20\n${y}\n10\n${x + w}\n20\n${y + h}\n10\n${x}\n20\n${y + h}\n`;
    const dxf = holes => `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${sq(0, 0, 80, 50)}${holes}0\nENDSEC\n0\nEOF\n`;
    const run = (mid, t) => { chooseMachine(mid); loadText(t, 'x'); S.material = mid === 'dnc18' ? 'alu' : 'wood'; S.thickness = 6; go(4);
      return S.results.map(r => `${r.cutter.dia}mm/${r.cutter.flutes}fl`).join(' + '); };
    return {
      lib: SET.machines.genmitsu.cutters.filter(c => c.on).map(c => `${c.dia}/${c.flutes}fl`).join(','),
      big: run('genmitsu', dxf(sq(20, 15, 20, 20))),
      small: run('genmitsu', dxf(sq(20, 15, 20, 20) + sq(55, 20, 4, 4))),
      onlySmall: run('dnc18', dxf(sq(55, 20, 4, 4))),
      vcarveHidden: !cutsFor(S.shapes[0]).includes('vcarve') && !cutsFor(S.shapes[0]).includes('chamfer')
    };
  });
  console.log('     ', JSON.stringify(auto));
  ok(auto.lib === '5/2fl,3/4fl', 'supplied cutters are 5 mm 2-flute and 3 mm 4-flute');
  ok(auto.big === '5mm/2fl', 'big features: 5 mm only');
  ok(auto.small === '3mm/4fl', 'a 4 mm hole: one 3 mm cutter does the whole job (no cutter change)');
  ok(auto.onlySmall === '3mm/4fl', 'DNC18 too');
  ok(auto.vcarveHidden, 'V-carve and chamfer hidden until a technician ticks a V-bit');
  // PCs that saved the old supplied list get the new one; a technician's own list is kept
  const mig = await p.evaluate(() => {
    const old = { v: 2, pin: SET.pin, machines: { genmitsu: { cutters: [{ id: 'g1', type: 'flat', dia: 3.175, flutes: 2, len: 12 }] }, dnc18: { cuttersEdited: true, libv: 1, cutters: [{ id: 'x', type: 'flat', dia: 8, flutes: 3, len: 20 }] } } };
    localStorage.setItem('corecam.v2', JSON.stringify(old)); loadSettings();
    return [SET.machines.genmitsu.cutters.map(c => c.dia).join(','), SET.machines.dnc18.cutters.map(c => c.dia).join(',')];
  });
  ok(mig[0] === '5,3,3.175,6' && mig[1] === '8', 'old untouched list replaced, edited list kept: ' + mig.join(' | '));
  await p.evaluate(() => localStorage.clear()); await p.reload();
  // ---- awkward drawings through the UI
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.click('[data-act=machine][data-id=genmitsu]');
  for (const f of fs.readdirSync(path.join(__dirname, 'fuzz'))) {
    const text = fs.readFileSync(path.join(__dirname, 'fuzz', f), 'utf8');
    const r = await p.evaluate(([t, n]) => {
      try {
        go(1); loadText(t, n); render();
        const res = { shapes: S.shapes.length, err: S.loadError, size: S.size.map(v => Math.round(v)) };
        if (S.shapes.length && !blocking(1).length) {
          S.material = 'wood'; S.thickness = 6; go(3); go(4); go(5); go(6);
          res.step = S.step; res.files = S.results.length; res.block = blocking(S.step).map(x => x[2]).slice(0, 1);
        } else res.block = blocking(1).map(x => x[2]).slice(0, 1);
        return res;
      } catch (e) { return { crash: e.message }; }
    }, [text, f]);
    ok(!r.crash, `${f}: ${JSON.stringify(r)}`);
  }
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join('; '));
  // ---- narrow window
  await p.setViewportSize({ width: 820, height: 900 }); await p.evaluate(() => { loadText(SAMPLES.keyring, 'k'); S.material = 'wood'; S.thickness = 6; go(3); });
  await p.screenshot({ path: `${SH}/narrow-cuts.png` });
  await b.close();
})();
