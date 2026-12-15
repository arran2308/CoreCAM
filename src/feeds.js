/* ================= speeds and feeds =================
   Router (hand-set dial): pick the dial position that gives the fastest feed whose chip is still at least 75 % of
   the target chip load (thinner chips rub and melt plastics). Mill: spindle speed from the cutter's surface speed
   (HSS or carbide), up to the spindle maximum. Depth per pass and stepover come from the material. */
function matFor(mid, matId) {
  const base = MATERIALS.find(m => m.id === matId) || MATERIALS[0], M = MACHINES[mid];
  const v = Object.assign({}, base, M.kind === 'mill' ? base.mill || {} : {}, SET.machines[mid].materials[matId] || {});
  return v;
}
function feedsFor(mid, matId, c) {
  const ms = SET.machines[mid], M = MACHINES[mid], m = matFor(mid, matId), fl = Math.max(1, c.flutes), cone = c.type === 'vbit';
  const D = cone ? Math.max(1, Math.min(c.dia, 6) / 2) : c.dia;
  let chip = D <= 3 ? m.c3 * D / 3 : D >= 6 ? m.c6 * Math.min(D / 6, 1.3) : m.c3 + (m.c6 - m.c3) * (D - 3) / 3;
  chip = Math.max(chip, 0.004);
  const cap = Math.min(ms.maxFeed, m.maxF || ms.maxFeed);
  let rpm, feed, dial = -1;
  if (!ms.spindleControl && ms.dial.length) {
    const opts = ms.dial.map((r, i) => { const f = Math.min(cap, r * fl * chip); return { r, i, f, c: f / (r * fl) }; });
    const ok = opts.filter(o => o.c >= chip * 0.75);
    const best = ok.length ? ok.reduce((a, b) => b.f > a.f + 1e-6 ? b : a) : opts[0];
    rpm = best.r; dial = best.i; feed = Math.floor(best.f / 10) * 10;
  } else if (M.kind === 'mill') {
    const vc = (m.vc || {})[c.cm === 'hss' ? 'hss' : 'carbide'] || 100, Dv = cone ? Math.max(1, c.dia * 0.6) : c.dia;
    rpm = Math.min(ms.maxRpm, Math.max(ms.minRpm, vc * 1000 / (Math.PI * Dv)));
    feed = rpm * fl * chip;
    if (feed > cap) { feed = cap; rpm = Math.max(ms.minRpm, feed / (fl * chip)); }
    rpm = Math.max(ms.minRpm, Math.round(rpm / 50) * 50); feed = Math.round(feed / 10) * 10;
  } else {
    rpm = ms.maxRpm; feed = rpm * fl * chip;
    if (feed > cap) { feed = cap; rpm = Math.max(ms.minRpm, Math.min(ms.maxRpm, feed / (fl * chip))); }
    rpm = Math.round(rpm / 500) * 500; feed = Math.round(feed / 10) * 10;
  }
  feed = Math.max(60, feed);
  const plunge = Math.round(Math.max(30, Math.min(ms.maxPlunge, m.maxP || ms.maxPlunge, feed * 0.35)) / 10) * 10;
  let stepdown = cone ? Math.min(m.doc, 1) : Math.min(m.doc, c.dia * Math.max(0.05, m.depth), c.len * 0.9);
  stepdown = Math.max(0.05, Math.round(stepdown * 100) / 100);
  const stepover = Math.round(c.dia * m.so * 100) / 100;
  return { rpm, feed, plunge, stepdown, stepover, ramp: m.ramp, chip, dial };
}
// how to set the speed: "dial 3 (about 14,000 rpm)" on a hand-set router, otherwise the rpm
function speedText(mid, f) {
  const ms = SET.machines[mid], n = Math.round(f.rpm).toLocaleString('en-GB');
  if (ms.spindleControl || f.dial < 0) return `${n} rpm`;
  return `dial ${f.dial + 1} (about ${n} rpm)`;
}
