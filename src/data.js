/* ================= reference data: materials, machines, default cutters ================= */
// Chip loads (mm per tooth) for 3 mm and 6 mm cutters, depth per pass as a fraction of the cutter diameter
// (with an absolute cap `doc`), pocket stepover as a fraction of the diameter, ramp angle, feed and plunge caps.
// `mill` replaces values on the Warco DNC18, which is far more rigid but slower-spinning than the router.
// `vc` is the cutting speed (m/min) for HSS and carbide cutters, used where the spindle is slow enough to matter.
const MATKEYS = ['c3', 'c6', 'doc', 'depth', 'so', 'ramp', 'maxF', 'maxP'];
const MATERIALS = [
  { id: 'wood', name: 'Wood', sub: 'Plywood, MDF, solid timber', c3: 0.035, c6: 0.07, doc: 1.0, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, leave: 0.2, vc: { hss: 300, carbide: 600 },
    mill: { c3: 0.05, c6: 0.1, doc: 2, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300 }, finish: false,
    col: ['#e9d3a6', '#8a6532'], note: 'MDF and some hardwoods make fine, harmful dust: always run the extraction.' },
  { id: 'acrylic', name: 'Acrylic', sub: 'Perspex (cast is best)', c3: 0.035, c6: 0.07, doc: 0.5, depth: 0.3, so: 0.4, ramp: 5, maxF: 1200, maxP: 250, leave: 0.2, vc: { hss: 200, carbide: 400 },
    mill: { c3: 0.04, c6: 0.08, doc: 1, depth: 0.3, so: 0.4, ramp: 5, maxF: 1200, maxP: 250 }, finish: true,
    col: ['#d9ecfb', '#3f6c93'], note: 'Leave the protective film on. Melted, gummy edges mean the cutter is rubbing: tell a technician.' },
  { id: 'hdpe', name: 'HDPE plastic', sub: 'Polyethylene, polypropylene', c3: 0.05, c6: 0.1, doc: 1.0, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300, leave: 0.2, vc: { hss: 300, carbide: 500 },
    mill: { c3: 0.06, c6: 0.12, doc: 2, depth: 0.5, so: 0.4, ramp: 8, maxF: 1500, maxP: 300 }, finish: false,
    col: ['#f4f5f7', '#5b6270'], note: 'Soft and stringy: if swarf wraps round the cutter, pause and clear it with the spindle stopped.' },
  { id: 'alu', name: 'Aluminium', sub: '6061 / 6082 sheet and plate', c3: 0.012, c6: 0.025, doc: 0.3, depth: 0.1, so: 0.2, ramp: 2, maxF: 600, maxP: 100, leave: 0.15, vc: { hss: 90, carbide: 250 },
    mill: { c3: 0.02, c6: 0.04, doc: 1.5, depth: 0.25, so: 0.3, ramp: 3, maxF: 800, maxP: 120 }, finish: true,
    col: ['#e2e6ec', '#4c5563'], note: 'Chips can stick to the cutter: use an air blast or coolant as your technician shows you. Edges are sharp afterwards.' },
  { id: 'brass', name: 'Brass', sub: 'CZ121 free-machining brass', millOnly: true, c3: 0.015, c6: 0.03, doc: 1.0, depth: 0.2, so: 0.3, ramp: 3, maxF: 600, maxP: 80, leave: 0.15, vc: { hss: 60, carbide: 150 }, finish: true,
    col: ['#ecd58c', '#6b5418'], note: 'Brass can grab the cutter: it must be held very firmly. Chips are hot and sharp.' },
  { id: 'steel', name: 'Mild steel', sub: 'EN1A / EN3 bright mild steel', millOnly: true, c3: 0.01, c6: 0.02, doc: 0.5, depth: 0.1, so: 0.25, ramp: 2, maxF: 300, maxP: 40, leave: 0.1, vc: { hss: 25, carbide: 90 }, finish: true,
    col: ['#d6d9de', '#3a3f46'], note: 'Slow is normal for steel. Use cutting fluid. Edges have sharp burrs: file them before handling.' }
];

// Cut types, in the order students see them. `cutter` is the kind of cutter the cut needs.
const CUTS = {
  outside: { name: 'Cut out', short: 'Cut out', cutter: 'flat', closed: true, through: true, tip: 'Cuts all the way through, around the outside of the line. The part comes free (small tabs hold it until you snap it out).' },
  inside: { name: 'Cut hole', short: 'Hole', cutter: 'flat', closed: true, through: true, tip: 'Cuts all the way through, inside the line: holes and windows.' },
  pocket: { name: 'Pocket', short: 'Pocket', cutter: 'flat', closed: true, depth: true, tip: 'Clears the area inside the shape to a set depth, leaving a flat floor. Not through.' },
  engrave: { name: 'Engrave', short: 'Engrave', cutter: 'any', closed: false, depth: true, tip: 'Cuts a shallow groove along the line itself. Good for lines and outlines of text.' },
  vcarve: { name: 'V-carve', short: 'V-carve', cutter: 'vbit', closed: true, depth: true, tip: 'A V-shaped cutter carves the inside of the shape with sloping walls: sharp, crisp lettering and logos.' },
  chamfer: { name: 'Chamfer', short: 'Chamfer', cutter: 'vbit', closed: true, width: true, tip: 'Bevels the top edge of the shape at the cutter\'s angle. Use it with a cut-out or hole.' },
  none: { name: 'Skip', short: 'Skip', cutter: null, closed: false, tip: 'Leave this line out: it will not be cut.' }
};
const CUT_ORDER = ['outside', 'inside', 'pocket', 'engrave', 'vcarve', 'chamfer', 'none'];

// The two machines. `over` holds their defaults; everything here can be changed in the technician area.
const MACHINE_DEFAULTS = {
  bedX: 400, bedY: 400, bedZ: 78, maxFeed: 2000, maxPlunge: 400, rapid: 2000, accel: 20, jd: 0.01,
  spindleControl: false, minRpm: 6500, maxRpm: 30000, dial: [6500, 10000, 14000, 18000, 26000, 30000], spinup: 4,
  safeZ: 5, through: 0.5, margin: 15, clampClear: 15, clampPad: 10, tabCount: 4, tabWidth: 6, tabHeight: 2, finish: 'auto', conventional: true, joinTol: 0.1,
  sender: 'Candle'
};
const MACHINES = {
  genmitsu: {
    id: 'genmitsu', name: 'Genmitsu 4040-PRO MAX', kind: 'router', post: 'grbl', ext: '.nc',
    blurb: 'CNC router. Best for wood, plastics and thin aluminium.', run: 'Run the files with Candle (or your workshop\'s G-code sender) on the computer next to the machine.',
    over: {},
    cutters: [
      { id: 'g1', type: 'flat', dia: 3.175, flutes: 2, len: 12, cm: 'carbide', on: true, name: '' },
      { id: 'g2', type: 'flat', dia: 2, flutes: 2, len: 8, cm: 'carbide', on: true, name: '' },
      { id: 'g3', type: 'flat', dia: 1, flutes: 2, len: 4, cm: 'carbide', on: false, name: '' },
      { id: 'g4', type: 'flat', dia: 6, flutes: 2, len: 22, cm: 'carbide', on: false, name: 'Needs the 6 mm collet' },
      { id: 'g5', type: 'vbit', dia: 3.175, angle: 60, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: true, name: '' },
      { id: 'g6', type: 'vbit', dia: 6, angle: 90, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: true, name: '' }
    ]
  },
  dnc18: {
    id: 'dnc18', name: 'Warco DNC18', kind: 'mill', post: 'ddcs', ext: '.nc',
    blurb: 'CNC milling machine. For aluminium, brass, mild steel and plastics.', run: 'Copy the files to a USB stick and run them from the mill\'s DDCS Expert controller.',
    over: { bedX: 520, bedY: 200, bedZ: 260, maxFeed: 2000, maxPlunge: 300, rapid: 3000, accel: 150, spindleControl: true, minRpm: 100, maxRpm: 4500, dial: [], spinup: 3, margin: 10, sender: 'DDCS Expert' },
    cutters: [
      { id: 'd1', type: 'flat', dia: 3, flutes: 2, len: 8, cm: 'hss', on: true, name: '' },
      { id: 'd2', type: 'flat', dia: 6, flutes: 2, len: 13, cm: 'hss', on: true, name: '' },
      { id: 'd3', type: 'flat', dia: 10, flutes: 2, len: 22, cm: 'hss', on: true, name: '' },
      { id: 'd4', type: 'flat', dia: 6, flutes: 3, len: 13, cm: 'carbide', on: false, name: '' },
      { id: 'd5', type: 'vbit', dia: 10, angle: 90, tipD: 0, flutes: 2, len: 6, cm: 'hss', on: true, name: 'Chamfer / spot drill' },
      { id: 'd6', type: 'vbit', dia: 6, angle: 60, tipD: 0, flutes: 2, len: 6, cm: 'carbide', on: false, name: '' }
    ]
  }
};
// sensible ranges for technician settings: anything outside them would break toolpaths or estimates
const SET_LIMITS = {
  bedX: [50, 3000], bedY: [50, 3000], bedZ: [10, 500], maxFeed: [50, 20000], maxPlunge: [10, 5000], rapid: [100, 30000], accel: [1, 2000],
  minRpm: [50, 60000], maxRpm: [100, 60000], spinup: [0, 60], safeZ: [1, 50], through: [0, 5], margin: [0, 200], clampClear: [0, 100], clampPad: [0, 60],
  tabCount: [0, 12], tabWidth: [1, 50], tabHeight: [0.2, 20]
};
const CUTTER_LIMITS = { dia: [0.2, 30], flutes: [1, 6], len: [0.5, 100], angle: [15, 150], tipD: [0, 10] };
const MAT_LIMITS = { c3: [0.002, 0.3], c6: [0.002, 0.5], doc: [0.05, 10], depth: [0.02, 2], so: [0.05, 0.9], ramp: [1, 45], maxF: [20, 20000], maxP: [10, 5000] };
