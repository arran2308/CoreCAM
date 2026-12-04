// Broad automated walk-through: loads tricky drawings and pokes every control, reporting errors and odd states.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
const only = process.argv[2];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const page = await ctx.newPage();
  const issues = [];
  let where = 'start';
  page.on('pageerror', e => issues.push(`[${where}] PAGE ERROR ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`[${where}] console.${m.type()} ${m.text().slice(0, 200)}`); });
  page.on('dialog', d => { issues.push(`[${where}] browser dialog ${d.message()}`); d.dismiss(); });
  const step = async (name, fn) => { where = name; try { await fn(); } catch (e) { issues.push(`[${name}] ACTION FAILED ${e.message.split('\n')[0]} ${(e.message.match(/waiting for locator\('([^']+)'/) || [])[1] || ''}`); await page.screenshot({ path: 'shots/x-fail-' + name.replace(/[^a-z0-9]+/gi, '_') + '.png' }); } await check(name); };
  const check = async (name) => {
    if (process.env.STATE) console.log('   state after', name, '→', await page.evaluate(() => (document.querySelector('#mState')?.textContent || '-') + ' | ' + [...document.querySelectorAll('.cons .err, .cons .alarm')].slice(-2).map(e => e.textContent).join(' / ')));
    const r = await page.evaluate(() => {
      const bad = [];
      const txt = document.body.innerText;
      for (const w of ['NaN', 'undefined', 'Infinity', '[object Object]', 'null mm']) if (txt.includes(w)) { const i = txt.indexOf(w); bad.push(`text "${w}": …${txt.slice(Math.max(0, i - 60), i + 30).replace(/\n/g, ' ')}…`); }
      for (const el of document.querySelectorAll('input')) if (/NaN|undefined/.test(el.value)) bad.push(`input ${el.id || el.name} = ${el.value}`);
      // anything poking out sideways
      const W = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > W + 2) bad.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${W}`);
      for (const sel of ['#panel', '#mleft', '#mright', '.mbar']) { const el = document.querySelector(sel); if (el && el.offsetParent && el.scrollWidth > el.clientWidth + 2) bad.push(`${sel} overflows sideways ${el.scrollWidth} > ${el.clientWidth}`); }
      return bad;
    });
    for (const b of r) issues.push(`[${name}] ${b}`);
  };
  const click = async (sel, opt) => { await page.click(sel, { timeout: 3000, ...opt }); await page.waitForTimeout(60); };
  const fill = async (sel, v) => { await page.fill(sel, String(v), { timeout: 3000 }); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(60); };
  const load = async f => { await page.setInputFiles('#file', __dirname + '/fuzz/' + f); await page.waitForTimeout(400); };
  const shot = n => page.screenshot({ path: `shots/x-${n}.png` });

  await page.goto('file://' + __dirname + '/dist/corecam.html');
  await page.waitForSelector('.modal'); await click('.modal [data-i="0"]');

  if (!only || only === 'dxf') {
    for (const f of fs.readdirSync(__dirname + '/fuzz').filter(f => f.endsWith('.dxf'))) {
      await step('dxf ' + f, async () => {
        await click('[data-go="0"]').catch(() => {});
        await load(f);
        const info = await page.evaluate(() => ({ err: document.querySelector('#panel .note.error')?.innerText, card: document.querySelector('.filecard small')?.innerText, notes: [...document.querySelectorAll('#panel .note')].map(n => n.innerText.slice(0, 120)) }));
        console.log(f.padEnd(18), JSON.stringify(info).slice(0, 300));
        if (await page.$('#next:not([disabled])')) {
          for (let i = 0; i < 4; i++) { if (await page.$('#next[disabled]')) break; await click('#next'); }
          await page.waitForTimeout(f === 'many-holes.dxf' || f === 'gear.dxf' ? 4000 : 1500);
          const p = await page.evaluate(() => ({ step: document.querySelector('.steps .on .lbl')?.textContent, time: document.querySelector('.time')?.innerText.replace(/\n/g, ' ').slice(0, 80), warn: [...document.querySelectorAll('#panel .note')].map(n => n.innerText.slice(0, 100)) }));
          console.log('   →', JSON.stringify(p).slice(0, 400));
          await shot('dxf-' + f.replace('.dxf', ''));
        }
      });
    }
  }

  if (!only || only === 'setup') {
    await step('load sample', async () => { await click('[data-go="0"]'); await click('#pick').catch(() => {}); await load('../bracket-sample.dxf'); });
    for (const u of ['in', 'cm', 'mm']) await step('unit ' + u, () => click(`[data-unit="${u}"]`));
    for (const o of ['center', 'bl']) await step('origin ' + o, () => click(`[data-origin="${o}"]`));
    await step('to material', () => click('#next'));
    for (const m of ['alu', 'hdpe', 'acrylic', 'wood']) await step('mat ' + m, () => click(`[data-mat="${m}"]`));
    for (const v of ['0', '-2', '', 'abc', '300', '0.05', '6']) await step('thick ' + v, () => fill('#thick', v));
    for (const c of ['lr', 'fb', 'all', 'none', 'auto']) await step('clamp ' + c, () => click(`[data-clamp="${c}"]`));
    await step('to tools', () => click('#next'));
    for (const t of ['vbit', 'chamfer', 'bull', 'flat']) await step('tool ' + t, async () => { await click(`[data-ttype="${t}"]`); });
    for (const [id, v] of [['dia', 0], ['dia', 50], ['dia', 0.3], ['dia', 3.175], ['flutes', 0], ['flutes', 9], ['flutes', 2], ['len', 0.1], ['len', 12], ['doc', 0], ['doc', 20], ['doc', 1]]) await step(`field ${id}=${v}`, () => fill('#' + id, v));
    await step('doc stepper', async () => { await click('[data-docstep="1"]'); await click('[data-docstep="-1"]'); await click('[data-docstep="-1"]'); });
    await step('doc reset', () => click('#docReset'));
    await step('feeds open', () => click('#dFeeds summary'));
    await step('adv on', () => click('#adv'));
    for (const k of ['rpm', 'feed', 'plunge', 'stepdown', 'stepover']) await step('ov ' + k, async () => { if (await page.$('#ov_' + k)) { await fill('#ov_' + k, 0); await fill('#ov_' + k, 99999); } });
    await step('ramp toggles', async () => { await click('[data-ramp="0"]'); await click('[data-ramp="1"]'); });
    await step('reset feeds', () => click('#resetFeeds'));
    await step('adv off', () => click('#adv'));
    await step('add tool', async () => { await click('#addTool'); await click('[data-ttype="vbit"]'); await fill('#dia', 6); });
    await step('add tool 3', async () => { await click('#addTool'); await fill('#dia', 1); });
    await step('switch tabs', async () => { await click('[data-tsel="0"]'); await click('[data-tsel="2"]'); await click('[data-tsel="1"]'); });
    await step('to cuts', () => click('#next'));
    const groups = await page.$$eval('[data-gop]', l => l.map(s => [s.dataset.gop, [...s.options].map(o => o.value)]));
    for (const [gi, opts] of groups) for (const o of opts) await step(`group ${gi} → ${o}`, async () => { await page.selectOption(`[data-gop="${gi}"]`, o); await page.waitForTimeout(80); if (await page.$(`[data-gdepth="${gi}"]`)) { await fill(`[data-gdepth="${gi}"]`, 99); await fill(`[data-gdepth="${gi}"]`, 1.5); } if (await page.$(`[data-gwidth="${gi}"]`)) { await fill(`[data-gwidth="${gi}"]`, 50); await fill(`[data-gwidth="${gi}"]`, 1); } if (await page.$(`[data-gtool="${gi}"]`)) { const tv = await page.$$eval(`[data-gtool="${gi}"] option`, l => l.map(o => o.value)); for (const v of tv) if (v) await page.selectOption(`[data-gtool="${gi}"]`, v); } });
    await step('reset ops', async () => { for (const [gi, opts] of groups) await page.selectOption(`[data-gop="${gi}"]`, opts.includes('inside') && gi !== '0' ? 'inside' : opts[1] || opts[0]); });
    await step('finish/tabs', async () => { await click('#finOn'); await fill('#finLeave', 0); await fill('#finLeave', 0.3); await click('#tabsOn'); await click('#tabsOn'); });
    await step('row + canvas clicks', async () => { await click('.crow .cl'); const b = await page.$('#cv'); const bb = await b.boundingBox(); for (let i = 0; i < 8; i++) await page.mouse.click(bb.x + bb.width * (0.2 + i * 0.08), bb.y + bb.height * 0.5); });
    await step('to preview', async () => { await click('#next'); await page.waitForTimeout(3000); });
    await shot('preview');
    await step('views', async () => { for (const v of ['#v2', '#v3', '#vstock', '#vtop', '#vz', '#vz', '#vz', '#v3']) { await click(v); await page.waitForTimeout(250); } });
    await step('play/scrub', async () => { await click('#play'); await page.waitForTimeout(1500); await click('#play'); for (const v of [0, 500, 1000, 250]) await page.$eval('#simr', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, v); });
    await step('orbit/zoom', async () => { const bb = await (await page.$('#cv')).boundingBox(); await page.mouse.move(bb.x + 300, bb.y + 300); await page.mouse.down(); await page.mouse.move(bb.x + 500, bb.y + 250, { steps: 8 }); await page.mouse.up(); for (let i = 0; i < 10; i++) await page.mouse.wheel(0, i < 5 ? -300 : 400); await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.move(bb.x + 200, bb.y + 200, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Shift'); await page.mouse.dblclick(bb.x + 300, bb.y + 300); });
    await step('simsel pills', async () => { for (const p of await page.$$eval('[data-simsel]', l => l.map(x => x.dataset.simsel))) await click(`[data-simsel="${p}"]`); });
    await step('details + name', async () => { await click('#dDetails summary'); await fill('#fname', '  my/bad:name*?  '); await click('[data-copy="0"]'); });
    await step('save flow cancel', async () => { await click('#saveFiles'); await click('.modal [data-i="0"]'); });
    await step('save flow', async () => { const dl = []; page.on('download', d => dl.push(d.suggestedFilename())); await click('#saveFiles'); for (const k of await page.$$eval('.modal [data-check]', l => l.map(x => x.dataset.check))) await click(`.modal [data-check="${k}"]`); await click('.modal [data-i="1"]'); await page.waitForTimeout(1500); console.log('downloads:', dl); });
    await step('back through steps', async () => { for (let i = 0; i < 4; i++) await click('#back'); for (let i = 0; i < 4; i++) await click('#next'); });
    await step('stepper jumps', async () => { for (const g of [2, 0, 4, 1, 3, 4]) { await click(`[data-go="${g}"]`); await page.waitForTimeout(150); } });
    await step('remove tools', async () => { await click('[data-go="2"]'); await click('[data-tsel="2"]'); await click('#delTool'); await click('[data-tsel="1"]'); await click('#delTool'); await click('[data-go="4"]'); await page.waitForTimeout(1500); });
    await step('settings dialog', async () => { await click('#openSettings'); const ids = await page.$$eval('#settings input[data-set][type=number]', l => l.map(x => x.dataset.set)); for (const id of ids) await fill(`[data-set="${id}"]`, 0); for (const k of ['dial']) await fill(`[data-set="${k}"]`, 'abc'); await shot('settings-zero'); await click('#closeSettings'); await page.waitForTimeout(500); });
    await step('after zero settings', async () => { await click('[data-go="4"]'); await page.waitForTimeout(2000); });
    await shot('after-zero-settings');
    await step('restore defaults', async () => { await click('#openSettings'); await click('#resetSet'); await click('#closeSettings'); await page.waitForTimeout(300); });
    await step('guide', async () => { await click('#guideBtn'); for (let i = 0; i < 6; i++) { const n = await page.$('#gNext'); if (n) await n.click().catch(() => {}); await page.waitForTimeout(100); } await click('#guideBtn'); });
    await step('dark mode', async () => { await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(400); await shot('dark-preview'); await page.emulateMedia({ colorScheme: 'light' }); });
    for (const [w, h] of [[390, 844], [820, 1180], [1100, 700], [1920, 1080]]) await step(`resize ${w}x${h}`, async () => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400); for (const g of [0, 1, 2, 3, 4]) { await click(`[data-go="${g}"]`); await page.waitForTimeout(200); await check(`size ${w} step ${g}`); } await shot(`size-${w}`); });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  if (!only || only === 'machine') {
    await step('machine: from job', async () => { if (only) { await click('#sample'); for (let i = 0; i < 4; i++) await click('#next'); } await click('[data-go="4"]').catch(() => {}); await page.waitForTimeout(1500); await click('#next'); await page.waitForTimeout(400); });
    await step('connect sim', async () => { await page.selectOption('#mPort', 'sim').catch(() => {}); await click('#mConn'); await page.waitForTimeout(900); await click('[data-simspeed="20"]'); });
    await step('jog in alarm', async () => { await click('[data-jog="1,0,0"]').catch(() => {}); });
    await step('home', async () => { await click('.malarm [data-cmd="$H"]'); await page.waitForTimeout(2500); await click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await click('[data-jog="-1,-1,0"]'); await page.waitForTimeout(700); } });
    await step('hard limit', async () => { await click('[data-step="50"]'); await click('[data-jog="0,0,1"]'); await page.waitForTimeout(1500); await shot('hardlimit'); if (await page.$('.malarm')) await click('.malarm [data-cmd="$H"]'); await page.waitForTimeout(2500); for (let i = 0; i < 3; i++) { await click('[data-jog="-1,-1,0"]'); await page.waitForTimeout(700); } });
    for (const st of ['0.01', '0.1', '1', '10', '50']) await step('jog step ' + st, async () => { await click(`[data-step="${st}"]`); for (const d of ['1,0,0', '0,1,0', '-1,-1,0', '0,0,1', '0,0,-1']) { await click(`[data-jog="${d}"]`); await page.waitForTimeout(80); } });
    await step('jog hold', async () => { await click('[data-step="cont"]'); const b = await page.$('[data-jog="1,0,0"]'); const bb = await b.boundingBox(); await page.mouse.move(bb.x + 5, bb.y + 5); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(300); await click('[data-step="10"]'); });
    await step('keyboard jog', async () => { await click('[data-sec="jogm"] summary'); await click('#mKbd'); for (const k of ['ArrowLeft', 'ArrowUp', 'PageUp', 'ArrowRight', 'ArrowDown', 'PageDown']) { await page.keyboard.press(k); await page.waitForTimeout(80); } await click('#mKbd'); await fill('#mJogXY', 0); await fill('#mJogXY', 3000); });
    await step('zero + probe', async () => { await page.waitForTimeout(1500); if (await page.$('.malarm')) { await click('.malarm [data-cmd="$X"]'); } await click('[data-cmd="$H"]'); await page.waitForTimeout(2500); await click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await click('[data-jog="-1,-1,0"]'); await page.waitForTimeout(700); } await click('[data-step="10"]'); for (const d of ['0,0,-1','0,0,-1']) { await click('[data-jog="' + d + '"]'); await page.waitForTimeout(400); } await click('[data-zero="XY"]'); await click('[data-sec="zerom"] summary'); await fill('#mPlate', 12.15); await click('#mProbe'); await page.waitForTimeout(400); const m = await page.$('.modal [data-i="1"]'); if (m) await m.click(); await page.waitForTimeout(3000); });
    await step('zero each', async () => { for (const a of ['X', 'Y', 'Z', 'XYZ']) await click(`[data-zero="${a}"]`); });
    await step('go to xy0 / raise', async () => { await click('[data-block^="G90 G0 Z5&#10;"], [data-block*="X0 Y0"]'); await page.waitForTimeout(800); });
    await step('router/overrides', async () => { await click('[data-sec="ovr"] summary'); for (const r of await page.$$eval('[data-rt]', l => l.map(x => x.dataset.rt))) await click(`[data-rt="${r}"]`); });
    await step('quick commands', async () => { await click('[data-sec="user"] summary'); for (const u of await page.$$eval('[data-user]', l => l.map(x => x.dataset.user))) { await click(`[data-user="${u}"]`); await page.waitForTimeout(300); } await click('#mEditUser'); await page.waitForTimeout(300); await shot('user-edit'); const c = await page.$('.modal [data-i="0"]'); if (c) await c.click(); });
    await step('console', async () => { await click('[data-tab="console"]'); for (const c of ['$$', '$#', '$G', 'G0 X5', 'BOGUS', '$I', '']) { await fill('#mCmd', c); await page.keyboard.press('Enter'); await page.waitForTimeout(200); } await click('#mShowSt'); await page.waitForTimeout(500); await click('#mShowSt'); await click('#mClear'); });
    await step('more tab', async () => { await click('[data-tab="more"]'); await click('[data-sec="gs"] summary'); await click('#mReadSet'); await page.waitForTimeout(1200); await click('#mUseSet').catch(() => {}); await click('[data-sec="hm"] summary'); });
    await step('material view', async () => { await click('[data-mshow="material"]'); await page.waitForTimeout(400); await click('#mReset'); await click('#mTop'); await click('#mFit'); });
    await step('check mode', async () => { await click('[data-tab="program"]'); await click('#mCheck'); await page.waitForTimeout(300); const m = await page.$('.modal [data-i="1"]'); if (m) await m.click(); await page.waitForTimeout(5000); });
    await step('run, pause, resume, stop', async () => { await click('[data-zero="XYZ"]').catch(() => {}); await click('#mStart'); await page.waitForTimeout(300); const m = await page.$('.modal [data-i="1"]'); if (m) await m.click(); await page.waitForTimeout(2500); await click('#mPause'); await page.waitForTimeout(800); await shot('paused'); await click('#mPause'); await page.waitForTimeout(1500); await click('#mStop').catch(() => click('#mStop')); await page.waitForTimeout(800); const m2 = await page.$('.modal [data-i="1"]'); if (m2) await m2.click(); await page.waitForTimeout(800); });
    await shot('after-stop');
    await step('recover after stop', async () => { const u = await page.$('[data-cmd="$X"]'); if (u) await u.click(); await page.waitForTimeout(500); });
    await step('open gcode file', async () => { fs.writeFileSync('/tmp/t.nc', 'G21 G90\nG0 Z5\nG0 X10 Y10\nM3 S10000\nG1 Z-1 F200\nG2 X20 Y10 I5 J0 F600\nG1 X20 Y20\nG3 X10 Y20 R5\nG1 X10 Y10\nG0 Z5\nM5\nM30\n'); await page.setInputFiles('#gfile', '/tmp/t.nc'); await page.waitForTimeout(500); });
    await step('edit program', async () => { await click('#mEdit'); await page.waitForTimeout(300); await shot('editor'); await click('#mEdit'); });
    await step('run opened file', async () => { await click('[data-zero="XYZ"]').catch(() => {}); await click('#mStart'); await page.waitForTimeout(300); const m = await page.$('.modal [data-i="1"]'); if (m) await m.click(); await page.waitForTimeout(4000); });
    await shot('opened-file');
    await step('heightmap probe', async () => { await click('[data-tab="more"]'); await page.waitForTimeout(200); const b = await page.$('#mHmProbe'); if (b) { await b.click(); await page.waitForTimeout(300); const m = await page.$('.modal [data-i="1"]'); if (m) await m.click(); await page.waitForTimeout(8000); } await shot('hm'); });
    await step('disconnect/reconnect', async () => { await click('#mDisc'); await page.waitForTimeout(400); await click('#mConn'); await page.waitForTimeout(900); });
    await step('back to setup', async () => { await click('#modeJob'); await page.waitForTimeout(300); await click('#modeMachine'); });
    for (const [w, h] of [[390, 844], [900, 1100]]) await step(`machine size ${w}`, async () => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400); await shot(`machine-${w}`); });
  }
  console.log('\nISSUES (' + issues.length + '):\n' + [...new Set(issues)].join('\n'));
  await browser.close();
})();
