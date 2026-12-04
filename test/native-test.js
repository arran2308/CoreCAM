// Simulates the macOS WKWebView bridge in Chrome to test the page's native code paths
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const stored = JSON.stringify({ v: 5, machine: 'Test Mac Router', accel: 33 });
  await page.addInitScript(s => {
    window.__msgs = [];
    window.__rrNative = { settings: s };
    window.webkit = { messageHandlers: { rr: { postMessage: m => { window.__msgs.push(m); return Promise.resolve(m.action === 'save' ? 'saved' : 'ok'); } } } };
  }, stored);
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]');
  await page.waitForTimeout(300);
  // open a file the way the Dock / Open menu does
  const dxf = fs.readFileSync(__dirname + '/bracket-sample.dxf', 'utf8');
  await page.evaluate(([t, n]) => window.__rrOpen(t, n), [dxf, 'dock-bracket.dxf']);
  const shapes = await page.$$eval('table.kv td', t => t.map(x => x.textContent).join(' | '));
  console.log('opened:', shapes.slice(0, 80));
  await page.click('#openSettings');
  const mname = await page.$eval('[data-set="machine"]', e => e.value);
  const acc = await page.$eval('[data-set="accel"]', e => e.value);
  console.log('settings from native store:', mname, acc);
  await page.fill('[data-set="machine"]', 'Renamed'); await page.dispatchEvent('[data-set="machine"]', 'change');
  await page.click('#closeSettings');
  for (let i = 0; i < 4; i++) { await page.click('#next'); await page.waitForTimeout(i === 3 ? 1500 : 150); }
  const ext = await page.$eval('#fname + span', e => e.textContent);
  await page.click('#dDetails summary'); await page.click('[data-copy="0"]');
  await page.click('#saveFiles');
  for (const k of await page.$$eval('.modal [data-check]', l => l.map(x => x.dataset.check))) await page.click(`.modal [data-check="${k}"]`);
  await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(300);
  const msgs = await page.evaluate(() => window.__msgs.map(m => ({ action: m.action, filename: m.filename, len: (m.data || '').length, head: (m.data || '').slice(0, 30) })));
  console.log('ext shown:', ext);
  console.log(msgs);
  console.log('ERRORS', errors);
  await browser.close();
})();
