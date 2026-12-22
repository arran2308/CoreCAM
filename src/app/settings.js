/* Workshop settings: kept on this computer, changed by a technician behind a PIN. IT can put one settings file on every
   PC; a newer file replaces the local settings when CoreCAM starts. The PIN stops casual changes. It isn't a lock. */
const SETTINGS_KEY = 'corecam.v3', OLD_KEY = 'corecam.v2', FIRST_PIN = '1234';
const pinCode = p => { let h = 5381; for (const c of 'corecam:' + p) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const inRange = (v, [lo, hi], def) => { v = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
const copy = o => JSON.parse(JSON.stringify(o));

function tidyMachine(id, saved) {
  const M = MACHINES[id], base = Object.assign({}, copy(MACHINE_BASE), copy(M.over)), s = saved || {}, o = Object.assign({}, base, s);
  for (const k in LIMITS.machine) o[k] = inRange(o[k], LIMITS.machine[k], base[k]);
  o.tabCount = Math.round(o.tabCount); o.jd = base.jd;
  o.dial = (Array.isArray(o.dial) ? o.dial : String(o.dial || '').split(/[,;\s]+/)).map(Number).filter(v => v >= 1000 && v <= 100000).sort((a, b) => a - b);
  o.minRpm = Math.min(o.minRpm, o.maxRpm); if (!['auto', 'on', 'off'].includes(o.finish)) o.finish = 'auto';
  o.spindleControl = !!o.spindleControl; o.conventional = o.conventional !== false; o.sender = String(o.sender || base.sender).slice(0, 40);
  o.photo = o.photo === 'none' || (typeof o.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(o.photo) && o.photo.length < 2e6) ? o.photo : '';
  o.materials = {};
  for (const m of MATERIALS) {
    if (m.millOnly && !M.mill) continue;
    const def = Object.assign({}, m, M.mill ? m.mill : {}), was = (s.materials || {})[m.id] || {};
    o.materials[m.id] = { on: was.on !== false }; for (const k of CUT_KEYS) o.materials[m.id][k] = inRange(was[k], LIMITS.material[k], def[k]);
  }
  const keep = Array.isArray(s.cutters) && (s.cuttersEdited || (s.libv || 1) >= SUPPLIED_CUTTERS);
  o.cuttersEdited = !!(keep && s.cuttersEdited); o.libv = SUPPLIED_CUTTERS;
  o.cutters = (keep ? s.cutters : copy(M.cutters)).filter(c => c && (c.type === 'flat' || c.type === 'vbit')).map((c, i) => {
    const q = { id: String(c.id || 'c' + i), type: c.type, on: c.on !== false, cm: c.cm === 'hss' ? 'hss' : 'carbide', name: String(c.name || '').replace(/^Tick when the workshop has one$/, '').slice(0, 60) }, def = { dia: 3, flutes: 2, len: 12, angle: 90, tipD: 0 };
    for (const k in LIMITS.cutter) q[k] = inRange(c[k], LIMITS.cutter[k], def[k]);
    q.flutes = Math.round(q.flutes); if (q.tipD >= q.dia) q.tipD = 0; return q;
  });
  return o;
}
function tidySettings(s) {
  s = s || {}; const o = { v: 3, pin: s.pin || pinCode(FIRST_PIN), pinSet: !!s.pinSet, site: s.site || 0, machines: {} };
  for (const id in MACHINES) o.machines[id] = tidyMachine(id, s.machines && s.machines[id]);
  return o;
}
const knownFile = s => s && (s.v === 2 || s.v === 3) && s.machines;
let SETTINGS = null;
const Settings = {
  load() {
    let found = null;
    const tries = [() => window.__ccNative && window.__ccNative.settings, () => localStorage.getItem(SETTINGS_KEY), () => localStorage.getItem(OLD_KEY)];
    for (const t of tries) { try { const s = JSON.parse(t() || 'null'); if (knownFile(s)) { found = s; break; } } catch (e) { /* unreadable: try the next */ } }
    SETTINGS = tidySettings(found);
  },
  save() {
    const text = JSON.stringify(SETTINGS);
    try { localStorage.setItem(SETTINGS_KEY, text); } catch (e) { /* storage is off: settings last until CoreCAM closes */ }
    Platform.keepSettings(text);
  },
  async applyDeployed() {
    const s = await Platform.deployedSettings();
    if (!knownFile(s) || !(s.stamp > SETTINGS.site)) return false;
    SETTINGS = tidySettings(s); SETTINGS.site = s.stamp; Settings.save(); return true;
  },
  exportText() { const o = copy(SETTINGS); delete o.site; o.stamp = Date.now(); return JSON.stringify(o, null, 2); },
  importText(text) { let s; try { s = JSON.parse(text); } catch (e) { s = null; } if (!knownFile(s)) throw new Error('That is not a CoreCAM settings file.'); SETTINGS = tidySettings(s); Settings.save(); },
  change(id, cutters) { if (cutters) SETTINGS.machines[id].cuttersEdited = true; SETTINGS.machines[id] = tidyMachine(id, SETTINGS.machines[id]); Settings.save(); },
  reset(id) { SETTINGS.machines[id] = tidyMachine(id); Settings.save(); },
  isPin: p => pinCode(p) === SETTINGS.pin,
  setPin(p) { SETTINGS.pin = pinCode(p); SETTINGS.pinSet = true; Settings.save(); }
};
const machinePhoto = id => { const p = SETTINGS.machines[id].photo; return p === 'none' ? '' : p || PHOTOS[id]; };
