const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__calls = [];
    let sim = null;
    window.webkit = { messageHandlers: { rr: { postMessage: m => {
      window.__calls.push(m.action);
      if (m.action === 'serialList') return Promise.resolve(['/dev/cu.Bluetooth-Incoming-Port', '/dev/cu.wchusbserial1410']);
      if (m.action === 'serialOpen') { sim = new GRBL.SimMachine({ speed: 20 }); sim.ondata = s => window.__rrSerial.onData(s); sim.open(); return Promise.resolve('ok'); }
      if (m.action === 'serialWrite') { sim.write(String.fromCharCode(...m.bytes)); return Promise.resolve('ok'); }
      if (m.action === 'serialClose') { sim.close(); return Promise.resolve('ok'); }
      return Promise.resolve('ok');
    } } } };
  });
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]');
  await page.click('#modeMachine'); await page.waitForTimeout(300);
  const opts = await page.$$eval('#mPort option', o => o.map(x => x.textContent + (x.selected ? ' *' : '')));
  console.log('ports:', opts);
  await page.click('#mConn'); await page.waitForTimeout(1200);
  console.log('state:', await page.$eval('#mState', e => e.textContent), '| name:', await page.$eval('.mconn', e => e.textContent));
  await page.click('.note.error [data-cmd="$H"]'); await page.waitForTimeout(1500);
  console.log('after home:', await page.$eval('#mState', e => e.textContent));
  await page.click('#mDisc'); await page.waitForTimeout(300);
  console.log('calls:', [...new Set(await page.evaluate(() => window.__calls))]);
  console.log('ERRORS', errors);
  await browser.close();
})();
