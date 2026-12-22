/* Small drawings used to explain choices. */
const WOOD = '#e9d8b4', WOOD_LINE = '#9b8152';
const cutPicture = (type, bevel) => { // the material from the side
  const c = CUTS[type] ? CUTS[type].colour : CHAMFER_COLOUR, block = d => `<path d="${d}" fill="${WOOD}" stroke="${WOOD_LINE}"/>`;
  const P = {
    outside: block('M1.5 13h11v14h-11zM43.500 13h11v14h-11z') + block('M17.500 13h21v14h-21z') + `<path d="M17 11v18M39 11v18" stroke="${c}" stroke-width="2.200"/>`,
    inside: block('M1.500 13h16v14h-16zM38.500 13h16v14h-16z') + `<path d="M18 11v18M38 11v18" stroke="${c}" stroke-width="2.200"/>`,
    pocket: block('M1.500 13h15v7h23v-7h15v14h-53z') + `<path d="M16.500 13v7h23v-7" fill="none" stroke="${c}" stroke-width="2.200"/>`,
    island: block('M1.500 13h9v7h11v-7h13v7h11v-7h9v14h-53z') + `<path d="M21.500 13h13" stroke="${c}" stroke-width="2.800"/>`,
    engrave: block('M1.500 13h24v3h5v-3h24v14h-53z') + `<path d="M25.500 13v3h5v-3" fill="none" stroke="${c}" stroke-width="2.200"/>`,
    vcarve: block('M1.500 13h18l8.500 10 8.500-10h18v14h-53z') + `<path d="M19.500 13l8.500 10 8.500-10" fill="none" stroke="${c}" stroke-width="2.200"/>`,
    none: block('M1.500 13h53v14h-53z'),
    chamfer: block('M1.500 13h33l6 6v8h-39z') + `<path d="M34.500 13l6 6" stroke="${c}" stroke-width="2.800"/>`
  };
  return `<svg class="cutpic" viewBox="0 0 56 34" aria-hidden="true">${P[bevel ? 'chamfer' : type]}</svg>`;
};
const shapePicture = (s, colour) => { // the shape itself, as drawn
  const [x0, y0, x1, y1] = s.box, k = 30 / Math.max(x1 - x0, y1 - y0, 0.01), n = s.xy.length, step = Math.max(2, 2 * Math.ceil(n / 240)); let d = '';
  for (let i = 0; i < n; i += step) d += (i ? 'L' : 'M') + (18 + (s.xy[i] - (x0 + x1) / 2) * k).toFixed(1) + ' ' + (18 - (s.xy[i + 1] - (y0 + y1) / 2) * k).toFixed(1);
  return `<svg class="shapepic" viewBox="0 0 36 36" aria-hidden="true"><path d="${d}${s.closed ? 'Z' : ''}" fill="${s.closed ? colour + '22' : 'none'}" stroke="${colour}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
};
const cutterPicture = c => {
  const w = c.type === 'vbit' ? 15 : Math.max(5, Math.min(16, 3 + c.dia * 2)), x = 18 - w / 2;
  const tip = c.type === 'vbit' ? `<path d="M${x} 38h${w}l${-w / 2} ${Math.min(26, w / 2 / Math.tan(Math.max(30, c.angle) * Math.PI / 360))}z" fill="#8fa0b8"/>`
    : `<path d="M${x} 38h${w}v24h${-w}z" fill="#8fa0b8"/><path d="M${x} 47l${w}-6M${x} 54l${w}-6M${x} 61l${w}-6" stroke="#fff" stroke-width="1.6"/>`;
  return `<svg class="cutterpic" viewBox="0 0 36 68" aria-hidden="true"><path d="M12 4h12v34H12z" fill="#c3ccd9"/><path d="M12 30h12v5H12z" fill="#ffb020"/>${tip}</svg>`;
};
const zeroPicture = centre => { const x = centre ? 48 : 22, y = centre ? 30 : 46; return `<svg viewBox="0 0 96 60" aria-hidden="true"><path d="M22 14h52v32H22z" fill="${WOOD}" stroke="${WOOD_LINE}"/><path d="M${x} ${y}h18M${x} ${y}v-18" stroke="#16243d" stroke-width="2"/>${datum(x, y, 6)}</svg>`; };
/* The zero mark: a quartered circle, as used for reference points on engineering drawings. */
const datum = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#16243d" stroke-width="1.4"/><path d="M${x} ${y}V${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}ZM${x} ${y}V${y + r}A${r} ${r} 0 0 1 ${x - r} ${y}Z" fill="#ffb020" stroke="#16243d" stroke-width="1"/>`;
const holdPicture = k => {
  const bed = '<path d="M8 44h80v7H8z" fill="#8fa0b8"/>', sheet = `<path d="M22 34h52v10H22z" fill="${WOOD}" stroke="${WOOD_LINE}"/>`, red = '#d23f3f';
  return `<svg viewBox="0 0 96 60" aria-hidden="true">${k === 'vice' ? `<path d="M8 46h80v6H8z" fill="#8fa0b8"/><path d="M14 20h12v26H14zM70 20h12v26H70z" fill="${red}"/><path d="M30 36h36v10H30z" fill="#c3ccd9"/><path d="M26 24h44v12H26z" fill="${WOOD}" stroke="${WOOD_LINE}"/>` : k === 'tape' ? bed + sheet + '<path d="M26 44h44" stroke="#2457d6" stroke-width="3" stroke-dasharray="7 4"/>' : bed + sheet + `<path d="M12 27h20v7H12zM64 27h20v7H64z" fill="${red}"/><path d="M17 27v17M79 27v17" stroke="#56657e" stroke-width="3"/>`}</svg>`;
};
const machineDrawing = id => `<svg viewBox="0 0 240 170" aria-hidden="true"><g fill="#c3ccd9">${id === 'dnc18' ? '<path d="M44 148h150v14H44zM146 20h38v128h-38z"/><path d="M70 22h96v50H70z" fill="#2457d6"/><path d="M90 72h24v22H90zM50 126h120v14H50z"/>' : '<path d="M20 118h200v16H20z"/><path d="M34 40h14v80H34zM192 40h14v80h-14zM28 30h184v18H28z"/><path d="M104 22h34v48h-34z" fill="#2457d6"/><path d="M112 70h18v20h-18z"/>'}</g></svg>`;
const ICONS = { error: '<path d="M10 5.500v5.500M10 14h.01"/><circle cx="10" cy="10" r="8"/>', warn: '<path d="M10 2.500 1.800 17h16.400zM10 8v4.500M10 14.800h.01"/>', note: '<circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6h.01"/>', good: '<circle cx="10" cy="10" r="8"/><path d="m6.500 10.300 2.500 2.500 4.500-5.300"/>' };
const notice = (type, html) => `<div class="notice ${type}"${type === 'error' ? ' role="alert"' : ''}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[type]}</svg><div>${html}</div></div>`;
