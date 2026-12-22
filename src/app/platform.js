/* What differs between the Windows app, the Mac app and a plain browser: saving, printing, deployed settings. */
const Platform = {
  bridge() { try { return window.webkit.messageHandlers.cc || null; } catch (e) { return null; } },   // Mac app
  windows: (() => { try { return new URLSearchParams(location.search).has('ccwin'); } catch (e) { return false; } })(),
  call(message) { return Promise.resolve(Platform.bridge().postMessage(message)); },
  keepSettings(text) { if (Platform.bridge()) Platform.call({ action: 'storeSettings', data: text }).catch(() => {}); },
  async deployedSettings() {
    try {
      if (window.__ccSite) return typeof window.__ccSite === 'string' ? JSON.parse(window.__ccSite) : window.__ccSite;
      if (Platform.windows) { const r = await fetch('/site-settings.json', { cache: 'no-store', signal: AbortSignal.timeout(1500) }); if (r.ok) return await r.json(); }
    } catch (e) { /* none deployed */ }
    return null;
  },
  stayAwake() { if (Platform.windows) setInterval(() => fetch('/cc-ping', { cache: 'no-store' }).catch(() => {}), 20000); },
  /* Save files together. Returns where they went, or null if cancelled. Throws if they could not be written. */
  async save(files) {
    if (Platform.bridge()) { const r = await Platform.call({ action: 'saveMany', files }); return r === 'cancel' ? null : String(r); }
    if (Platform.windows && window.__ccToken) {
      let j = null;
      try { j = await (await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CC-Token': window.__ccToken }, body: JSON.stringify({ files }) })).json(); } catch (e) { /* the launcher has closed, for example after the PC slept: save the browser's way */ }
      if (j) { if (j.cancel) return null; if (j.ok) return j.folder; throw new Error(j.error || 'The files could not be saved.'); }
    }
    if (window.showDirectoryPicker) {
      let dir; try { dir = await window.showDirectoryPicker({ id: 'corecam', mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return null; }
      if (dir) { for (const f of files) { const w = await (await dir.getFileHandle(f.filename, { create: true })).createWritable(); await w.write(f.data); await w.close(); } return dir.name; }
    }
    for (const f of files) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.data], { type: 'text/plain' })); a.download = f.filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000); await new Promise(r => setTimeout(r, 300));
    }
    return 'the Downloads folder';
  },
  print() { if (Platform.bridge()) Platform.call({ action: 'print' }).catch(() => window.print()); else window.print(); }
};
