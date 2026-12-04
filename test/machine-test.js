const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_/.test(m.text())) errors.push(m.text()); });
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  const state = () => page.$eval('#mState', e => e.textContent).catch(() => '');
  const until = async (fn, ms = 20000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) return false; await page.waitForTimeout(100); } return true; };
  const log = (...a) => console.log(...a);
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]'); await page.waitForTimeout(200);
  // build a 2-tool job
  await page.click('#sample'); await page.click('#next'); await page.click('[data-mat="wood"]'); await set('#thick', 3);
  await page.click('#next'); await set('#dia', 10); await set('#len', 22); await page.click('#addTool');
  await page.click('#next'); await page.click('#next'); await page.waitForTimeout(1500);
  await page.click('#next'); await page.waitForTimeout(400);
  await page.screenshot({ path: 'shots/m1-machine-disconnected.png' });
  // connect simulator at 20x
  await page.click('#mConn'); await page.waitForSelector('[data-simspeed="20"]'); await page.click('[data-simspeed="20"]');
  log('boot state alarm:', await until(async () => /Alarm/.test(await state()), 5000));
  await page.screenshot({ path: 'shots/m2-alarm.png' });
  await page.click('.note.error [data-cmd="$H"]');
  log('homed idle:', await until(async () => (await state()) === 'Idle', 8000));
  // jog 10mm steps
  await page.click('[data-step="50"]'); for (let i = 0; i < 3; i++) { await page.dispatchEvent('[data-jog="-1,-1,0"]', 'pointerdown'); await page.waitForTimeout(500); }
  await page.click('[data-step="10"]'); 
  for (const d of ['-1,0,0', '-1,0,0', '0,-1,0', '0,0,-1']) { await page.dispatchEvent(`[data-jog="${d}"]`, 'pointerdown'); await page.waitForTimeout(300); await until(async () => (await state()) === 'Idle', 3000); }
  log('after jog W:', await page.$eval('#mWX', e => e.textContent), await page.$eval('#mWY', e => e.textContent), await page.$eval('#mWZ', e => e.textContent));
  await page.click('.msec[data-sec="zero"] .mmore summary'); await page.click('[data-zero="XYZ"]'); await page.waitForTimeout(500);
  log('zeroed:', await page.$eval('#mWX', e => e.textContent), await page.$eval('#mWZ', e => e.textContent));
  // probe Z directly on (conductive) stock
  await set('#mPlate', 0);
  await page.click('#mProbe'); await page.click('.modal [data-i="1"]');
  await until(async () => !(await page.$('#mProbe[disabled]')), 15000);
  log('after probe Z:', await page.$eval('#mWZ', e => e.textContent));
  // run file 1
  await page.click('#mStart'); await page.screenshot({ path: 'shots/m3-confirm.png' }); await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'shots/m4-running.png' });
  await page.click('#mPause'); await page.waitForTimeout(400); log('paused state:', await state());
  await page.click('#mPause');
  log('file 1 done -> tool change:', await until(async () => !!(await page.$('#mNextFile')), 90000));
  await page.screenshot({ path: 'shots/m5-toolchange.png' });
  await page.click('[data-tc="tool"]'); await page.click('.tc [data-zero="Z"]'); await page.waitForTimeout(300); await page.click('[data-tc="z"]');
  await page.click('#mNextFile'); await page.click('.modal [data-i="1"]');
  log('file 2 finished:', await until(async () => /Finished/.test(await page.$eval('#mPInfo', e => e.textContent).catch(() => '')), 120000));
  await page.screenshot({ path: 'shots/m6-done.png' });
  // console
  await page.click('[data-tab="console"]'); await page.fill('#mCmd', '$G'); await page.press('#mCmd', 'Enter'); await page.waitForTimeout(500);
  log('console has GC:', await page.$eval('#mCons', e => /\[GC:/.test(e.textContent)));
  await page.screenshot({ path: 'shots/m7-console.png' });
  // settings
  await page.click('[data-tab="more"]'); await page.click('[data-sec="gs"] summary'); await page.click('#mReadSet'); await page.waitForTimeout(800);
  log('settings rows:', await page.$$eval('table.gs tbody tr', r => r.length));
  await page.click('#mUseSet');
  await page.screenshot({ path: 'shots/m8-settings.png' });
  // height map
  await page.click('[data-tab="program"]');
  await page.click('#mProbe'); await page.click('.modal [data-i="1"]'); await until(async () => !(await page.$('#mProbe[disabled]')), 15000);
  await page.click('[data-tab="more"]'); await page.click('[data-sec="hm"] summary'); await page.click('#mHmProbe'); await page.click('.modal [data-i="1"]');
  log('height map:', await until(async () => !!(await page.$('#mHmUse2')), 60000), await page.$eval('#toast', e => e.textContent));
  await page.screenshot({ path: 'shots/m9-heightmap.png' });
  // stop button during a run
  await page.click('[data-tab="program"]'); await page.click('[data-load="0"]'); await page.click('#mStart'); await page.click('.modal [data-i="1"]');
  await page.waitForTimeout(800); await page.click('#mStop'); await page.waitForTimeout(1500);
  log('after STOP state:', await state(), '| info:', await page.$eval('#mPInfo', e => e.textContent));
  const p2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await p2.goto('file://' + __dirname + '/dist/corecam.html'); await p2.waitForSelector('.modal'); await p2.click('.modal [data-i=\"0\"]'); await p2.click('#modeMachine'); await p2.click('#mConn'); await p2.waitForTimeout(1000);
  await p2.screenshot({ path: 'shots/m10-phone.png', fullPage: true });
  log('ERRORS', errors);
  await browser.close();
})();
