// Builds dist/CoreCAM Guide.pdf: screenshots of the real app plus the guide text.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..'), IMG = path.join(__dirname, 'img');
fs.mkdirSync(IMG, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--disable-background-networking', '--disable-component-update'] });
  const p = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1.5 });
  await p.goto('file://' + path.join(D, 'dist/corecam.html'));
  const shot = async n => { await p.waitForTimeout(300); await p.screenshot({ path: `${IMG}/${n}.png` }); };
  await shot('1-machine');
  await p.click('[data-act=machine][data-id=genmitsu]'); await p.click('[data-act=sample][data-id=keyring]'); await shot('2-drawing');
  await p.click('#next'); await p.click('[data-act=mat][data-id=acrylic]'); await p.fill('#thick', '3'); await shot('3-material');
  await p.click('#next');
  const names = await p.$$eval('.grp .nm', els => els.map(e => e.textContent));
  await p.click(`[data-act=cut][data-id="${names.findIndex(n => /circle/.test(n))}"][data-cut=inside]`);
  await shot('4-cuts');
  await p.click('#next'); await shot('5-cutters');
  await p.click('#next'); await p.$eval('#scrub', e => { e.value = 620; e.dispatchEvent(new Event('input')); }); await shot('6-preview');
  await p.click('#next'); await shot('7-save');
  await p.click('#techbtn'); await p.fill('#pin', '1234'); await p.keyboard.press('Enter'); await shot('8-tech');
  await p.click('[data-t=cutters]'); await shot('9-tech-cutters');
  await p.click('[data-do=close]');
  const html = fs.readFileSync(path.join(__dirname, 'guide.html'), 'utf8').replace(/src="img\//g, `src="file://${IMG}/`).replace(/\{\{VERSION\}\}/g, fs.readFileSync(path.join(D, 'VERSION'), 'utf8').trim());
  fs.writeFileSync('/tmp/guide-built.html', html);
  const g = await b.newPage();
  await g.goto('file:///tmp/guide-built.html'); await g.waitForTimeout(500);
  await g.pdf({ path: path.join(D, 'dist', 'CoreCAM Guide.pdf'), format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '16mm', left: '15mm', right: '15mm' },
    displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888">CoreCAM Guide · version ' + fs.readFileSync(path.join(D, 'VERSION'), 'utf8').trim() + ' · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' });
  await b.close();
  console.log('guide built');
})();
