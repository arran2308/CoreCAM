const fs = require('fs');
const path = require('path');
const D = __dirname;
// ---- sample keyring DXF (mm)
const L = (...a) => a.map(String);
const ent = [];
const lw = (pts, closed) => ent.push(L('0', 'LWPOLYLINE', '8', 'CUT', '100', 'AcDbPolyline', '90', pts.length, '70', closed ? 1 : 0, ...pts.flatMap(p => ['10', p[0].toFixed(4), '20', p[1].toFixed(4), ...(p[2] ? ['42', p[2]] : [])])));
const b = Math.tan(Math.PI / 8); // 90 degree corner bulge
const W = 120, H = 60, R = 6;
lw([[R, 0, 0], [W - R, 0, b], [W, R, 0], [W, H - R, b], [W - R, H, 0], [R, H, b], [0, H - R, 0], [0, R, b]], true);
for (const [x, y] of [[10, 10], [110, 10], [10, 50], [110, 50]]) ent.push(L('0', 'CIRCLE', '8', 'CUT', '10', x, '20', y, '40', 4));
// obround slot 40 x 10
lw([[40, 25, 0], [80, 25, 1], [80, 35, 0], [40, 35, 1]], true);
// recess for a 20 mm bearing: pocket candidate
ent.push(L('0', 'CIRCLE', '8', 'CUT', '10', 98, '20', 30, '40', 11));
// engraved datum line and arrow
lw([[24, 46], [70, 46]], false);
lw([[64, 49], [70, 46], [64, 43]], false);
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ent.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
fs.writeFileSync(path.join(D, 'bracket-sample.dxf'), dxf);
let html = fs.readFileSync(path.join(D, 'app.html'), 'utf8');
const core = fs.readFileSync(path.join(D, 'core.js'), 'utf8');
const appjs = fs.readFileSync(path.join(D, 'app.js'), 'utf8').replace('/*__MACHINE__*/', () => fs.readFileSync(path.join(D, 'machine.js'), 'utf8')).replace('/*__GUIDE__*/', () => fs.readFileSync(path.join(D, 'guide.js'), 'utf8'));
const grbl = fs.readFileSync(path.join(D, 'grbl.js'), 'utf8');
html = html.replace('/*__CORE__*/', () => core + '\n' + grbl).replace('/*__APP__*/', () => appjs).replace("/*__SAMPLE__*/''", () => JSON.stringify(dxf).replace(/</g, '\\u003c'));
fs.mkdirSync(path.join(D, 'dist'), { recursive: true });
fs.writeFileSync(path.join(D, 'dist', 'corecam.html'), html);
console.log('built', html.length, 'bytes');
