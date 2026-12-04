const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__f = { n: 0, ms: 0, pos: [] }; const oa = CanvasRenderingContext2D.prototype.arc; CanvasRenderingContext2D.prototype.arc = function (x, y, r, ...k) { if (this.canvas.id === 'mcv' && r === 5) window.__f.pos.push([+x.toFixed(2), +y.toFixed(2)]); return oa.call(this, x, y, r, ...k); }; const o = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas.id === 'mcv' && a[0].width && a[1] === 0 && !this.__b) { window.__f.n += 0.5; } return o.apply(this, a); };
  });
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i="0"]');
  await page.click('#sample');
  for (let i = 0; i < 3; i++) await page.click('#next');
  const rows = await page.$$eval('.crow', l => l.map(x => x.textContent)); const gi = rows.findIndex(t => /22 × 22/.test(t));
  await page.selectOption(`[data-gop="${gi}"]`, 'pocket');
  await page.click('#next'); await page.waitForTimeout(2500); await page.click('#next'); await page.waitForTimeout(400);
  await page.click('#mConn'); await page.waitForTimeout(800);
  await page.click('[data-cmd="$H"]'); await page.waitForTimeout(3000);
  await page.click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await page.click('[data-jog="-1,-1,0"]'); await page.waitForTimeout(600); } await page.click('[data-step="10"]'); await page.click('[data-jog="0,0,-1"]'); await page.waitForTimeout(800); await page.click('[data-sec="zerom"] summary'); await page.click('[data-zero="XYZ"]'); await page.waitForTimeout(300);
  await page.click('#mStart'); await page.waitForTimeout(300);
  const m = await page.$('.modal'); if (m) await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(1500);
  const a = await page.evaluate(() => window.__f.n); const t0 = Date.now();
  // track the tool dot position on screen by sampling the canvas twice per rAF period is hard; count frames instead
  await page.waitForTimeout(3000);
  const b = await page.evaluate(() => window.__f.n);
  console.log('machine view frames per second while running:', ((b - a) / ((Date.now() - t0) / 1000)).toFixed(1));
  const pos = await page.evaluate(() => window.__f.pos.slice(-120)); let mv = 0; for (let i = 1; i < pos.length; i++) if (pos[i][0] !== pos[i - 1][0] || pos[i][1] !== pos[i - 1][1]) mv++;
  console.log('frames where the tool moved:', mv, 'of', pos.length - 1);
  console.log('state', await page.$eval('#mState', e => e.textContent), '| lines', await page.$eval('#mPInfo', e => e.textContent));
  await page.screenshot({ path: 'shots/fps-running.png' });
  console.log('ERRORS', errors); await browser.close();
})();
