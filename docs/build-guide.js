// Builds dist/CoreCAM Guide.pdf from the application itself: its pictures, settings and calculated values.
const fs = require('fs'), os = require('os'), path = require('path'), root = path.join(__dirname, '..'), at = f => path.join(root, f);
const { launch, PAGE } = require('../test/browser.js'), text = require('./guide.js'), version = fs.readFileSync(at('VERSION'), 'utf8').trim();
const uri = (type, b) => `data:${type};base64,${b.toString('base64')}`;

(async () => {
  const browser = await launch(), p = await browser.newPage({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 2 }), shots = {};
  await p.goto(PAGE); await p.waitForSelector('#content h1');
  const act = (n, id) => p.click(`[data-do=${n}]${id === undefined ? '' : `[data-id="${id}"]`}`), next = () => p.click('#next');
  const shoot = async (n, target = p) => { await p.mouse.move(640, 5); await p.waitForTimeout(350); shots[n] = uri('image/jpeg', await target.screenshot({ type: 'jpeg', quality: 86 })); };
  await p.setViewportSize({ width: 1280, height: 742 }); await shoot('machine'); await p.setViewportSize({ width: 1280, height: 700 }); await act('machine', 'genmitsu'); await act('sample', 'bracket'); await shoot('drawing');
  await next(); await act('material', 'wood'); await act('thickness', 12); await shoot('material');
  await next(); await act('group', 2); await act('cut', 'pocket'); await p.fill('[data-set=depth]', '4'); await p.waitForTimeout(300);
  await p.$eval('#content', e => { e.scrollTop = 0; }); await p.evaluate(() => document.activeElement.blur()); await shoot('cuts');
  await next(); await p.waitForFunction(() => J.plan && J.plan.files.length); await shoot('cutters');
  await next(); await p.waitForTimeout(500); await p.evaluate(() => Player.scrub(0.62)); await shoot('preview'); fs.writeFileSync(path.join(__dirname, 'preview.jpg'), await p.screenshot({ type: 'jpeg', quality: 82 }));
  await next(); await shoot('save');
  const job = await p.evaluate(() => ({ files: J.plan.files.map(fileName), code: J.plan.files[0].gcode }));
  await p.evaluate(() => { window.print = () => {}; }); await act('print'); await p.emulateMedia({ media: 'print' }); await p.setViewportSize({ width: 703, height: 900 });
  await p.addStyleTag({ content: '#sheet { padding: 34px 36px; }' }); shots.sheet = uri('image/jpeg', await p.screenshot({ type: 'jpeg', quality: 88 })); await p.emulateMedia({ media: 'screen' }); await p.setViewportSize({ width: 1280, height: 800 });
  await act('settings'); await p.fill('#pin', '1234'); await p.keyboard.press('Enter'); await p.click('[data-machine=genmitsu]'); await p.waitForTimeout(100);
  const crop = async (n, height) => { const b = await p.locator('dialog.workshop, .workshop').first().boundingBox(); await p.waitForTimeout(200); shots[n] = uri('image/jpeg', await p.screenshot({ type: 'jpeg', quality: 88, clip: { x: b.x, y: b.y, width: b.width, height } })); };
  await crop('cutterset', 535); await p.click('[data-tab=materials]'); await crop('materialset', 480);

  const facts = await p.evaluate(() => {
    const clean = id => { const { photo, ...m } = SETTINGS.machines[id]; return m; }, list = id => { const n = materialsFor(id).map(m => m.name).map((s, i) => (i && s !== 'HDPE' ? s.toLowerCase() : s)); return n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
    const feeds = id => materialsFor(id).flatMap(q => SETTINGS.machines[id].cutters.filter(c => c.type === 'flat').map(c => { const m = SETTINGS.machines[id], f = CORE.feedsFor(m, { vc: q.vc, ...m.materials[q.id] }, c); return [q.name, `${c.dia} mm, ${c.flutes} flutes`, ...(f.dial ? [f.dial] : []), Math.round(f.rpm).toLocaleString('en-GB'), f.feed, f.plunge, f.stepdown]; }));
    const both = f => ({ genmitsu: f('genmitsu'), dnc18: f('dnc18') }), size = id => largestPart(id).join(' × ') + ' mm';
    return { settings: both(clean), materials: both(list), largest: both(size), feeds: both(feeds), photos: both(machinePhoto), pictures: Object.fromEntries(Object.keys(CUTS).map(k => [k, cutPicture(k)])) };
  });
  const vice = await p.evaluate(() => { document.querySelector('[data-done]').click(); useMachine('dnc18'); J.hold = 'vice'; J.material = 'alu'; J.thickness = 10; settleCuts(); return layoutPicture(); });
  const cut = (k, name, t) => ({ name, text: t, picture: facts.pictures[k] || '' });
  const cuts = [cut('outside', 'Cut out', 'Cuts right through, outside the line. Small tabs hold the part in the sheet until it is snapped out.'), cut('inside', 'Hole', 'Cuts right through, inside the line. A large offcut is held by tabs as well.'), cut('pocket', 'Pocket', 'Clears the inside to a set depth and leaves a flat floor. A hole can be placed inside a pocket, as in a counterbore.'), cut('island', 'Leave raised', 'For a shape inside a pocket or V-carving. It stays at full height while the area round it is cut away.'), cut('engrave', 'Engrave', 'Cuts a shallow groove along the line itself.'), cut('vcarve', 'V-carve', 'Carves the inside with sloping walls, for crisp letters and logos. Needs a V-bit.'), cut('none', 'Skip', 'Leaves the shape out of the job.')];
  cuts.splice(6, 0, { name: 'Chamfer', picture: '', text: 'A bevel on the top edge, added to a cut-out, hole or pocket with a tick box. Needs a V-bit.' });
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), sample = esc(job.code.split('\n').slice(0, 18).join('\n'));
  const pages = text({ ...facts, vice, shots, version, cuts, files: job.files, sample });

  const contents = pages.map((q, i) => ({ title: q.title, page: i + 2 })).filter(q => q.title);
  const cover = `<section class="page cover"><div class="sky"><svg class="path" viewBox="0 0 172 150" fill="none"><path d="M146 -6V22A14 14 0 0 1 132 36H92A46 46 0 1 0 137 100" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".95"/><path d="M137 100A46 46 0 0 1 92 128H60" stroke="#8ba6ea" stroke-width="3" stroke-dasharray=".1 6.500" stroke-linecap="round"/><circle cx="137" cy="100" r="8" fill="#ffb020"/></svg>
    <div class="mark"><svg viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2457d6"/><path d="M44 21.500A15 15 0 1 0 44 42.500" fill="none" stroke="#fff" stroke-width="6.500" stroke-linecap="round"/><circle cx="44" cy="42.500" r="5" fill="#ffb020"/></svg>CoreCAM</div><h1>Guide</h1><p>From a DXF drawing to a finished part on the Genmitsu 4040-PRO MAX and the Warco DNC18. Version ${version}</p></div>
    <div class="rest"><ol class="contents">${contents.map(c => `<li><a href="#p${c.page}"><b>${c.title}</b><span>${c.page}</span></a></li>`).join('')}</ol></div></section>`;
  const fonts = [400, 500, 600, 700].map(w => `@font-face { font-family: Barlow; font-weight: ${w}; src: url(${uri('font/woff2', fs.readFileSync(at(`assets/fonts/barlow-${w}.woff2`)))}) }`).join('\n');
  const html = `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>CoreCAM Guide ${version}</title><style>${fonts}\n${fs.readFileSync(path.join(__dirname, 'guide.css'), 'utf8')}</style></head><body>${cover}${pages.map((q, i) => `<section class="page" id="p${i + 2}">${q.html}<footer><span>CoreCAM Guide, version ${version}</span><span>${i + 2}</span></footer></section>`).join('')}</body></html>`;

  const g = await browser.newPage(), tmp = path.join(os.tmpdir(), 'corecam-guide.html'); fs.writeFileSync(tmp, html); await g.goto('file://' + tmp); await g.evaluate(() => document.fonts.ready);
  const fill = await g.$$eval('.page:not(.cover)', list => list.map(q => { const r = q.getBoundingClientRect(), mm = r.width / 210, low = Math.max(...[...q.children].filter(c => c.tagName !== 'FOOTER').map(c => c.getBoundingClientRect().bottom)); return (low - r.top - 17 * mm) / (260 * mm); }));
  fs.mkdirSync(at('dist'), { recursive: true }); await g.pdf({ path: at('dist/CoreCAM Guide.pdf'), preferCSSPageSize: true, printBackground: true, outline: true, tagged: true }); await browser.close();
  console.log(`built dist/CoreCAM Guide.pdf, ${fill.length + 1} pages, filled ${fill.map(f => Math.round(f * 100) + '%').join(' ')}`);
  if (fill.some(f => f > 1)) { console.log('A page is too full: shorten its text.'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
