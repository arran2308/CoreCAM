const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  for (const vp of [{ width: 1440, height: 900, tag: 'desk' }, { width: 390, height: 844, tag: 'phone' }, { width: 1440, height: 900, tag: 'dark', dark: true }]) {
    const page = await browser.newPage({ viewport: vp, acceptDownloads: true, colorScheme: vp.dark ? 'dark' : 'light' });
    page.on('pageerror', e => errors.push(vp.tag + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_/.test(m.text())) errors.push(vp.tag + ' console: ' + m.text()); });
    const shot = async n => page.screenshot({ path: `shots/${vp.tag}-${n}.png` });
    const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
    await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]');
    await page.waitForTimeout(300);
    await page.click('#sample'); await page.waitForTimeout(200);
    await shot('1-import');
    await page.click('#next');
    await page.click('[data-mat="alu"]');
    await set('#thick', 6);
    await page.click('#next');
    // T1: 10 mm end mill, too big for the 8 mm holes
    await set('#dia', 10); await set('#len', 22);
    await shot('3a-tool1');
    await page.click('[data-docstep="1"]');
    const doc1 = await page.$eval('#doc', e => e.value);
    await page.click('#addTool');
    await shot('3b-tool2');
    const doc2 = await page.$eval('#doc', e => e.value);
    console.log(vp.tag, 'T1 depth/pass after +', doc1, ' T2 default depth/pass', doc2);
    await page.click('#next');
    const rows = await page.$$eval('.crow', ls => ls.map(l => l.querySelector('.cl').textContent + ' = ' + l.querySelector('[data-gop]').value + (l.querySelector('[data-gtool]') ? ' ' + l.querySelector('[data-gtool]').value : '')));
    console.log(vp.tag, rows.join(' | '));
    await page.click('#finOn');
    await shot('4-ops');
    await page.click('#next');
    await page.waitForTimeout(2500);
    await shot('5-sim');
    await page.$eval('#simr', el => { el.value = 700; el.dispatchEvent(new Event('input')); });
    await page.click('#v3'); await page.waitForTimeout(100);
    await shot('5b-3d');
    // orbit
    const box = await page.$eval('#cv', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.mouse.move(box[0] + 160, box[1] - 60, { steps: 5 }); await page.mouse.up();
    await shot('5c-3d-orbit');
    const got = [];
    page.on('download', d => got.push(d));
    await page.click('#saveFiles');
    const keys = await page.$$eval('.modal [data-check]', l => l.map(x => x.dataset.check));
    console.log(vp.tag, 'save disabled before ticks:', await page.$eval('.modal [data-i="1"]', b => b.disabled));
    for (const k of keys) await page.click(`.modal [data-check="${k}"]`);
    await shot('6-export');
    if (vp.tag === 'desk') {
      await page.click('.modal [data-i="1"]');
      await page.waitForTimeout(2000);
      for (const [i, d] of got.entries()) await d.saveAs(__dirname + `/shots/out${i + 1}.nc`);
      console.log('downloads', got.map(d => d.suggestedFilename()));
    } else await page.click('.modal [data-i="0"]');
    await page.click('#next'); await page.waitForTimeout(400); await shot('7-machine');
    await page.close();
  }
  console.log('ERRORS', errors);
  await browser.close();
})();
