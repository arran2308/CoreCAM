// After homing on the simulator: Z+ explains it is at the top, Raise to Z 5 does not alarm, the practice material
// is drawn, and "Go to the practice material" + zero + probe gives a job that fits.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], fails = []; page.on('pageerror', e => errors.push(e.message));
  const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  const state = () => page.$eval('#mState', e => e.textContent).catch(() => '');
  const toast = () => page.$eval('#toast', e => e.textContent).catch(() => '');
  const until = async (fn, ms = 20000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) return false; await page.waitForTimeout(100); } return true; };
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i="0"]');
  await page.click('#sample'); await page.click('[data-origin="center"]');
  await page.click('#next'); await page.click('[data-mat="wood"]'); await set('#thick', 3);
  await page.click('#next'); await page.click('#next'); await page.click('#next'); await page.waitForTimeout(1500);
  await page.click('#next'); await page.waitForTimeout(300);
  await page.click('#mConn'); await page.waitForSelector('[data-simspeed="20"]'); await page.click('[data-simspeed="20"]');
  await until(async () => /Alarm/.test(await state()), 5000);
  await page.click('.note.error [data-cmd="$H"]'); await until(async () => (await state()) === 'Idle', 8000); await page.waitForTimeout(500);
  await page.screenshot({ path: 'shots/z1-homed.png' });
  await page.dispatchEvent('[data-jog="0,0,1"]', 'pointerdown'); await page.waitForTimeout(300);
  ok(/top of its travel/.test(await toast()), 'Z+ at the top explains why: ' + (await toast()).slice(0, 60));
  // the simulator starts with zero on its practice material: the job already lines up and fits
  await page.click('#mStart'); await page.waitForTimeout(300);
  const m0 = await page.$eval('.modal', e => e.innerText).catch(() => '');
  ok(/^Start job\?/.test(m0) && !/does not fit/.test(m0), 'straight after homing, the job lines up with the simulator material and fits');
  await page.click('.modal [data-i="0"]');
  await page.click('[data-block="G90 G0 Z5"]'); await until(async () => (await state()) === 'Idle', 8000); await page.waitForTimeout(500);
  ok(Math.abs(parseFloat((await page.$eval('#mWZ', e => e.textContent)).replace(/[−–]/g, '-')) - 5) < 0.01, 'Raise to Z 5 goes to 5 mm above the simulator material');
  await page.click('#mSimMat'); await until(async () => (await state()) === 'Idle', 8000); await page.waitForTimeout(400);
  await page.screenshot({ path: 'shots/z2-at-material.png' });
  await page.click('[data-zero="XY"]'); await page.waitForTimeout(300);
  await page.click('#mProbe'); await page.click('.modal [data-i="1"]'); await until(async () => !(await page.$('#mProbe[disabled]')), 15000); await page.waitForTimeout(400);
  const zm = await page.evaluate(() => 0); // Z zero must be the material top (about MPos -30) after probing with the 12.15 mm plate
  const num = s => parseFloat(String(s).replace(/[−–]/g, '-')), mz = num(await page.$eval('#mMZ', e => e.textContent)), wz = num(await page.$eval('#mWZ', e => e.textContent));
  ok(Math.abs((mz - wz) - (-30)) < 0.5, `Z zero on the material top after probing with the plate (offset ${(mz - wz).toFixed(2)})`);
  await page.click('#mStart'); await page.waitForTimeout(300);
  const m = await page.$eval('.modal', e => e.innerText).catch(() => '');
  ok(/^Start job\?/.test(m) && !/does not fit|not been homed/.test(m), 'after going to the material, zeroing and probing: the job fits');
  await page.click('.modal [data-i="1"]'); await page.waitForTimeout(4000);
  ok(/Run/.test(await state()), 'job runs');
  await page.screenshot({ path: 'shots/z3-running.png' });
  console.log('ERRORS', errors, 'FAILS', fails.length);
  await browser.close();
})();
