/* ================= small pictures used to explain things ================= */
const ICON = {
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg>',
  good: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-7M9 14l3-3 3 3"/></svg>'
};
const msg = (kind, html) => `<div class="msg ${kind}">${ICON[kind === 'error' ? 'error' : kind === 'warn' ? 'warn' : kind === 'good' ? 'good' : 'info']}<div>${html}</div></div>`;

// cross-sections showing what each cut does to the material
function cutPic(type) {
  const col = `var(--c-${type})`, blk = (d) => `<path d="${d}" fill="#e7dcc6" stroke="#9c8a66" stroke-width="1"/>`;
  const P = {
    outside: blk('M4 16H46V40H4Z') + blk('M54 16H70V40H54Z') + `<path d="M46 12V43M54 12V43" stroke="${col}" stroke-width="1.6" stroke-dasharray="2 2"/><text x="22" y="10" font-size="8" fill="${col}" text-anchor="middle" font-weight="700">part</text>`,
    inside: blk('M4 16H28V40H4Z') + blk('M46 16H70V40H46Z') + `<text x="37" y="31" font-size="8" fill="${col}" text-anchor="middle" font-weight="700">hole</text>`,
    pocket: blk('M4 16H22V28H52V16H70V40H4Z') + `<path d="M22 28H52" stroke="${col}" stroke-width="2.4"/>`,
    engrave: blk('M4 16H35V19H39V16H70V40H4Z') + `<path d="M35 19H39" stroke="${col}" stroke-width="2.4"/>`,
    vcarve: blk('M4 16H27L37 30L47 16H70V40H4Z') + `<path d="M27 16L37 30L47 16" fill="none" stroke="${col}" stroke-width="2.4"/>`,
    chamfer: blk('M4 16H40L48 24V40H4Z') + `<path d="M40 16L48 24" stroke="${col}" stroke-width="2.6"/>`,
    none: blk('M4 16H70V40H4Z') + `<path d="M10 10L64 44M64 10L10 44" stroke="#a3aab6" stroke-width="1.4"/>`
  };
  return `<svg viewBox="0 0 74 46">${P[type] || P.none}</svg>`;
}
// tiny glyphs for the cut buttons
function cutGlyph(type) {
  const G = {
    outside: '<rect x="3" y="3" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.4 1.6"/>',
    inside: '<rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.6" fill="currentColor"/>',
    pocket: '<rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="currentColor" opacity=".45"/><rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
    engrave: '<path d="M2 11c3-6 5 2 8-3s3-3 4-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    vcarve: '<path d="M3 3l5 10 5-10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    chamfer: '<path d="M2 14V8l6-6h6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    none: '<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  };
  return `<svg viewBox="0 0 16 16">${G[type]}</svg>`;
}
// side view of a cutter
function cutterPic(c, h = 72) {
  const s = h / 72, w = 46 * s;
  const shank = `<rect x="${15 * s}" y="0" width="${16 * s}" height="${30 * s}" rx="${2 * s}" fill="#c7ccd5" stroke="#8b93a1"/>`;
  if (c.type === 'vbit') {
    const a = Math.max(20, Math.min(150, c.angle)) * Math.PI / 360, half = 16 * s / 2 + 4 * s, len = Math.min(38 * s, half / Math.tan(a));
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${shank}<path d="M${23 * s - half} ${30 * s} H${23 * s + half} L${23 * s} ${30 * s + len} Z" fill="#aeb5c1" stroke="#7a8290"/><text x="${23 * s}" y="${h - 1}" font-size="${10 * s}" text-anchor="middle" fill="#5d6778" font-weight="700">${fmt(c.angle, 0)}°</text></svg>`;
  }
  const cw = Math.max(8, Math.min(30, 6 + c.dia * 2.4)) * s, fl = 32 * s;
  let helix = ''; for (let y = 32 * s; y < 30 * s + fl; y += 7 * s) helix += `<path d="M${23 * s - cw / 2} ${y} L${23 * s + cw / 2} ${y + 4 * s}" stroke="#7a8290" stroke-width="1"/>`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${shank}<rect x="${23 * s - cw / 2}" y="${30 * s}" width="${cw}" height="${fl}" rx="${1.5 * s}" fill="#aeb5c1" stroke="#7a8290"/>${helix}<text x="${23 * s}" y="${h - 1}" font-size="${10 * s}" text-anchor="middle" fill="#5d6778" font-weight="700">Ø${fmt(c.dia, 2)}</text></svg>`;
}
const machinePic = {
  genmitsu: `<svg viewBox="0 0 240 170"><rect x="20" y="118" width="200" height="16" rx="3" fill="#56606f"/><rect x="34" y="104" width="172" height="16" rx="2" fill="#d8c49c" stroke="#a48d60"/>
    <rect x="30" y="34" width="14" height="86" rx="3" fill="#3d4552"/><rect x="196" y="34" width="14" height="86" rx="3" fill="#3d4552"/><rect x="26" y="30" width="188" height="20" rx="4" fill="#2f3743"/>
    <rect x="104" y="22" width="34" height="46" rx="5" fill="#2457d6"/><rect x="111" y="66" width="20" height="22" rx="3" fill="#c7ccd5"/><path d="M117 88h8l-4 12z" fill="#8b93a1"/>
    <rect x="60" y="96" width="22" height="9" rx="2" fill="#f59e0b"/><rect x="158" y="96" width="22" height="9" rx="2" fill="#f59e0b"/></svg>`,
  dnc18: `<svg viewBox="0 0 240 170"><rect x="40" y="150" width="160" height="14" rx="3" fill="#56606f"/><rect x="146" y="20" width="40" height="132" rx="4" fill="#4a5361"/>
    <rect x="70" y="22" width="96" height="48" rx="6" fill="#2b8a57"/><rect x="88" y="70" width="26" height="22" rx="3" fill="#3a434f"/><rect x="95" y="92" width="12" height="18" rx="2" fill="#c7ccd5"/><path d="M98 110h6v10h-6z" fill="#8b93a1"/>
    <rect x="46" y="128" width="120" height="14" rx="3" fill="#6b7482"/><rect x="72" y="114" width="58" height="14" rx="2" fill="#3a434f"/><rect x="84" y="118" width="34" height="8" fill="#cfd5dd"/>
    <rect x="190" y="44" width="34" height="46" rx="4" fill="#1f2630"/><rect x="194" y="48" width="26" height="18" rx="2" fill="#5fb3ff"/></svg>`
};
function originPic(kind) {
  const dot = kind === 'center' ? [40, 26] : [14, 44];
  return `<svg viewBox="0 0 80 54" width="80" height="54"><rect x="14" y="8" width="52" height="36" rx="5" fill="#e7dcc6" stroke="#9c8a66"/><circle cx="34" cy="26" r="6" fill="#fbfbfd" stroke="#9c8a66"/>
    <path d="M${dot[0]} ${dot[1]}h16" stroke="#e4572e" stroke-width="2.2"/><path d="M${dot[0]} ${dot[1]}v-16" stroke="#17914a" stroke-width="2.2"/><circle cx="${dot[0]}" cy="${dot[1]}" r="4.2" fill="#fff" stroke="#18202e" stroke-width="2"/><circle cx="${dot[0]}" cy="${dot[1]}" r="1.6" fill="#18202e"/></svg>`;
}
function holdPic(kind) {
  const base = '<rect x="6" y="36" width="68" height="8" rx="2" fill="#56606f"/><rect x="16" y="26" width="48" height="10" rx="1.5" fill="#d8c49c" stroke="#a48d60"/>';
  const P = {
    clamps: base + '<rect x="8" y="20" width="16" height="7" rx="1.5" fill="#f59e0b"/><rect x="56" y="20" width="16" height="7" rx="1.5" fill="#f59e0b"/><path d="M12 20v16M68 20v16" stroke="#3d4552" stroke-width="2.4"/>',
    tape: base + '<path d="M20 35h40" stroke="#5fa8ff" stroke-width="2.6" stroke-dasharray="5 3"/>',
    vice: '<rect x="6" y="38" width="68" height="8" rx="2" fill="#56606f"/><rect x="8" y="14" width="12" height="24" rx="2" fill="#3a434f"/><rect x="60" y="14" width="12" height="24" rx="2" fill="#3a434f"/><rect x="22" y="30" width="36" height="5" fill="#9aa3b1"/><rect x="20" y="18" width="40" height="12" rx="1" fill="#d6d9de" stroke="#8b93a1"/>'
  };
  return `<svg viewBox="0 0 80 50" width="80" height="50">${P[kind]}</svg>`;
}
