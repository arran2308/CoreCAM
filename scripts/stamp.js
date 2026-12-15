// Fills {{VERSION}}, {{V4}} (2.0.2.0) and {{VC}} (2,0,2,0) in a template: node scripts/stamp.js in out
const fs = require('fs'), path = require('path');
const V = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
if (!/^\d+\.\d+\.\d+$/.test(V)) throw new Error('VERSION must look like 2.0.2, not ' + V);
const V4 = V + '.0', VC = V4.replace(/\./g, ',');
const [src, out] = process.argv.slice(2);
fs.writeFileSync(out, fs.readFileSync(src, 'utf8').replace(/\{\{VERSION\}\}/g, V).replace(/\{\{V4\}\}/g, V4).replace(/\{\{VC\}\}/g, VC));
