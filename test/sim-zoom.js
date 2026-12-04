const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
  await page.goto('file://' + __dirname + '/dist/corecam.html'); await page.waitForSelector('.modal'); await page.click('.modal [data-i=\"0\"]'); await page.waitForTimeout(200);
  // sprocket-like part: ring with 4 mm holes and slots
  const ents = [];
  const circle = (x, y, r) => ents.push(['0', 'CIRCLE', '10', x, '20', y, '40', r].map(String));
  circle(60, 60, 55); circle(60, 60, 18);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; circle(60 + 38 * Math.cos(a), 60 + 38 * Math.sin(a), 2); }
  const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ents.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
  await page.evaluate(d => window.__rrOpen(d, 'sprocket.dxf'), dxf);
  await page.click('#next'); await page.click('[data-mat="alu"]'); await set('#thick', 6);
  await page.click('#next'); await page.click('#next'); await page.click('#finOn'); await page.click('#next');
  await page.waitForTimeout(3000);
  const info = await page.$$eval('.opt li', l => l.map(x => x.textContent).slice(0, 14));
  console.log(info.join('\n'));
  await page.click('#vstock'); await page.waitForTimeout(200);
  await page.$eval('#simr', el => { el.value = 999; el.dispatchEvent(new Event('input')); });
  for (let i = 0; i < 6; i++) await page.click('#zin');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/z1-material-zoom.png' });
  await page.click('#modeMachine'); await page.click('#mConn'); await page.waitForTimeout(800);
  console.log('plate default:', await page.$eval('#mPlate', e => e.value));
  console.log('ERRORS', errors);
  await browser.close();
})();
