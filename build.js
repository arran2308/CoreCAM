// Builds dist/corecam.html: one self-contained page (engine + app + samples).
const fs = require('fs'), path = require('path'), D = __dirname, S = f => fs.readFileSync(path.join(D, 'src', f), 'utf8');
const parts = ['data.js', 'settings.js', 'feeds.js', 'pics.js', 'job.js', 'view.js', 'ui.js', 'tech.js'];
const samples = { keyring: fs.readFileSync(path.join(D, 'samples/keyring-sample.dxf'), 'utf8'), bracket: fs.readFileSync(path.join(D, 'samples/bracket-sample.dxf'), 'utf8') };
const photos = Object.fromEntries(['genmitsu', 'dnc18'].map(n => [n, 'data:image/jpeg;base64,' + fs.readFileSync(path.join(D, 'assets', n + '.jpg')).toString('base64')]));
const VERSION = fs.readFileSync(path.join(D, 'VERSION'), 'utf8').trim();
const app = '"use strict";\nconst APP_VERSION = ' + JSON.stringify(VERSION) + ';\nconst PHOTOS = ' + JSON.stringify(photos) + ';\n' + parts.map(p => `/* ---- ${p} ---- */\n` + S(p)).join('\n');
let html = S('index.html').replace('/*__ENGINE__*/', () => S('engine.js')).replace('/*__SAMPLES__*/{}', () => JSON.stringify(samples).replace(/</g, '\\u003c')).replace('/*__APP__*/', () => app);
if (/<\/script/i.test(app.replace(/<\/script>\s*$/, ''))) throw new Error('</script> inside app code');
fs.mkdirSync(path.join(D, 'dist'), { recursive: true });
fs.writeFileSync(path.join(D, 'dist', 'corecam.html'), html);
console.log('built dist/corecam.html', VERSION, html.length, 'bytes');
