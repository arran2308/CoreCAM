/* Small helpers for the page. */
const $ = q => document.querySelector(q);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const n1 = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-GB', { maximumFractionDigits: d });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const duration = min => { const s = Math.round(min * 60); if (s < 60) return plural(s, 'second'); const t = Math.round(s / 60); return s >= 3600 ? `${Math.floor(t / 60)} h ${t % 60} min` : s < 600 && s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.round(s / 60)} min`; };
const clock = min => { const s = Math.max(0, Math.round(min * 60)), h = Math.floor(s / 3600), p = v => String(v).padStart(2, '0'); return (h ? h + ':' + p(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ':' + p(s % 60); };

/* Change the page to match some HTML, touching only what is different, so focus, typing and scrolling are left alone. */
function show(el, html, force) { if (el.__html === html && !force) return; el.__html = html; const t = document.createElement('template'); t.innerHTML = html; match(el, t.content); }
function match(a, b) {
  let x = a.firstChild, y = b.firstChild;
  while (y) {
    const next = y.nextSibling;
    if (!x) a.append(y);
    else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.dataset && x.dataset.key) !== (y.dataset && y.dataset.key)) { const after = x.nextSibling; a.replaceChild(y, x); x = after; }
    else {
      if (x.nodeType === 3) { if (x.data !== y.data) x.data = y.data; }
      else if (x.nodeType === 1) {
        for (const q of [...x.attributes]) if (!y.hasAttribute(q.name)) x.removeAttribute(q.name);
        for (const q of y.attributes) if (x.getAttribute(q.name) !== q.value) x.setAttribute(q.name, q.value);
        if (x.nodeName === 'INPUT') { x.checked = y.checked; if (x !== document.activeElement && x.value !== y.value) x.value = y.value; }
        if (x.nodeName !== 'svg' || x.outerHTML !== y.outerHTML) match(x, y);
        if (x.nodeName === 'SELECT') x.value = y.value;
      }
      x = x.nextSibling;
    }
    y = next;
  }
  while (x) { const after = x.nextSibling; x.remove(); x = after; }
}
function toast(text) { const d = document.createElement('div'); d.className = 'toast'; d.role = 'status'; d.textContent = text; document.body.append(d); setTimeout(() => d.remove(), 3200); }
function dialog(html, cls = '') {
  const d = document.createElement('dialog'); d.className = cls; d.innerHTML = html; document.body.append(d); d.showModal();
  d.addEventListener('close', () => d.remove()); return d;
}
const confirmBox = (text, yes) => new Promise(done => {
  const d = dialog(`<p>${esc(text)}</p><div class="row end"><button class="button" value="">Cancel</button><button class="button main" value="yes">${esc(yes)}</button></div>`, 'ask');
  d.onclick = e => { const b = e.target.closest('button'); if (b) d.close(b.value); }; d.addEventListener('close', () => done(d.returnValue === 'yes'));
});
const chooseFile = (accept, then) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => i.files[0] && then(i.files[0]); i.click(); };
