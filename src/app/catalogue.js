/* What CoreCAM knows about materials, cuts and the two machines. Technicians can change the numbers in the app.
   Cutting data: c3 and c6 = chip load (mm per tooth) for 3 and 6 mm cutters; doc = deepest pass (mm); depth = depth per
   pass and so = pocket stepover, both as a share of the cutter's diameter; ramp = entry angle; maxF, maxP = feed limits.
   `mill` replaces values on the DNC18, which is far stiffer than the router. vc = cutting speed (m/min). */
const MATERIALS = [
  { id: 'wood', name: 'Wood', kinds: 'Plywood, MDF, solid timber', sizes: [3, 6, 9, 12, 18], tint: ['#e6cb98', '#a87b43'], grain: 1, leave: 0.2, vc: { hss: 300, carbide: 600 },
    c3: 0.035, c6: 0.07, doc: 1, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, mill: { c3: 0.05, c6: 0.1, doc: 2 },
    note: 'MDF and some hardwoods make fine, harmful dust. Keep the extraction running.' },
  { id: 'acrylic', name: 'Acrylic', kinds: 'Perspex, best if cast', sizes: [3, 5, 6, 10], tint: ['#cfe6f7', '#6fa3c9'], finish: true, leave: 0.2, vc: { hss: 200, carbide: 400 },
    c3: 0.035, c6: 0.07, doc: 0.5, depth: 0.3, so: 0.4, ramp: 5, maxF: 1200, maxP: 250, mill: { c3: 0.04, c6: 0.08, doc: 1 },
    note: 'Leave the protective film on. If the edges melt, stop and tell a technician.' },
  { id: 'hdpe', name: 'HDPE', kinds: 'Polyethylene, polypropylene', sizes: [3, 6, 10, 12], tint: ['#f2f4f6', '#b4bdc9'], leave: 0.2, vc: { hss: 300, carbide: 500 },
    c3: 0.05, c6: 0.1, doc: 1, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, mill: { c3: 0.06, c6: 0.12, doc: 2 },
    note: 'Long strings can wrap round the cutter. Stop the spindle before clearing them.' },
  { id: 'alu', name: 'Aluminium', kinds: '6061 or 6082 sheet and plate', sizes: [2, 3, 5, 6, 10], tint: ['#d9dee5', '#98a3b1'], metal: 1, finish: true, leave: 0.15, vc: { hss: 90, carbide: 250 },
    c3: 0.012, c6: 0.025, doc: 0.3, depth: 0.1, so: 0.2, ramp: 2, maxF: 600, maxP: 100, mill: { c3: 0.02, c6: 0.04, doc: 1.5, depth: 0.25, so: 0.3, ramp: 3, maxF: 800, maxP: 120 },
    note: 'Chips can stick to the cutter. Use the air blast or coolant as a technician shows you. Cut edges are sharp.' },
  { id: 'brass', name: 'Brass', kinds: 'CZ121 free-machining brass', sizes: [3, 5, 6, 10], tint: ['#e5cb78', '#a8873a'], metal: 1, millOnly: true, finish: true, leave: 0.15, vc: { hss: 60, carbide: 150 },
    c3: 0.015, c6: 0.03, doc: 1, depth: 0.2, so: 0.3, ramp: 3, maxF: 600, maxP: 80, note: 'Brass can snatch, so it must be held very firmly. Chips are hot and sharp.' },
  { id: 'steel', name: 'Mild steel', kinds: 'EN1A or EN3 bright steel', sizes: [3, 5, 6, 10], tint: ['#bfc6cf', '#7d8794'], metal: 1, millOnly: true, finish: true, leave: 0.1, vc: { hss: 25, carbide: 90 },
    c3: 0.01, c6: 0.02, doc: 0.5, depth: 0.1, so: 0.25, ramp: 2, maxF: 300, maxP: 40, note: 'Slow is normal for steel. Use cutting fluid, and file the sharp burrs before handling the part.' }
];
const CUT_KEYS = ['c3', 'c6', 'doc', 'depth', 'so', 'ramp', 'maxF', 'maxP'];

// `bit` = the kind of cutter needed; `inPocket` = only offered inside a pocket or V-carved shape
const CUTS = {
  outside: { name: 'Cut out', bit: 'flat', closed: true, colour: '#2457d6', about: 'Cuts right through, round the outside of the line. Small tabs hold the part until you snap it out.' },
  inside: { name: 'Hole', bit: 'flat', closed: true, colour: '#c2410c', about: 'Cuts right through, inside the line.' },
  pocket: { name: 'Pocket', bit: 'flat', closed: true, depth: true, colour: '#0a8577', about: 'Clears the inside to a set depth and leaves a flat floor.' },
  island: { name: 'Leave raised', closed: true, inPocket: true, colour: '#5f6f86', about: 'Stays at full height while the area round it is cut away.' },
  engrave: { name: 'Engrave', bit: 'any', depth: true, colour: '#c0267a', about: 'Cuts a shallow groove along the line itself.' },
  vcarve: { name: 'V-carve', bit: 'vbit', closed: true, depth: true, colour: '#7b3ff2', about: 'Carves the inside with sloping walls. Crisp for letters and logos.' },
  none: { name: 'Skip', colour: '#94a1b5', about: 'Leaves this line out of the job.' }
};
const CHAMFER_COLOUR = '#4d7c0f';

const MACHINE_BASE = {
  bedX: 400, bedY: 400, bedZ: 78, maxFeed: 2000, maxPlunge: 400, rapid: 2000, accel: 20, jd: 0.01,
  spindleControl: false, dial: [6500, 10000, 14000, 18000, 26000, 30000], minRpm: 6500, maxRpm: 30000, spinup: 4,
  safeZ: 5, through: 0.5, margin: 15, clampClear: 15, clampPad: 10, tabCount: 4, tabWidth: 6, tabHeight: 2, finish: 'auto', conventional: true, sender: 'Candle'
};
const SUPPLIED_CUTTERS = 2; // raise when the lists below change, so untouched PCs pick up the new ones
const END_MILLS = [
  { id: 'w5', type: 'flat', dia: 5, flutes: 2, len: 15, cm: 'carbide', on: true, name: '' },
  { id: 'w3', type: 'flat', dia: 3, flutes: 4, len: 12, cm: 'carbide', on: true, name: '' }
];
const MACHINES = {
  genmitsu: {
    id: 'genmitsu', name: 'Genmitsu 4040-PRO MAX', short: 'Genmitsu', what: 'CNC router', mill: false, post: 'grbl', holds: ['clamps', 'tape'], over: {},
    best: 'Wood, plastics and thin aluminium',
    cutters: [...END_MILLS, { id: 'g5', type: 'vbit', dia: 3.175, angle: 60, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: false, name: '' }, { id: 'g6', type: 'vbit', dia: 6, angle: 90, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: false, name: '' }]
  },
  dnc18: {
    id: 'dnc18', name: 'Warco DNC18', short: 'DNC18', what: 'CNC milling machine', mill: true, post: 'ddcs', holds: ['vice', 'clamps'],
    best: 'Aluminium, brass and steel parts',
    over: { bedX: 520, bedY: 200, bedZ: 260, maxPlunge: 300, rapid: 3000, accel: 150, spindleControl: true, dial: [], minRpm: 100, maxRpm: 4500, spinup: 3, margin: 10, sender: 'DDCS Expert' },
    cutters: [...END_MILLS, { id: 'd5', type: 'vbit', dia: 10, angle: 90, tipD: 0, flutes: 2, len: 6, cm: 'hss', on: false, name: '' }, { id: 'd6', type: 'vbit', dia: 6, angle: 60, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: false, name: '' }]
  }
};
const HOLDS = {
  clamps: { name: 'Clamps', about: 'Hold down the ends of the sheet.' },
  tape: { name: 'Tape or screws', about: 'Double-sided tape, or screws in the waste.' },
  vice: { name: 'Machine vice', about: 'Grips the front and back edges.' }
};
// anything outside these ranges would break the toolpaths
const LIMITS = {
  machine: { bedX: [50, 3000], bedY: [50, 3000], bedZ: [10, 500], maxFeed: [50, 20000], maxPlunge: [10, 5000], rapid: [100, 30000], accel: [1, 2000], minRpm: [50, 60000], maxRpm: [100, 60000], spinup: [0, 60],
    safeZ: [1, 50], through: [0, 5], margin: [0, 200], clampClear: [0, 100], clampPad: [0, 60], tabCount: [0, 12], tabWidth: [1, 50], tabHeight: [0.2, 20] },
  cutter: { dia: [0.2, 30], flutes: [1, 6], len: [0.5, 100], angle: [15, 150], tipD: [0, 10] },
  material: { c3: [0.002, 0.3], c6: [0.002, 0.5], doc: [0.05, 10], depth: [0.02, 2], so: [0.05, 0.5], ramp: [1, 45], maxF: [20, 20000], maxP: [10, 5000] }
};
