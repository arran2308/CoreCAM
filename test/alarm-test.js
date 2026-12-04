// Regression: job zeroed at the home corner. The fit warning must appear; if started anyway, the limit alarm
// must stop the job with one plain explanation (no error:9 "skip line" dialog). Unlocked without homing: Start warns.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [], fails = [];
  const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const run = async (how) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', e => errors.push(e.message));
    const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
    const state = () => page.$eval('#mState', e => e.textContent).catch(() => '');
    const until = async (fn, ms = 20000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) return false; await page.waitForTimeout(100); } return true; };
    await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i="0"]');
    await page.click('#sample'); await page.click('[data-origin="center"]');
    await page.click('#next'); await page.click('[data-mat="wood"]'); await set('#thick', 3);
    await page.click('#next'); await page.click('#next'); await page.click('#next'); await page.waitForTimeout(1500);
    await page.click('#next'); await page.waitForTimeout(300);
    await page.click('#mConn'); await page.waitForSelector('[data-simspeed="20"]'); await page.click('[data-simspeed="20"]');
    await until(async () => /Alarm/.test(await state()), 5000);
    if (how === 'console') { await page.click('[data-tab="console"]'); await page.fill('#mCmd', '$H'); await page.press('#mCmd', 'Enter'); await page.click('[data-tab="program"]'); }
    else await page.click(`.note.error [data-cmd="${how === 'unlock' ? '$X' : '$H'}"]`);
    await until(async () => (await state()) === 'Idle', 8000); await page.waitForTimeout(300);
    await page.click('.msec[data-sec="zero"] .mmore summary').catch(() => {}); await page.click('[data-zero="XYZ"]'); await page.waitForTimeout(500);
    await page.click('#mStart'); await page.waitForTimeout(300);
    return { page, state, until, modal: await page.$eval('.modal', e => e.textContent).catch(() => '') };
  };
  let r = await run('home');
  ok(/does not fit from here/.test(r.modal), 'zero at the home corner: Start warns the job does not fit');
  await r.page.click('.modal [data-i="1"]'); await r.page.waitForTimeout(4000);
  const m = await r.page.$$eval('.modal', l => l.map(e => e.textContent));
  ok(m.length === 1 && /hit a limit switch/.test(m[0]) && !/Skip line/.test(m.join()), 'started anyway: one clear limit-switch message, no skip-line dialog');
  ok(/alarm 1/.test(await r.page.$eval('#mPInfo', e => e.textContent)), 'progress line shows alarm 1');
  await r.page.close();
  r = await run('console');
  ok(/does not fit from here/.test(r.modal), 'homed from the console: the fit check still works');
  await r.page.close();
  r = await run('unlock');
  ok(/has not been homed/.test(r.modal), 'unlocked instead of homed: Start says the fit cannot be checked');
  await r.page.close();
  console.log('ERRORS', errors, 'FAILS', fails.length);
  await browser.close();
})();
