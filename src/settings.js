/* ================= settings: technician-controlled, stored per computer =================
   Students never see these. A technician changes them behind a PIN. IT can deploy one settings file to every
   PC (Windows: C:\ProgramData\CoreCAM\settings.json, Mac: /Library/Application Support/CoreCAM/settings.json);
   a newer deployed file replaces the local settings when CoreCAM starts. */
const KEY = 'corecam.v2';
const DEFAULT_PIN = '1234';
const pinHash = p => { let h = 5381; for (const c of 'corecam:' + String(p)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const clampNum = (v, L) => { v = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(v) ? Math.min(L[1], Math.max(L[0], v)) : null; };

function machineDefaults(id) {
  const M = MACHINES[id], mill = M.kind === 'mill';
  const o = JSON.parse(JSON.stringify(Object.assign({}, MACHINE_DEFAULTS, M.over)));
  o.materials = {};
  for (const m of MATERIALS) {
    if (m.millOnly && !mill) continue;
    const v = mill ? Object.assign({}, m, m.mill) : m;
    o.materials[m.id] = Object.assign({ on: true }, Object.fromEntries(MATKEYS.map(k => [k, v[k]])));
  }
  o.cutters = JSON.parse(JSON.stringify(M.cutters));
  return o;
}
function normMachine(id, s) {
  const d = machineDefaults(id), o = Object.assign({}, d, s || {});
  for (const k in SET_LIMITS) { const v = clampNum(o[k], SET_LIMITS[k]); o[k] = v === null ? d[k] : v; }
  o.tabCount = Math.round(o.tabCount);
  if (!Array.isArray(o.dial)) o.dial = String(o.dial || '').split(/[,;\s]+/).map(Number).filter(v => v > 0);
  o.dial = o.dial.map(Number).filter(v => v >= 1000 && v <= 100000).sort((a, b) => a - b);
  if (o.minRpm > o.maxRpm) o.minRpm = o.maxRpm;
  if (!['auto', 'on', 'off'].includes(o.finish)) o.finish = 'auto';
  // a photo of the workshop's own machine, set by a technician
  // '' = the supplied photo, 'none' = the drawing
  o.photo = o.photo === 'none' || (typeof o.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(o.photo) && o.photo.length < 2e6) ? o.photo : '';
  o.materials = {};
  for (const k in d.materials) {
    const v = Object.assign({}, d.materials[k], ((s && s.materials) || {})[k] || {});
    for (const q in MAT_LIMITS) { const n = clampNum(v[q], MAT_LIMITS[q]); v[q] = n === null ? d.materials[k][q] : n; }
    v.on = v.on !== false; o.materials[k] = v;
  }
  // keep the technician's cutter list; replace an untouched one with the current supplied list
  const keep = Array.isArray(s && s.cutters) && (s.cuttersEdited || (s.libv || 1) >= LIBV);
  const cs = keep ? s.cutters : d.cutters;
  o.cuttersEdited = !!(keep && s.cuttersEdited); o.libv = LIBV;
  o.cutters = cs.filter(c => c && (c.type === 'flat' || c.type === 'vbit')).map((c, i) => {
    const q = Object.assign({ id: 'c' + i + '_' + Math.random().toString(36).slice(2, 6), flutes: 2, len: 10, angle: 90, tipD: 0, cm: 'carbide', on: true, name: '' }, c);
    for (const k in CUTTER_LIMITS) { const n = clampNum(q[k], CUTTER_LIMITS[k]); q[k] = n === null ? 1 : n; }
    q.flutes = Math.round(q.flutes); q.cm = q.cm === 'hss' ? 'hss' : 'carbide'; q.on = q.on !== false; q.name = String(q.name || '').slice(0, 60);
    if (q.type === 'vbit' && q.tipD >= q.dia) q.tipD = 0;
    return q;
  });
  return o;
}
function normSettings(s) {
  const o = { v: 2, pin: (s && s.pin) || pinHash(DEFAULT_PIN), pinSet: !!(s && s.pinSet), site: (s && s.site) || 0, last: s && MACHINES[s.last] ? s.last : null, machines: {} };
  for (const id in MACHINES) o.machines[id] = normMachine(id, s && s.machines && s.machines[id]);
  return o;
}
const nativeBridge = () => { try { return window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.cc ? window.webkit.messageHandlers.cc : null; } catch (e) { return null; } };
const nativeCall = msg => { const b = nativeBridge(); return b ? Promise.resolve(b.postMessage(msg)) : Promise.reject(new Error('no bridge')); };
const isWinApp = () => { try { return new URLSearchParams(location.search).has('ccwin'); } catch (e) { return false; } };

let SET = null;
function loadSettings() {
  let raw = null;
  try { if (window.__ccNative && window.__ccNative.settings) raw = window.__ccNative.settings; } catch (e) {}
  try { if (!raw) raw = localStorage.getItem(KEY); } catch (e) {}
  let s = null; try { s = JSON.parse(raw || 'null'); } catch (e) {}
  SET = normSettings(s && s.v === 2 ? s : null);
}
function saveSettings() {
  const j = JSON.stringify(SET);
  try { localStorage.setItem(KEY, j); } catch (e) {}
  if (nativeBridge()) nativeCall({ action: 'storeSettings', data: j }).catch(() => {});
}
// a deployed settings file (from IT) replaces local settings when it is newer than the last one applied
async function applySiteSettings() {
  let site = null;
  try { if (window.__ccSite) site = typeof window.__ccSite === 'string' ? JSON.parse(window.__ccSite) : window.__ccSite; } catch (e) {}
  if (!site && isWinApp()) {
    try { const r = await Promise.race([fetch('/site-settings.json', { cache: 'no-store' }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500))]); if (r.ok) site = await r.json(); } catch (e) {}
  }
  if (!site || site.v !== 2 || !(site.stamp > 0) || site.stamp <= SET.site) return false;
  const keepLast = SET.last;
  SET = normSettings(site); SET.site = site.stamp; SET.last = keepLast;
  saveSettings();
  return true;
}
// settings as a file a technician can hand to IT for deployment
function exportSettings() {
  const o = JSON.parse(JSON.stringify(SET)); delete o.last; delete o.site; o.stamp = Date.now();
  return JSON.stringify(o, null, 2);
}
function importSettings(text) {
  const s = JSON.parse(text);
  if (!s || s.v !== 2 || !s.machines) throw new Error('This is not a CoreCAM settings file.');
  const keepLast = SET.last; SET = normSettings(s); SET.last = keepLast; saveSettings();
}
const checkPin = p => pinHash(p) === SET.pin;
function setPin(p) { SET.pin = pinHash(p); SET.pinSet = true; saveSettings(); }
function resetMachine(id) { SET.machines[id] = normMachine(id, null); saveSettings(); }
