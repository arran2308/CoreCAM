const CNC = require('./core.js');
// many 4 mm holes at assorted positions, as CIRCLE entities
const ents = [];
for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = 30 + (i % 3) * 7.3; ents.push(['0','CIRCLE','10',String(60 + r * Math.cos(a)),'20',String(60 + r * Math.sin(a)),'40','2']); }
const dxf = ['0','SECTION','2','ENTITIES',...ents.flat(),'0','ENDSEC','0','EOF'].join('\n');
const doc = CNC.parseDXF(dxf);
const { shapes } = CNC.buildShapes(CNC.flatten(doc, 1, 0.01).paths, 0.1, 1);
for (const leave of [0, 0.15]) {
  const lens = shapes.map(s => {
    const res = CNC.offsetRegion([s.pts], -(1.5875 + leave));
    return res.map(L => CNC.pathLen(L, true).toFixed(2) + '/' + L.length + 'pts').join('+') || 'none';
  });
  console.log('leave', leave, [...new Set(lens)], 'expected circumference', (2 * Math.PI * (2 - 1.5875 - leave)).toFixed(2));
}
