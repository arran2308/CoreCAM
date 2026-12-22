/* Speeds and feeds. `mat` holds the cutting data for one material on one machine, `m` the machine's settings.
   Hand-set router: the dial position with the fastest feed whose chip is still at least 75% of the target (a thinner
   chip rubs and melts plastics). Spindle set by the G-code: speed from the cutter's surface speed, up to its limit. */
function feedsFor(m, mat, c) {
  const cone = c.type === 'vbit', D = cone ? Math.max(1, Math.min(c.dia, 6) / 2) : c.dia, teeth = Math.max(1, c.flutes);
  const chip = Math.max(0.004, D <= 3 ? mat.c3 * D / 3 : D >= 6 ? mat.c6 * Math.min(D / 6, 1.3) : mat.c3 + (mat.c6 - mat.c3) * (D - 3) / 3);
  const cap = Math.min(m.maxFeed, mat.maxF || m.maxFeed);
  let rpm, feed, dial = 0;
  if (!m.spindleControl && m.dial.length) {
    const options = m.dial.map((r, i) => ({ rpm: r, dial: i + 1, feed: Math.min(cap, r * teeth * chip) }));
    const good = options.filter(o => o.feed / (o.rpm * teeth) >= chip * 0.75);
    const best = good.reduce((a, b) => (!a || b.feed > a.feed + 1e-6 ? b : a), null) || options[0];
    rpm = best.rpm; dial = best.dial; feed = Math.floor(best.feed / 10) * 10;
  } else {
    const surface = (mat.vc || {})[c.cm === 'hss' ? 'hss' : 'carbide'], dv = cone ? Math.max(1, c.dia * 0.6) : c.dia;
    rpm = m.spindleControl && surface ? Math.min(m.maxRpm, Math.max(m.minRpm, surface * 1000 / (Math.PI * dv))) : m.maxRpm;
    feed = rpm * teeth * chip;
    if (feed > cap) { feed = cap; rpm = Math.max(m.minRpm, Math.min(m.maxRpm, feed / (teeth * chip))); }
    rpm = Math.max(m.minRpm, Math.round(rpm / 50) * 50); feed = Math.round(feed / 10) * 10;
  }
  feed = Math.max(60, feed);
  const plunge = Math.round(Math.max(30, Math.min(m.maxPlunge, mat.maxP || m.maxPlunge, feed * 0.35)) / 10) * 10;
  const down = cone ? Math.min(mat.doc, 1) : Math.min(mat.doc, c.dia * Math.max(0.05, mat.depth), c.len * 0.9);
  return { rpm, dial, feed, plunge, stepdown: Math.max(0.05, Math.round(down * 100) / 100), stepover: Math.round(c.dia * mat.so * 100) / 100, ramp: mat.ramp };
}
