// Joins src/core into one function, used both by the page and by its background worker.
const fs = require('fs'), path = require('path'), D = path.join(__dirname, '..', 'src', 'core');
const FILES = ['geometry', 'dxf', 'shapes', 'offset', 'feeds', 'plan', 'program', 'stock'];
const API = 'readDXF, toPaths, UNIT_MM, buildShapes, offset, area, bounds, contains, reversed, distanceTo, pathLength, feedsFor, defaultCut, planJob, cutterText, speedText, estimate, Stock, joinRuns, runMoves, snapshots, coneDepth';
const source = () => 'function coreFactory() {\n"use strict";\n' + FILES.map(f => `/* ---- ${f}.js ---- */\n` + fs.readFileSync(path.join(D, f + '.js'), 'utf8')).join('\n') + `\nreturn { ${API} };\n}`;
module.exports = { source, load: () => new Function(source() + '\nreturn coreFactory();')() };
