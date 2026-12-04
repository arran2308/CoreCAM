const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const OUT = __dirname + '/img/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  const shot = (n, clip) => page.screenshot({ path: OUT + n + '.png', clip });
  const until = async (fn, ms = 20000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) return false; await page.waitForTimeout(150); } return true; };
  await page.goto('file://' + __dirname + '/../dist/corecam.html');
  await page.waitForSelector('.modal'); await shot('welcome'); await page.click('.modal [data-i="0"]');
  await page.click('#sample'); await page.waitForTimeout(300); await shot('01-import');
  await page.click('#next'); await page.click('[data-mat="wood"]'); await set('#thick', 6); await shot('02-material');
  await page.click('#next'); await shot('03-tools');
  await page.click('#addTool'); await page.click('[data-ttype="vbit"]'); await page.waitForTimeout(200); await shot('03b-tools-vbit');
  await page.click('[data-tsel="0"]');
  await page.click('#next');
  const rows = await page.$$eval('.crow', l => l.map(x => x.textContent));
  const gi = rows.findIndex(t => /22 × 22/.test(t));
  await page.selectOption(`[data-gop="${gi}"]`, 'pocket'); await set(`[data-gdepth="${gi}"]`, 3);
  await page.click('#finOn'); await page.waitForTimeout(200); await shot('04-operations');
  await page.click('#next'); await page.waitForTimeout(2500); await shot('05-simulate-3d');
  await page.click('#vstock'); await page.$eval('#simr', el => { el.value = 650; el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(500); await shot('05b-simulate-material');
  await page.click('#v2'); await page.$eval('#simr', el => { el.value = 650; el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(200); await shot('05c-simulate-2d');
  await page.click('#v3'); await page.click('#saveFiles'); await page.waitForTimeout(200);
  for (const k of await page.$$eval('.modal [data-check]', l => l.map(x => x.dataset.check))) await page.click(`.modal [data-check="${k}"]`);
  await shot('06-export'); await page.click('.modal [data-i="0"]');
  await page.click('#next'); await page.waitForTimeout(500); await shot('10-machine-overview');
  await page.click('#mConn'); await page.waitForSelector('[data-simspeed="20"]'); await page.click('[data-simspeed="20"]'); await until(async () => !!(await page.$('.note.error'))); await page.waitForTimeout(300); await shot('11-alarm');
  await page.click('.note.error [data-cmd="$H"]'); await until(async () => (await page.$eval('#mState', e => e.textContent)) === 'Idle'); await page.waitForTimeout(300);
  await page.click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await page.dispatchEvent('[data-jog="-1,-1,0"]', 'pointerdown'); await page.waitForTimeout(600); }
  await page.click('[data-step="10"]'); for (const d of ['-1,0,0', '0,-1,0', '0,0,-1']) { await page.dispatchEvent(`[data-jog="${d}"]`, 'pointerdown'); await page.waitForTimeout(500); }
  await page.click('[data-zero="XY"]'); await page.waitForTimeout(400);
  await shot('12-left-panel', { x: 0, y: 56, width: 1440, height: 844 });
  await page.click('[data-sec="zerom"] summary'); await set('#mPlate', 0); await page.click('#mProbe'); await page.waitForTimeout(200); await shot('14-probe-dialog'); await page.click('.modal [data-i="1"]');
  await until(async () => !(await page.$('#mProbe[disabled]'))); await set('#mPlate', 12.15);
  await page.click('[data-load="1"]'); await page.waitForTimeout(300);
  await page.click('#mStart'); await page.waitForTimeout(200); await shot('15-start-confirm'); await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(2500); await shot('16-running');
  await page.click('[data-tab="console"]'); await page.fill('#mCmd', '$G'); await page.press('#mCmd', 'Enter'); await page.waitForTimeout(500); await shot('17-console', { x: 1040, y: 56, width: 400, height: 844 });
  await page.click('[data-tab="program"]');
  await until(async () => /Finished/.test(await page.$eval('#mPInfo', e => e.textContent).catch(() => '')), 120000);
  // multi-file job for the tool change screen
  await page.click('#modeJob'); await page.click('[data-go="2"]'); await page.click('[data-tsel="1"]'); await page.click('[data-ttype="flat"]'); await set('#dia', 2); await set('#len', 8);
  await page.click('[data-tsel="0"]'); await set('#dia', 6); await set('#len', 22);
  await page.click('[data-go="3"]'); await page.click('#next'); await page.waitForTimeout(2500); await page.click('#next'); await page.waitForTimeout(400);
  await page.click('#mStart'); await page.click('.modal [data-i="1"]');
  await until(async () => !!(await page.$('#mNextFile')), 120000); await page.waitForTimeout(300); await shot('18-toolchange', { x: 1040, y: 56, width: 400, height: 620 });
  await page.click('[data-tab="more"]'); await page.click('[data-sec="hm"] summary'); await shot('19-heightmap', { x: 1040, y: 56, width: 400, height: 700 });
  await page.click('[data-sec="hm"] summary'); await page.click('[data-sec="gs"] summary'); await page.click('#mReadSet'); await page.waitForTimeout(700); await shot('20-grbl-settings', { x: 1040, y: 56, width: 400, height: 844 });
  await page.click('#openSettings'); await page.waitForTimeout(200); await shot('21-machine-settings');
  await page.click('#closeSettings');
  // guidance panel
  await page.click('#guideBtn'); await page.waitForTimeout(400); await shot('22-guide');
  await browser.close();
  console.log('done');
})();
