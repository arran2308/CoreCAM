// Builds dist/corecam.html: the whole application in one page.
const fs = require('fs'), path = require('path'), at = (...p) => path.join(__dirname, ...p), read = f => fs.readFileSync(at(f), 'utf8'), b64 = f => fs.readFileSync(at(f)).toString('base64');
const version = read('VERSION').trim();
const APP = ['catalogue', 'page', 'platform', 'settings', 'job', 'pictures', 'bed', 'scene', 'player', 'steps', 'sheet', 'workshop', 'main'];
const data = { APP_VERSION: version, PHOTOS: Object.fromEntries(['genmitsu', 'dnc18'].map(m => [m, 'data:image/jpeg;base64,' + b64(`assets/${m}.jpg`)])), SAMPLES: Object.fromEntries(['keyring', 'bracket'].map(s => [s, read(`samples/${s}-sample.dxf`)])) };
const script = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const app = '"use strict";\n' + Object.entries(data).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join('\n') + '\n' + APP.map(f => `/* ==== ${f}.js ==== */\n` + read(`src/app/${f}.js`)).join('\n');
const fonts = [400, 500, 600, 700].map(w => `@font-face { font-family: Barlow; font-weight: ${w}; font-display: swap; src: url(data:font/woff2;base64,${b64(`assets/fonts/barlow-${w}.woff2`)}) format("woff2"); }`).join('\n');
const parts = { ICON: 'data:image/svg+xml;base64,' + b64('assets/logo/corecam-logo-small.svg'), STYLE: fonts + '\n' + read('src/style/app.css'), CORE: script(require('./scripts/bundle-core.js').source()), APP: script(app) };
const html = read('src/index.html').replace(/\/\*(ICON|STYLE|CORE|APP)\*\//g, (_, k) => parts[k]);
fs.mkdirSync(at('dist'), { recursive: true }); fs.writeFileSync(at('dist/corecam.html'), html);
console.log(`built dist/corecam.html ${version}, ${Math.round(html.length / 1024)} KB`);
