// screenshots of CoreCAM set up for the Warco DNC18, for the student manual
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const OUT = __dirname + '/img/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  await page.addInitScript(() => { delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  const shot = (n, clip) => page.screenshot({ path: OUT + n + '.png', clip });
  await page.goto('file://' + __dirname + '/../dist/corecam.html');
  await page.waitForSelector('.modal'); await page.click('.modal [data-i="0"]');
  await page.click('#sample'); await page.waitForTimeout(300);
  await page.selectOption('#machPick', 'dnc18'); await page.waitForTimeout(3500); // let the toast clear
  await shot('d00-picker', { x: 0, y: 0, width: 720, height: 56 });
  await shot('d01-import');
  await page.click('#next'); await page.click('[data-mat="alu"]'); await set('#thick', 6); await page.waitForTimeout(200); await shot('d02-material');
  await page.click('#next'); await set('#dia', 6); await set('#len', 13); await page.waitForTimeout(200); await shot('d03-tools');
  await page.click('#next'); await page.click('#finOn'); await page.waitForTimeout(200); await shot('d04-cuts');
  await page.click('#next'); await page.waitForTimeout(2500);
  await page.$eval('#simr', el => { el.value = 650; el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(300);
  await shot('d05-preview');
  await page.click('#next'); await page.waitForTimeout(200);
  await shot('d06-checklist');
  for (const k of await page.$$eval('.modal [data-check]', l => l.map(x => x.dataset.check))) await page.click(`.modal [data-check="${k}"]`);
  await page.click('.modal [data-i="1"]'); await page.waitForTimeout(1800);
  await shot('d07-howto');
  await page.click('.modal [data-i="0"]');
  await page.click('#openSettings'); await page.waitForTimeout(200); await shot('d08-settings');
  await browser.close();
  console.log('done');
})();
