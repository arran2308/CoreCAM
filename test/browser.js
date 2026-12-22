// Starts Chrome for the tests and the guide's pictures.
const fs = require('fs'), path = require('path');
const find = () => { for (const m of ['playwright', 'playwright-core', '/opt/npm-tools/node_modules/playwright']) { try { return require(m); } catch (e) { /* try the next */ } } throw new Error('Playwright is needed: npm install playwright'); };
const chrome = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
const PAGE = 'file://' + path.join(__dirname, '..', 'dist', 'corecam.html');
const launch = () => find().chromium.launch({ executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run'] });
module.exports = { launch, PAGE };
