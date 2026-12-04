const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]'); await page.waitForTimeout(200);
  await page.click('#sample'); await page.click('#next'); await page.click('[data-mat="wood"]');
  await page.click('#next'); await page.click('#next');
  const idx = (await page.$$eval('.crow', l => l.map(x => x.textContent))).findIndex(t => /22 × 22/.test(t));
  await page.selectOption(`[data-gop="${idx}"]`, 'pocket');
  await page.click('#next'); await page.waitForTimeout(2000);
  await page.screenshot({ path: 'shots/s1-3d-default.png' });
  await page.click('#vstock'); await page.waitForTimeout(300);
  await page.$eval('#simr', el => { el.value = 450; el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/s2-stock-mid.png' });
  await page.$eval('#simr', el => { el.value = 1000; el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(300);
  const t0 = Date.now();
  await page.$eval('#simr', el => { el.value = 999; el.dispatchEvent(new Event('input')); });
  await page.screenshot({ path: 'shots/s3-stock-end.png' });
  console.log('full carve+render ms', Date.now() - t0);
  // orbit right: model should rotate with the mouse
  const box = await page.$eval('#cv', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.mouse.move(box[0] + 200, box[1] + 40, { steps: 6 }); await page.mouse.up();
  await page.screenshot({ path: 'shots/s4-orbit.png' });
  console.log('ERRORS', errors);
  await browser.close();
})();
