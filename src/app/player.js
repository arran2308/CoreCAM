/* Plays the job: works out where the cutter is at any moment and removes the material it has passed through. */
const Player = (() => {
  const SPEEDS = [1, 5, 20, 100]; let run = null, stock = null, shots = [], done = 0, part = 0, t = 0, speed = 1, playing = false, last = 0, plan = null, which = 'all';
  function load(choice = 'all') {
    plan = J.plan; which = choice; const files = choice === 'all' ? plan.files : [plan.files[choice]], before = choice === 'all' ? 0 : choice;
    run = CORE.joinRuns(files, M().safeZ); stock = new CORE.Stock(layout().rect, J.thickness, M().through); shots = [];
    if (before) { const r = CORE.joinRuns(plan.files.slice(0, before), M().safeZ); CORE.runMoves(stock, r, 0, r.n); } // earlier files have already been cut
    shots = [{ at: 0, z: stock.z.slice() }]; done = 0; part = 0; t = 0; playing = false; Scene.load(run, stock); seek(0);
  }
  const indexAt = time => { let lo = 0, hi = run.n; while (lo < hi) { const m = (lo + hi) >> 1; if (run.time[m] <= time) lo = m + 1; else hi = m; } return lo; }; // moves finished by then
  const from = i => { const k = 3 * i; return run.start[i] ? [0, 0, run.safe] : [run.xyz[k - 3], run.xyz[k - 2], run.xyz[k - 1]]; };
  function seek(time) {
    t = Math.max(0, Math.min(run.total, time)); const i = t >= run.total ? run.n : indexAt(t), all = which === 'all' && plan.shots ? shots.concat(plan.shots) : shots;
    const best = all.reduce((a, s) => s.at <= i && s.at > a.at ? s : a, all[0]);
    if (i < done || best.at > done + 200) { stock.load(best.z); done = best.at; part = 0; }
    if (i > done) { CORE.runMoves(stock, run, done, i); done = i; part = 0; }
    let at;
    if (i >= run.n) { const k = 3 * (run.n - 1); at = { move: run.n, x: run.xyz[k], y: run.xyz[k + 1], z: run.xyz[k + 2], tool: null, file: run.tool[run.n - 1] }; }
    else { // part way along move i
      const a = from(i), k = 3 * i, t0 = i ? run.time[i - 1] : 0, f = Math.max(0, Math.min(1, (t - t0) / Math.max(1e-9, run.time[i] - t0))), p = q => [0, 1, 2].map(j => a[j] + (run.xyz[k + j] - a[j]) * q), q = p(f);
      if (run.feed[i] && f > part) { stock.cut(run.tools[run.tool[i]], ...p(part), ...q); part = f; }
      at = { move: i, x: q[0], y: q[1], z: q[2], tool: run.tools[run.tool[i]], file: run.tool[i] };
    }
    Scene.move(at); readout(at);
  }
  function readout(at) {
    const el = $('#clock'); if (!el) return; const end = t >= run.total;
    el.textContent = end ? `Finished in ${duration(run.total)}` : `${clock(t)} of ${clock(run.total)}`;
    $('#depth').textContent = end ? '' : `${plan.files.length > 1 && which === 'all' ? `File ${at.file + 1}, ` : ''}${at.z < 0 ? `${n1(-at.z, 1)} mm deep` : 'moving'}`;
    const s = $('#scrub'); if (document.activeElement !== s || playing) s.value = Math.round(t / run.total * 2000); button();
  }
  const button = () => { const b = $('#play'); if (b && b.dataset.on !== String(playing)) { b.dataset.on = playing; b.ariaLabel = playing ? 'Pause' : 'Play'; b.innerHTML = playing ? '<svg viewBox="0 0 20 20"><path d="M5 3.500h3.500v13H5zM11.500 3.500H15v13h-3.500z"/></svg>' : '<svg viewBox="0 0 20 20"><path d="M6 3l11 7-11 7z"/></svg>'; } };
  function frame(now) { if (!playing) return; const dt = Math.min(1, (now - last) / 1000); last = now; seek(t + dt * speed / 60); if (t >= run.total) playing = false; button(); if (playing) requestAnimationFrame(frame); }
  return {
    SPEEDS, load, seek, get ready() { return plan === J.plan && !!run; }, get which() { return which; }, get speed() { return speed; }, get playing() { return playing; }, get time() { return t; }, get total() { return run ? run.total : 0; },
    setSpeed(v) { speed = v; }, scrub(f) { playing = false; seek(run.total * f); button(); },
    toggle() { if (!run) return; playing = !playing; if (playing) { if (t >= run.total) seek(0); last = performance.now(); requestAnimationFrame(frame); } button(); }, stop() { playing = false; }, refresh() { if (run) seek(t); }
  };
})();
