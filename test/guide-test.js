const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  const gtitle = () => page.$eval('#guide h4', e => e.textContent).catch(() => '(hidden)');
  const gpos = () => page.$eval('#guide .gtop span', e => e.textContent).catch(() => '');
  const hl = () => page.$eval('.g-hl', e => e.id || e.className.split(' ')[0]).catch(() => 'none');
  const until = async (fn, ms = 15000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) return false; await page.waitForTimeout(150); } return true; };
  await page.goto('file://' + __dirname + '/dist/corecam.html');
  await page.waitForSelector('.modal');
  await page.screenshot({ path: 'shots/g0-welcome.png' });
  await page.check('#gNoAsk');
  await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(300);
  console.log('import guide:', await gpos(), '|', await gtitle(), '| highlight', await hl());
  await page.screenshot({ path: 'shots/g1-import.png' });
  await page.click('#sample'); await page.waitForTimeout(1500);
  console.log('after sample:', await gtitle());
  await page.click('#next'); await page.waitForTimeout(200);
  console.log('material guide:', await gpos(), '|', await gtitle());
  await page.click('[data-mat="wood"]'); await set('#thick', 6);
  await page.click('#next'); await page.click('#next'); await page.waitForTimeout(200);
  console.log('cuts guide:', await gtitle(), '| highlight', await hl());
  await page.click('#next'); await page.waitForTimeout(2000);
  console.log('preview guide:', await gtitle(), '| highlight', await hl());
  await page.click('#next'); await page.waitForTimeout(400);
  const steps = [];
  const rec = async () => steps.push(`${await gpos()} ${await gtitle()} [${await hl()}]`);
  await rec(); await page.screenshot({ path: 'shots/g2-machine-start.png' });
  await page.click('#gNext'); await rec();             // power on
  await page.click('#gNext'); await rec();             // connect
  await page.screenshot({ path: 'shots/g3-connect.png' });
  await page.click('#mConn'); await page.waitForSelector('[data-simspeed="20"]'); await page.click('[data-simspeed="20"]');
  await until(async () => /Home/.test(await gtitle())); await rec();
  await page.screenshot({ path: 'shots/g4-home.png' });
  await page.click('.note.error [data-cmd="$H"]');
  await until(async () => /Clamp/.test(await gtitle())); await rec();
  await page.click('#gNext'); await rec();             // fit bit
  await page.click('#gNext'); await rec();             // jog to corner
  await page.click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await page.dispatchEvent('[data-jog="-1,-1,0"]', 'pointerdown'); await page.waitForTimeout(500); }
  await page.click('[data-step="10"]'); 
  for (const d of ['-1,0,0', '0,-1,0', '0,0,-1']) { await page.dispatchEvent(`[data-jog="${d}"]`, 'pointerdown'); await page.waitForTimeout(400); }
  await page.click('#gNext'); await rec();             // zero XY
  await page.screenshot({ path: 'shots/g5-zeroxy.png' });
  await page.click('[data-zero="XY"]');
  await until(async () => /touch plate/.test(await gtitle())); await rec();
  await page.screenshot({ path: 'shots/g6-probe.png' });
  await page.click('[data-sec="zerom"] summary'); await set('#mPlate', 0);
  await page.click('#mProbe'); await page.click('.modal [data-i="1"]');
  await until(async () => /Load the program|Check the preview/.test(await gtitle()), 20000); await rec();
  await until(async () => /Check the preview/.test(await gtitle()), 5000); await rec();
  await page.click('#gNext'); await rec();             // router on
  await page.click('#gNext'); await rec();             // start
  await page.click('#mStart'); await page.click('.modal [data-i="1"]');
  await until(async () => /While it runs/.test(await gtitle())); await rec();
  await page.screenshot({ path: 'shots/g7-running.png' });
  await until(async () => /Finish up|Tool change/.test(await gtitle()), 120000); await rec();
  console.log(steps.join('\n'));
  // the start-up question is not asked again
  const p2 = await ctx.newPage(); await p2.goto('file://' + __dirname + '/dist/corecam.html'); await p2.waitForTimeout(800);
  console.log('asked again on reload:', !!(await p2.$('.modal')), '| guide shown:', !(await p2.$eval('#guide', e => e.hidden)));
  console.log('ERRORS', errors);
  await browser.close();
})();
