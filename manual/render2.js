// renders manual.html (with page numbers filled into the contents) to the student manual PDF
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const toc = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
  let html = fs.readFileSync(__dirname + '/manual.html', 'utf8');
  html = html.replace(/<div data-toc="(\w+)">(<b>[\s\S]*?<\/b>)<span>\?<\/span><\/div>/g, (m, k, b) => `<div data-toc="${k}">${b}<span>${toc[k] || '?'}</span></div>`);
  fs.writeFileSync(__dirname + '/_build.html', html);
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('file://' + __dirname + '/_build.html', { waitUntil: 'networkidle' });
  await page.pdf({ path: __dirname + '/CoreCAM-Student-Manual.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;font:8px Inter,sans-serif;color:#596173;padding:0 16mm;display:flex;justify-content:space-between"><span>CoreCAM student manual · Genmitsu 4040-PRO MAX and Warco DNC18</span><span class="pageNumber"></span></div>' });
  await browser.close();
})();
