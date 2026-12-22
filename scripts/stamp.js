// Fills in the version:  node scripts/stamp.js template output
// {{VERSION}} = 3.0.0, {{V4}} = 3.0.0.0, {{VC}} = 3,0,0,0
const fs = require('fs'), path = require('path'), [from, to] = process.argv.slice(2);
const version = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim(), four = version + '.0';
const values = { VERSION: version, V4: four, VC: four.replace(/\./g, ',') };
fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replace(/\{\{(VERSION|V4|VC)\}\}/g, (_, k) => values[k]));
