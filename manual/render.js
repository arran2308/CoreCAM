const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const feeds = process.argv[2];
  let html = fs.readFileSync(__dirname + '/manual.html', 'utf8').replace('/*FEEDS*/[]', feeds);
  const toc = process.argv[3] ? JSON.parse(process.argv[3]) : null;
  if (toc) html = html.replace(/(<div><b>([0-9]+)\s*(?:&nbsp;)?[^<]*<\/b><span>)\d+(<\/span><\/div>)/g, (m, a, n, b) => a + (toc[n] || '?') + b);
  fs.writeFileSync(__dirname + '/_build.html', html);
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('file://' + __dirname + '/_build.html', { waitUntil: 'networkidle' });
  await page.pdf({ path: __dirname + '/CoreCAM-Manual-Genmitsu-4040-PRO-MAX.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;font:8px Inter,sans-serif;color:#596173;padding:0 16mm;display:flex;justify-content:space-between"><span>CoreCAM · Genmitsu 4040-PRO MAX job guide</span><span class="pageNumber"></span></div>' });
  await browser.close();
})();
