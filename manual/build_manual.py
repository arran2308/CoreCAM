# Builds manual.html (CoreCAM student manual: Genmitsu 4040-PRO MAX and Warco DNC18)
# from the Genmitsu chapters of the earlier manual plus the new shared and DNC18 chapters.
import json, re
P = json.load(open('parts-genmitsu.json'))
FEEDS = json.load(open('feeds-app.json'))
G_FEEDS = json.load(open('feeds2.json'))  # Genmitsu table: [mat, dia, flutes, rpm, feed, plunge, depth, ramp, dial]

def n(v): return f'{v:,}'
def fixnum(html, mapping):
    return re.sub(r'<span class="num">(\d+)</span>', lambda m: f'<span class="num">{mapping.get(int(m.group(1)), m.group(1))}</span>', html)
def rep(s, a, b, count=1):
    assert a in s, a[:70]
    return s.replace(a, b, count)

css = P['css']
css = rep(css, '<title>CoreCAM – CNC Job Guide for the Genmitsu 4040-PRO MAX</title>', '<title>CoreCAM student manual – Genmitsu 4040-PRO MAX and Warco DNC18</title>')
css = css.replace('</style>', '') + '''
h3, h4 { break-after: avoid-page; }
/* section dividers */
.divider { break-before: page; height: 263mm; background: var(--cob); color: #fff; border-radius: 4mm; padding: 18mm 16mm; position: relative; overflow: hidden; }
.divider.w { background: #0b2a8f; }
.divider .k { font-size: 12pt; letter-spacing: .08em; text-transform: uppercase; opacity: .8; }
.divider h1 { font-size: 38pt; margin: 6mm 0 4mm; color: #fff; }
.divider .lead { font-size: 13pt; opacity: .92; max-width: 150mm; }
.divider ol { margin: 10mm 0 0; padding: 0; list-style: none; font-size: 12pt; }
.divider li { display: flex; gap: 5mm; padding: 2.4mm 0; border-bottom: .3mm solid rgba(255,255,255,.25); max-width: 150mm; }
.divider li span { opacity: .7; min-width: 10mm; font-weight: 700; }
.divider .art { position: absolute; right: -10mm; bottom: -6mm; width: 120mm; opacity: .16; }
.toc .sec { columns: 1; font-weight: 700; color: var(--cob); border-bottom: 0; padding: 3mm 0 1mm; font-size: 10.5pt; }
.keys { display:inline-block; border:.3mm solid #8a93a6; border-radius:1.2mm; padding:0 1.6mm; font-size:8.8pt; font-weight:650; background:#f6f7fa; white-space:nowrap; }
.big3 { display:grid; grid-template-columns:1fr 1fr 1fr; gap:4mm; }
.big3 > div { border:.3mm solid var(--line); border-radius:2.5mm; padding:3mm 3.5mm; font-size:9.3pt; }
.big3 b { display:block; font-size:10.5pt; margin-bottom:1mm; }
</style>'''

cover = '''<section class="cover">
  <span class="tag">CoreCAM · student manual</span>
  <h1>Setting up and running a CNC job</h1>
  <div class="sub">A step-by-step guide to CoreCAM, the <b>Genmitsu 4040-PRO MAX</b> CNC router and the <b>Warco DNC18</b> CNC mill: from a DXF drawing to a finished part.</div>
  <div class="keep">Keep this manual next to the machines</div>
  <svg class="art" viewBox="0 0 210 145" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><pattern id="cg" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M8 0H0V8" fill="none" stroke="rgba(255,255,255,.12)" stroke-width=".3"/></pattern></defs>
    <rect width="210" height="145" fill="url(#cg)"/>
    <path d="M10 118 L120 92 L200 108 L90 140 Z" fill="#e9edf8"/>
    <path d="M10 118 L90 140 L90 145 L10 123 Z" fill="#b9c3dc"/>
    <path d="M90 140 L200 108 L200 113 L90 145 Z" fill="#a3aecb"/>
    <path d="M52 113 L112 100 L160 110 L100 124 Z" fill="none" stroke="#e4572e" stroke-width="2.2" stroke-linejoin="round"/>
    <ellipse cx="88" cy="111" rx="7" ry="3" fill="#7d8aa8"/>
    <ellipse cx="128" cy="109" rx="5" ry="2.2" fill="#7d8aa8"/>
    <rect x="132" y="22" width="20" height="40" rx="3" fill="#fff"/>
    <rect x="136" y="62" width="12" height="10" fill="#d8def0"/>
    <path d="M139 72 h6 v24 l-3 4 l-3 -4z" fill="#c6cde0"/>
    <path d="M139 76 l6 3 M139 82 l6 3 M139 88 l6 3" stroke="#8a97b8" stroke-width="1.2"/>
    <circle cx="160" cy="98" r="1.8" fill="#fff" opacity=".8"/><circle cx="166" cy="94" r="1.2" fill="#fff" opacity=".7"/><circle cx="133" cy="97" r="1.4" fill="#fff" opacity=".7"/>
  </svg>
  <div class="foot"><span>Software: CoreCAM</span><span>Machines: Genmitsu 4040-PRO MAX · Warco DNC18</span></div>
</section>'''

TOC = [  # (key, title, sub-line or None)
  ('sec0', 'Introduction', None),
  ('1', 'Before you start', None), ('2', 'Getting started with CoreCAM', None),
  ('sec1', 'Section 1 · Genmitsu 4040-PRO MAX (CNC router)', None),
  ('3', 'Safety on the router', None), ('4', 'Know the router', None), ('5', 'Quick-start checklist', None),
  ('6', 'Part A: Set up the job in CoreCAM', 'Drawing · Material · Tools · Cuts · Preview'),
  ('7', 'Part B: Run the job on the router', 'Connect, home, clamp, zero, start, finish'),
  ('8', 'Jobs with more than one tool', None), ('9', 'More machine tools', None), ('10', 'Using Candle, UGS or gSender instead', None),
  ('11', 'Troubleshooting', None), ('12', 'Reference: feeds, speeds and settings', None), ('13', 'Care of the router', None),
  ('sec2', 'Section 2 · Warco DNC18 (CNC milling machine)', None),
  ('14', 'Safety on the mill', None), ('15', 'Know the mill', None), ('16', 'Quick-start checklist', None),
  ('17', 'Part A: Set up the job in CoreCAM', 'Machine · Drawing · Material · Tools · Cuts · Save'),
  ('18', 'Part B: Run the job on the mill', 'Power, home, hold, zero, load, start, finish'),
  ('19', 'Jobs with more than one tool', None), ('20', 'Troubleshooting', None),
  ('21', 'Reference: feeds, speeds and settings', None), ('22', 'Care of the mill', None),
  ('23', 'Glossary', None),
]
def toc_html():
    h = []
    for k, t, sub in TOC:
        if k.startswith('sec'): h.append(f'<div class="sec">{t}</div>'); continue
        h.append(f'<div data-toc="{k}"><b>{k}{"&nbsp;" if len(k) == 1 else ""}&nbsp;{t}</b><span>?</span></div>')
        if sub: h.append(f'<div>&nbsp;&nbsp;&nbsp;&nbsp;{sub}</div>')
    return '\n    '.join(h)

intro = f'''<section class="chapter">
  <h2>Contents</h2>
  <div class="toc">
    {toc_html()}
  </div>
</section>

<!-- ============ 1 BEFORE YOU START ============ -->
<section class="chapter">
  <div class="band"><span class="num">1</span><div><h2>Before you start</h2><p>How this manual is organised, and the rules for every machine in the workshop.</p></div></div>
  <h3 style="margin-top:0">Which section do I need?</h3>
  <p>CoreCAM turns a 2D drawing (a <b>DXF</b> file) into the instructions a CNC machine follows (<b>G-code</b>). It works with two machines in the workshop. Each has its own section in this manual, and each section stands on its own, so you only need to read the one for your machine.</p>
  <div class="two">
    <div class="note"><b>Section 1 · Genmitsu 4040-PRO MAX</b>A CNC <b>router</b> for wood, plastics and light aluminium work. CoreCAM controls it directly over a USB cable: you set up the job and run the machine from the same app. Chapters 3 to 13.</div>
    <div class="note" style="border-left-color:#0b2a8f"><b>Section 2 · Warco DNC18</b>A CNC <b>milling machine</b> for aluminium, brass, mild steel and plastics. CoreCAM sets up the job and saves the files; you run them from the mill's own controller using a USB stick. Chapters 14 to 22.</div>
  </div>
  <p>Each section follows the same order: <b>safety</b>, <b>know the machine</b>, a one-page <b>quick-start checklist</b>, <b>Part A</b> (set up the job in CoreCAM), <b>Part B</b> (set up and run the machine), then tool changes, troubleshooting and reference tables.</p>
  <p><b>New to the machine?</b> Read its safety and "know the machine" chapters, then follow Part A and Part B with the app open. <b>Done it before?</b> Use the quick-start checklist. <b>Something went wrong?</b> See the troubleshooting chapter for your machine.</p>
  <h3>Workshop rules for every CNC machine</h3>
  <div class="danger"><b>Only use a machine you have been trained on.</b>Your first job on each machine must be supervised by a technician, and your set-up must be checked before you press Start. If you are unsure about anything, stop and ask.</div>
  <ul>
    <li><b>Never leave a machine running unattended.</b> Stay with it from start to finish.</li>
    <li><b>Wear eye protection.</b> Tie back long hair. No loose sleeves, lanyards, jewellery or gloves near moving parts.</li>
    <li><b>Find the emergency stop</b> before you press Start, and keep within reach of it.</li>
    <li><b>Hands out</b> of the working area while anything is moving or spinning.</li>
    <li><b>Hold the material firmly.</b> A loose part can be thrown out or break the cutter.</li>
    <li><b>Leave the machine clean</b> and ready for the next person.</li>
  </ul>
  <p class="small"><b>About the numbers in this manual:</b> speeds, feeds and depths are CoreCAM's cautious starting values. If your technician has changed them in <b>Machine settings</b>, the app shows the values that apply to you.</p>
  <h3>Symbols</h3>
  <div class="sym"><div class="danger"><b>Danger</b>Risk of injury. Follow exactly.</div><div class="warn"><b>Caution</b>Risk of damage to the machine, cutter or part.</div><div class="tip"><b>Tip</b>A better or quicker way.</div></div>
</section>
'''

# ---------- chapter 2: getting started (from the old chapter 4, extended)
start = P['start']
start = fixnum(start, {4: 2})
start = rep(start, '<p>Opening the app, the two modes, and on-screen guidance.</p>', '<p>Opening the app, choosing the machine, on-screen guidance and preparing your drawing.</p>')
start = rep(start, '<li><b>Any computer:</b> double-click <span class="mono">corecam.html</span> to open it in Chrome or Edge. To control the machine from a browser, you must use Chrome or Edge.</li>\n  </ul>',
'''<li><b>Any computer:</b> double-click <span class="mono">corecam.html</span> to open it in Chrome or Edge. To control the Genmitsu from a browser, you must use Chrome or Edge.</li>
  </ul>
  <h3>Choose the machine first</h3>
  <figure><img src="img/d00-picker.png" alt="The Machine menu in CoreCAM's top bar, set to Warco DNC18"><figcaption>The <b>Machine</b> menu in the top bar.</figcaption></figure>
  <p>Before you open a drawing, pick your machine from the <b>Machine</b> menu at the top of the window: <b>Genmitsu 4040-PRO MAX</b> or <b>Warco DNC18</b>. This matters: each machine has its own size, speeds, materials and type of G-code. A file made for one machine must <b>never</b> be run on the other.</p>
  <p>CoreCAM remembers the machine you used last, and each machine keeps its own settings. If you change machine part-way through, the job is recalculated for the new machine.</p>''')
start = rep(start, '<h3>The two modes</h3>', '<h3>The two modes (Genmitsu only)</h3>')
start = rep(start, '<td>Connect to the router, move it, set zero, run the job and change tools. Use this at the machine.</td></tr>\n  </table>',
 '<td>Connect to the router, move it, set zero, run the job and change tools. Use this at the machine.</td></tr>\n  </table>\n  <p>The Warco DNC18 is run from its own controller, so when it is chosen there is only the <b>Set up job</b> mode.</p>')
start = rep(start, '<p>On the Machine screen, the guide walks you through the real machine. It moves on by itself when you connect, home, zero, probe and start.</p>',
 '<p>For the Genmitsu, the guide also walks you through the real machine on the Run machine screen. It moves on by itself when you connect, home, zero, probe and start.</p>')
start = start.rstrip()
assert start.endswith('</section>')
start = start[:-len('</section>')] + '''  <h3>Preparing your drawing</h3>
  <ul>
    <li>Draw the part <b>flat, in 2D, full size</b>, and export it as a <b>DXF</b> file (from Fusion, Onshape, 2D Design, Inkscape and so on).</li>
    <li>Outlines must <b>join up</b> (closed shapes) to be cut out, cut as holes or pocketed. Open lines can only be engraved.</li>
    <li><b>Convert text to outlines</b> before exporting: text in a DXF is ignored.</li>
    <li>Holes and inside corners can be no smaller than the cutter. An inside corner always has a radius of at least half the cutter's diameter.</li>
  </ul>
</section>'''

def divider(cls, k, title, lead, items):
    lis = ''.join(f'<li><span>{a}</span>{b}</li>' for a, b in items)
    return f'''<section class="divider {cls}">
  <div class="k">{k}</div>
  <h1>{title}</h1>
  <div class="lead">{lead}</div>
  <ol>{lis}</ol>
  <svg class="art" viewBox="0 0 100 100" aria-hidden="true"><rect x="38" y="4" width="24" height="34" rx="3" fill="#fff"/><rect x="43" y="38" width="14" height="10" fill="#fff"/><path d="M46 48 h8 v30 l-4 6 l-4 -6z" fill="#fff"/><path d="M4 92 L96 92" stroke="#fff" stroke-width="4"/></svg>
</section>'''

div1 = divider('', 'Section 1', 'Genmitsu 4040-PRO MAX', 'The CNC router. CoreCAM sets up the job and runs the machine directly over a USB cable.',
  [('3', 'Safety on the router'), ('4', 'Know the router'), ('5', 'Quick-start checklist'), ('6', 'Part A: Set up the job in CoreCAM'), ('7', 'Part B: Run the job on the router'),
   ('8', 'Jobs with more than one tool'), ('9', 'More machine tools'), ('10', 'Using Candle, UGS or gSender'), ('11', 'Troubleshooting'), ('12', 'Reference tables'), ('13', 'Care of the router')])
div2 = divider('w', 'Section 2', 'Warco DNC18', 'The CNC milling machine. CoreCAM sets up the job and saves the files; you run them from the mill\'s DDCS Expert controller using a USB stick.',
  [('14', 'Safety on the mill'), ('15', 'Know the mill'), ('16', 'Quick-start checklist'), ('17', 'Part A: Set up the job in CoreCAM'), ('18', 'Part B: Run the job on the mill'),
   ('19', 'Jobs with more than one tool'), ('20', 'Troubleshooting'), ('21', 'Reference tables'), ('22', 'Care of the mill')])

# ---------- Section 1: Genmitsu chapters from the earlier manual
M = {1: 3, 2: 4, 3: 5, 5: 6, 6: 7, 7: 8, 8: 9, 9: 10, 10: 11, 11: 12, 12: 13}
g = {k: fixnum(P[k], M) for k in ['safety', 'machine', 'quick', 'partA', 'partB', 'multi', 'more', 'senders', 'trouble', 'ref', 'care']}
g['safety'] = rep(g['safety'], '<h2>Safety first</h2><p>Read this before you use the machine for the first time.</p>', '<h2>Safety on the router</h2><p>Read this before you use the Genmitsu for the first time, together with the workshop rules in chapter 1.</p>')
g['machine'] = rep(g['machine'], '<h2>Know the machine</h2>', '<h2>Know the router</h2>')
g['quick'] = rep(g['quick'], '<li>Open CoreCAM. Turn on <b>Guide</b> if you want on-screen help.</li>', '<li>Open CoreCAM. Choose <b>Genmitsu 4040-PRO MAX</b> in the Machine menu. Turn on <b>Guide</b> if you want on-screen help.</li>')
g['partA'] = rep(g['partA'], '<h2>Part A: Set up the job</h2>', '<h2>Part A: Set up the job in CoreCAM</h2>')
g['partA'] = rep(g['partA'], '<h3 style="margin-top:0">Step 1 · Drawing</h3>', '<div class="note" style="margin-bottom:3mm"><b>First, choose the machine</b>In the <b>Machine</b> menu at the top of the window, choose <b>Genmitsu 4040-PRO MAX</b> (chapter 2).</div>\n  <h3 style="margin-top:0">Step 1 · Drawing</h3>')
g['partA'] = rep(g['partA'], 'Continue with Part B.', 'Continue with Part B, chapter 7.')
g['partA'] = rep(g['partA'], 'See chapter 9.', 'See chapter 10.')
g['partB'] = rep(g['partB'], '<h2>Part B: Run the job on the machine</h2>', '<h2>Part B: Run the job on the router</h2>')
g['care'] = rep(g['care'], '<h2>Care of the machine</h2>', '<h2>Care of the router</h2>')
# the feeds table: filled in directly rather than by a script
g_rows = ''.join(f'<tr><td>{r[0]}</td><td class="n">{r[1]} mm</td><td class="n">{r[2]}</td><td class="n">{r[8]} <span class="small">({n(r[3])})</span></td><td class="n">{n(r[4])}</td><td class="n">{r[5]}</td><td class="n">{r[6]}</td><td class="n">{r[7]}°</td></tr>' for r in G_FEEDS)
g['ref'] = rep(g['ref'], '<tbody id="feeds"></tbody>', f'<tbody>{g_rows}</tbody>')
gloss = fixnum(P['gloss'], {13: 23})

# ---------- Section 2: Warco DNC18
d_rows = []
by = {}
for r in FEEDS['d']:
    by.setdefault((r[0], r[1]), {})[r[3]] = r
for (mat, dia), v in by.items():
    h, c = v['hss'], v['carbide']
    d_rows.append(f'<tr><td>{mat}</td><td class="n">{dia} mm</td><td class="n">{n(h[4])}</td><td class="n">{n(h[5])}</td><td class="n">{n(c[4])}</td><td class="n">{n(c[5])}</td><td class="n">{h[6]} / {c[6]}</td><td class="n">{h[7]}</td><td class="n">{h[9]}</td></tr>')
d_rows = ''.join(d_rows)

mill_svg = '''<svg class="dia" style="max-height:100mm" viewBox="0 0 178 118" role="img" aria-label="Simplified front view of the Warco DNC18 CNC mill with its main parts labelled">
    <defs><marker id="ar2" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6z" fill="#10131a"/></marker></defs>
    <!-- guard -->
    <rect x="22" y="14" width="112" height="78" rx="2" fill="#eef2ff" stroke="#9aa6c4" stroke-width=".6" stroke-dasharray="2 1.2"/>
    <!-- column -->
    <rect x="66" y="10" width="26" height="72" fill="#c9ced8" stroke="#5b6374" stroke-width=".4"/>
    <!-- head and motor -->
    <rect x="58" y="18" width="42" height="22" rx="2" fill="#8d95a5" stroke="#5b6374" stroke-width=".4"/>
    <rect x="68" y="6" width="22" height="14" rx="2" fill="#2b3240"/>
    <rect x="77" y="2.5" width="4" height="4" fill="#5b6374"/>
    <!-- spindle and cutter -->
    <rect x="75" y="40" width="8" height="8" fill="#c9ced8" stroke="#5b6374" stroke-width=".4"/>
    <rect x="77.5" y="48" width="3" height="9" fill="#dde1e9" stroke="#5b6374" stroke-width=".3"/><path d="M77.5 53 l3 1.5 M77.5 55.5 l3 1.5" stroke="#5b6374" stroke-width=".4"/>
    <!-- work on parallels -->
    <rect x="64" y="62" width="30" height="5" fill="#d9dce0" stroke="#5b6374" stroke-width=".4"/>
    <rect x="66" y="67" width="4" height="3" fill="#5b6374"/><rect x="88" y="67" width="4" height="3" fill="#5b6374"/>
    <!-- table and saddle -->
    <rect x="30" y="70" width="98" height="6" fill="#a9b1bd" stroke="#5b6374" stroke-width=".4"/>
    <path d="M44 70 v6 M64 70 v6 M94 70 v6 M114 70 v6" stroke="#5b6374" stroke-width=".5"/>
    <rect x="56" y="76" width="46" height="6" fill="#8d95a5" stroke="#5b6374" stroke-width=".4"/>
    <rect x="40" y="82" width="78" height="10" fill="#5b6374"/>
    <!-- controller and e-stop -->
    <rect x="142" y="30" width="30" height="40" rx="2" fill="#2b3240"/>
    <rect x="145" y="33" width="24" height="16" rx="1" fill="#5d84ff"/>
    <g fill="#8d95a5"><rect x="145" y="52" width="5" height="3"/><rect x="152" y="52" width="5" height="3"/><rect x="159" y="52" width="5" height="3"/><rect x="145" y="57" width="5" height="3"/><rect x="152" y="57" width="5" height="3"/><rect x="159" y="57" width="5" height="3"/></g>
    <circle cx="166" cy="64" r="3.4" fill="#d42020" stroke="#7a1010" stroke-width=".4"/>
    <!-- axes (cutter relative to the work) -->
    <g stroke-width=".9" fill="none"><path d="M8 108 L30 108" stroke="#e4572e" marker-end="url(#ar2)"/><path d="M8 108 L18 101" stroke="#17914a" marker-end="url(#ar2)"/><path d="M8 108 L8 92" stroke="#1240e0" marker-end="url(#ar2)"/></g>
    <text x="32" y="109.5" font-size="3.6" fill="#e4572e" font-weight="700">X+</text>
    <text x="19" y="100" font-size="3.6" fill="#17914a" font-weight="700">Y+</text>
    <text x="10" y="92" font-size="3.6" fill="#1240e0" font-weight="700">Z+ up</text>
    <text x="38" y="114" font-size="3.2" fill="#596173">directions are for the cutter moving over the work</text>
    <g font-size="3.5" fill="#10131a">
      <path d="M79 3 L104 3" stroke="#10131a" stroke-width=".3"/><text x="105" y="4.2">Drawbar (top of the spindle)</text>
      <path d="M90 11 L104 8.5" stroke="#10131a" stroke-width=".3"/><text x="105" y="9.5">Spindle motor, 1.9 kW</text>
      <path d="M99 24 L104 14" stroke="#10131a" stroke-width=".3"/><text x="105" y="14.8">Head (moves up and down: Z)</text>
      <path d="M81 44 L104 19.5" stroke="#10131a" stroke-width=".3"/><text x="105" y="20.1">Spindle nose, R8 collet</text>
      <path d="M80 55 L50 52" stroke="#10131a" stroke-width=".3"/><text x="24" y="51.5">Cutter</text>
      <path d="M66 64 L44 60" stroke="#10131a" stroke-width=".3"/><text x="24" y="59.5">Work on parallels</text>
      <path d="M32 73 L18 67" stroke="#10131a" stroke-width=".3"/><text x="2" y="66">T-slot table (X)</text>
      <path d="M58 80 L18 80" stroke="#10131a" stroke-width=".3"/><text x="2" y="79">Saddle (Y)</text>
      <path d="M24 20 L14 24" stroke="#10131a" stroke-width=".3"/><text x="2" y="28">Guard and</text><text x="2" y="32">interlocked doors</text>
      <text x="141" y="27">DDCS Expert controller</text>
      <path d="M166 67 L160 78" stroke="#10131a" stroke-width=".3"/><text x="146" y="82">Emergency stop</text>
    </g>
  </svg>'''

s14 = '''<!-- ============ 14 SAFETY (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">14</span><div><h2>Safety on the mill</h2><p>Read this before you use the Warco DNC18 for the first time, together with the workshop rules in chapter 1.</p></div></div>
  <div class="danger"><b>A CNC mill is a powerful machine tool.</b>The 1.9 kW spindle turns at up to 4,500 rpm with a lot of force, and the table moves on its own. It will not stop if your hand, hair or clothing is caught. A cutter that catches can drag in a sleeve or throw a loose part.</div>
  <h3>Every time you use the mill</h3>
  <ul>
    <li><b>Stay with the machine</b> from start to finish, standing at the controller with the emergency stop in reach.</li>
    <li><b>Eye protection</b> at all times. <b>Tie back long hair.</b> No gloves, loose sleeves, lanyards, rings or watches near the spindle.</li>
    <li><b>Close the guard doors</b> before starting. They are interlocked: never try to defeat the interlock or reach in while anything is moving.</li>
    <li><b>Wait for the spindle to stop</b> before opening the doors, changing the cutter, measuring, or clearing swarf.</li>
    <li><b>Never remove swarf by hand.</b> Metal chips are razor sharp and can be very hot. Use a brush, with the spindle stopped.</li>
    <li><b>Hold the work firmly</b> in the vice or with clamps, on parallels, so the cutter cannot reach the vice jaws, clamps or table.</li>
    <li><b>Take the drawbar spanner out</b> of the spindle as soon as you have used it.</li>
  </ul>
  <h3>Emergency stop and stopping the job</h3>
  <p>The red <b>emergency stop</b> button stops the machine at once. Twist it to release it. The controller's <span class="keys">Reset and E-STOP</span> key also stops a running program immediately. After either one, the controller may show <b>Reset</b> flashing: press <span class="keys">Reset and E-STOP</span> once more to make it ready again, then <b>home</b> the machine and check your zero before carrying on.</p>
  <h3>Material-specific hazards</h3>
  <table class="tight">
    <tr><th style="width:22%">Material</th><th>Take care</th></tr>
    <tr><td><b>Aluminium</b></td><td>Chips can weld onto the cutter. Use coolant, cutting fluid or an air blast as your technician shows you; keep chips clear of the cut.</td></tr>
    <tr><td><b>Brass</b></td><td>Can grab a sharp cutter and pull it down. Hold the work very firmly and take light passes. Fine, hot, sharp chips.</td></tr>
    <tr><td><b>Mild steel</b></td><td>Slow speeds and feeds are normal. Use cutting fluid. Chips are hot and sharp, and edges are left with sharp burrs: deburr with a file before handling.</td></tr>
    <tr><td><b>Plastics, wood</b></td><td>Long, stringy chips can wrap around the cutter: stop and clear them with the spindle stopped. Wood dust needs extraction or a vacuum afterwards.</td></tr>
    <tr><td><b>Never cut</b></td><td style="color:#b31616"><b>PVC, magnesium, hardened or tool steel, glass, stone, or any unknown material.</b> Ask a technician before cutting stainless steel, cast iron or anything not listed in CoreCAM.</td></tr>
  </table>
  <p class="small"><b>Coolant and cutting fluid:</b> use only what your technician provides, as they show you. Wash your hands after use and report any skin irritation.</p>
</section>'''

s15 = f'''<!-- ============ 15 KNOW THE MILL ============ -->
<section class="chapter">
  <div class="band"><span class="num">15</span><div><h2>Know the mill</h2><p>The Warco DNC18 and its parts.</p></div></div>
  {mill_svg}
  <p class="small">Simplified diagram. The positions of the controller, emergency stop and switches on your machine may differ: find them before your first job.</p>
  <h3>Main parts</h3>
  <table>
    <tr><th style="width:30%">Part</th><th>What it does</th></tr>
    <tr><td><b>DDCS Expert controller</b></td><td>The screen and keys on the machine. It stores and runs G-code files, moves the axes, and starts and stops the spindle. Files are loaded from a <b>USB stick</b>.</td></tr>
    <tr><td><b>Emergency stop</b></td><td>Red mushroom button. Press to stop at once. Twist to release.</td></tr>
    <tr><td><b>Spindle and head</b></td><td>The 1.9 kW spindle turns the cutter at 0 to 4,500 rpm. CoreCAM's files start it at the right speed and stop it at the end. The head moves up and down (<b>Z</b>).</td></tr>
    <tr><td><b>R8 collet and drawbar</b></td><td>The collet grips the cutter's shank; the drawbar, at the top of the spindle, pulls the collet tight. Each collet suits one shank size.</td></tr>
    <tr><td><b>T-slot table and saddle</b></td><td>The table carries the work left and right (<b>X</b>); the saddle moves it front to back (<b>Y</b>). Clamps and the vice bolt into the T-slots.</td></tr>
    <tr><td><b>Guard with interlocked doors</b></td><td>Keeps chips and coolant in and hands out. The machine is interlocked so it does not run with the doors open.</td></tr>
    <tr><td><b>Tool height probe</b> (if fitted)</td><td>An optional sensor for setting the height of the cutter quickly. Your technician will show you if your mill has one.</td></tr>
    <tr><td><b>Central lubrication and work lamp</b></td><td>Oil the slideways and ball screws; light the work area.</td></tr>
  </table>
</section>

<section class="cont">
  <h3 style="margin-top:0">Axes and directions</h3>
  <p>On this mill the <b>table moves</b> under a fixed spindle for X and Y, and the <b>head moves</b> for Z. Axis directions always describe the <b>cutter moving over the work</b>, standing at the front:</p>
  <ul>
    <li><b>X+</b>: the cutter moves to the right across the work (so the table itself moves to the <b>left</b>).</li>
    <li><b>Y+</b>: the cutter moves away from you across the work (so the table moves <b>towards</b> you).</li>
    <li><b>Z+</b>: the cutter moves up. <b>Negative Z</b> is into the material.</li>
  </ul>
  <div class="tip"><b>Check the directions once</b>With a technician, jog 10 mm in X+ and Y+ and watch which way the table moves. It should match the list above.</div>
  <h3>Key specifications</h3>
  <table>
    <tr><th style="width:40%">Item</th><th>Value</th></tr>
    <tr><td>Travel X × Y × Z</td><td>520 × 200 × 260 mm</td></tr>
    <tr><td>Table</td><td>700 × 180 mm, T-slots</td></tr>
    <tr><td>Spindle</td><td>1.9 kW, 0 to 4,500 rpm, R8 taper</td></tr>
    <tr><td>Spindle nose to table</td><td>90 to 350 mm</td></tr>
    <tr><td>Feed rates</td><td>Cutting up to 2,000 mm/min; rapid moves 3,000 mm/min</td></tr>
    <tr><td>Controller</td><td>DDCS Expert, ISO G-code, files from a USB stick</td></tr>
  </table>
  <p class="small">Figures from Warco's specification for the DNC18.</p>
  <h3>Holding the work</h3>
  <div class="big3">
    <div><b>Clamps on the table</b>CoreCAM's orange blocks show where to put strap clamps in the T-slots, at least 15 mm from any cut. Best for plates and larger parts.</div>
    <div><b>Machine vice</b>Choose <b>Vice or fixture</b> in CoreCAM. Grip the work on <b>parallels</b> with the part above the jaws, and check the cutter's path never reaches the jaws.</div>
    <div><b>Parallels or a sacrificial plate</b>Cuts that go <b>through</b> the material go 0.5 mm below it. Raise the work so the cutter cuts into air or a scrap plate, never the table or vice.</div>
  </div>
</section>

<section class="cont">
  <h3 style="margin-top:0">Where the job sits on the machine: zero</h3>
  <p>Before cutting you tell the controller where the part is. This is called setting <b>zero</b>, or the <b>work origin</b>. CoreCAM's files use the work offset <b>G54</b>, so zero is always set in <b>G54</b> on the controller.</p>
  <div class="two-lr">
    <svg class="dia" viewBox="0 0 100 70" role="img" aria-label="Top view of the stock showing X0 Y0 at the bottom-left corner of the part, 10 mm in from each edge, or at its centre">
      <rect x="10" y="8" width="82" height="52" fill="#d9dce0" stroke="#5b6374" stroke-width=".5"/>
      <rect x="18" y="16" width="62" height="36" rx="4" fill="none" stroke="#e4572e" stroke-width="1.2"/>
      <path d="M18 52 L34 52" stroke="#e4572e" stroke-width="1.2"/><path d="M18 52 L18 38" stroke="#17914a" stroke-width="1.2"/>
      <circle cx="18" cy="52" r="2.2" fill="#1240e0"/><circle cx="49" cy="34" r="2.2" fill="none" stroke="#1240e0" stroke-width=".8"/>
      <text x="20" y="49" font-size="3.4" font-weight="700" fill="#1240e0">X0 Y0</text><text x="52" y="33" font-size="3.2" fill="#1240e0">or centre</text>
      <path d="M10 56 L18 56" stroke="#596173" stroke-width=".3"/><text x="10.5" y="55" font-size="2.8" fill="#596173">10 mm</text>
      <path d="M21 60 L21 52" stroke="#596173" stroke-width=".3"/><text x="22" y="58.5" font-size="2.8" fill="#596173">10 mm</text>
      <text x="52" y="5" font-size="3.4" fill="#596173" text-anchor="middle">BACK</text><text x="52" y="66.5" font-size="3.4" fill="#596173" text-anchor="middle">FRONT</text>
    </svg>
    <div>
      <p><b>X0 Y0, bottom-left:</b> the front-left corner of the <b>part</b>. On the DNC18, CoreCAM leaves a <b>10 mm</b> border of material around the part, so X0 Y0 is 10 mm in from the left edge and 10 mm in from the front edge of the stock (more on sides where clamps go: the app shows the exact <b>Material needed</b>).</p>
      <p><b>X0 Y0, centre:</b> the middle of the part.</p>
      <p><b>Z0</b> is the <b>top surface</b> of the material.</p>
      <p>All the files in a job share the same X and Y zero. Z is set again for each new cutter.</p>
    </div>
  </div>
  <div class="note"><b>About the controller's key names</b>The key and screen names in this section (for example <span class="keys">Start operation</span>, <span class="keys">F4</span> <b>Go Home</b>) come from the DDCS Expert manual. Your controller's software may label them slightly differently. Your technician will show you the first time.</div>
</section>'''

s16 = '''<!-- ============ 16 QUICK START (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">16</span><div><h2>Quick-start checklist</h2><p>Warco DNC18. Print this page and keep it by the machine. Tick each step.</p></div></div>
  <div class="qs">
    <section><h3>On the computer: set up the job</h3><ul class="check">
      <li>Open CoreCAM. Choose <b>Warco DNC18</b> in the Machine menu.</li>
      <li><b>Drawing</b>: open your DXF. Check the size. Choose the origin (bottom-left or centre).</li>
      <li><b>Material</b>: choose it, type the measured thickness, choose clamps or vice.</li>
      <li><b>Tools</b>: enter the cutter (diameter, flutes, length) and <b>HSS or Carbide</b>.</li>
      <li><b>Cuts</b>: check each row's cut and tool. Keep tabs on for cut-outs.</li>
      <li><b>Preview</b>: press Play and check every cut.</li>
      <li>Press <b>Save for USB stick</b>, tick the checklist, save. Copy the <b>.nc</b> files to a USB stick.</li>
    </ul></section>
    <section><h3>At the machine: get ready</h3><ul class="check">
      <li>Eye protection on, hair tied back, no gloves. Emergency stop located.</li>
      <li>Machine on, emergency stop released. Press <span class="keys">Reset and E-STOP</span> if Reset is flashing.</li>
      <li><b>Home</b>: <span class="keys">F4</span> Go Home, then <span class="keys">F6</span> All Go Home.</li>
      <li>Hold the work (clamps or vice) on <b>parallels</b> where the app shows.</li>
    </ul></section>
    <section><h3>Set zero (in G54)</h3><ul class="check">
      <li>Edge finder in the collet: find the left and front edges.</li>
      <li>Move to the origin. <span class="keys">Clear X</span>, <span class="keys">Clear Y</span>.</li>
      <li>Spindle stopped. Fit the cutter for file 1; tighten the drawbar; remove the spanner.</li>
      <li>Touch off the top with paper (or the probe). <span class="keys">Clear Z</span>.</li>
    </ul></section>
    <section><h3>Run</h3><ul class="check">
      <li>USB stick in. Load file 1 (<b>Load NC</b>). Check its preview.</li>
      <li>Doors closed. Feed and spindle overrides at 100 %.</li>
      <li>Press <span class="keys">Start operation</span>. Stay at the controller.</li>
      <li><span class="keys">Pause operation</span> if anything seems wrong.</li>
      <li><b>More files?</b> Change the cutter, <b>re-zero Z only</b>, load the next file.</li>
    </ul></section>
    <section><h3>Finish</h3><ul class="check">
      <li>Wait for the spindle to stop. Open the doors.</li>
      <li>Brush away swarf. Unclamp. Deburr sharp edges.</li>
      <li>Remove the cutter. Clean and lightly oil the table.</li>
    </ul></section>
  </div>
  <div class="danger" style="margin-top:4mm"><b>If anything goes wrong: press the red emergency stop.</b>Wait for the spindle to stop, and fetch a technician.</div>
</section>'''

s17 = '''<!-- ============ 17 PART A (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">17</span><div><h2>Part A: Set up the job in CoreCAM</h2><p>Five steps, shown across the top of the screen. Press the blue <b>Next</b> button at the bottom right to move on. You can do this on any computer, away from the mill.</p></div></div>
  <h3 style="margin-top:0">First: choose the machine</h3>
  <p>In the <b>Machine</b> menu at the top of the window, choose <b>Warco DNC18</b>. The top bar then shows <b>DNC18</b>, and the speeds, feeds, materials and G-code all change to suit the mill.</p>
  <h3>Step 1 · Drawing</h3>
  <div class="two-lr">
    <figure><img src="img/d01-import.png" alt="Drawing step with the Warco DNC18 chosen and the sample bracket loaded"><figcaption>The sample bracket, with <b>Warco DNC18</b> chosen at the top.</figcaption></figure>
    <div>
      <ol class="steps">
        <li><b>Load the DXF</b>Drag the file onto the box, or press <span class="btn">Choose file</span>.</li>
        <li><b>Check the size</b>It should match your drawing. If it is 25.4 times wrong, pick the units it was drawn in.</li>
        <li><b>Choose the origin</b><b>Bottom-left corner</b> (easiest to find with an edge finder) or <b>Centre</b>. You will set zero on the mill at this point.</li>
      </ol>
    </div>
  </div>
  <h3>Step 2 · Material</h3>
  <div class="two-lr">
    <figure><img src="img/d02-material.png" alt="Material step for the DNC18 with aluminium selected; brass and mild steel are also offered"><figcaption>On the mill, <b>Brass</b> and <b>Mild steel</b> are also offered.</figcaption></figure>
    <div>
      <ol class="steps">
        <li><b>Choose the material</b>Wood, aluminium, HDPE, acrylic, brass or mild steel. Read the yellow note for that material.</li>
        <li><b>Measure the thickness</b>Use callipers on your actual stock.</li>
        <li><b>Choose how it is held</b>Clamps (orange blocks show where, 15 mm clear of any cut) or <b>Vice or fixture</b>.</li>
        <li><b>Note the material needed</b>The part plus a 10 mm border, and room for clamps.</li>
      </ol>
    </div>
  </div>
  <div class="warn"><b>Through-cuts go below the stock</b>Cut-outs and holes go 0.5 mm deeper than the thickness so parts come free. The work must sit on parallels or a sacrificial plate. CoreCAM reminds you on the Preview step and in the checklist.</div>
</section>

<section class="cont">
  <h3 style="margin-top:0">Step 3 · Tools</h3>
  <div class="two-lr">
    <figure><img src="img/d03-tools.png" alt="Tools step for the DNC18 showing a 6 mm flat end mill with the HSS or Carbide choice"><figcaption>On the mill, each cutter has an <b>HSS / Carbide</b> choice.</figcaption></figure>
    <div>
      <ol class="steps">
        <li><b>Choose the type</b>Flat end mill for most work; V-bit or chamfer cutter for engraving and bevels.</li>
        <li><b>Enter its size</b>Diameter, number of flutes, and cutting (flute) length, from the cutter or its packet.</li>
        <li><b>Choose HSS or Carbide</b>High-speed steel cutters must turn slower than carbide ones, especially in steel and brass. If you are not sure, choose <b>HSS</b>: it is the safe choice.</li>
        <li><b>Check the depth per pass</b>The recommended value is cautious.</li>
      </ol>
    </div>
  </div>
  <p>CoreCAM works out the <b>spindle speed</b> from the cutter's size and material, up to the mill's 4,500 rpm. The speed is written into the file, and the controller starts the spindle by itself. Feed rate, plunge rate and stepover are under <b>Feeds and speeds</b>; only change them if a technician gives you new values.</p>
  <div class="warn"><b>Cutting length matters</b>If the cutter's flutes are shorter than the material is thick, it cannot cut right through. The app warns you. Use a longer cutter, or give that cutter only pockets and engraving.</div>
  <h3>Step 4 · Cuts</h3>
  <div class="two-lr">
    <figure><img src="img/d04-cuts.png" alt="Cuts step listing each shape with its cut"><figcaption>Each row is a shape, or a group of matching shapes.</figcaption></figure>
    <div>
      <p>Outer outlines are cut out, shapes inside them become holes, and open lines are engraved. Check each row, and change the cut if needed: <b>Cut out</b>, <b>Cut hole</b>, <b>Pocket</b>, <b>Chamfer edge</b>, <b>Engrave</b> or <b>Ignore</b>.</p>
      <ul>
        <li><b>Finishing pass</b>: a last light pass along the wall for a cleaner, more accurate edge. Recommended for metals and acrylic.</li>
        <li><b>Holding tabs</b>: small bridges keep cut-out parts attached so they cannot be thrown or hit by the cutter. Cut them afterwards with a hacksaw and file them flush. Leave tabs on.</li>
      </ul>
    </div>
  </div>
</section>

<section>
  <h3 style="margin-top:0;break-before:page">Step 5 · Preview and save</h3>
  <figure><img src="img/d05-preview.png" alt="Preview step for the DNC18 with the estimated time, the parallels warning, and the Save for USB stick button"><figcaption>The Preview step. The main button is <b>Save for USB stick</b>.</figcaption></figure>
  <ol class="steps">
    <li><b>Play the preview</b>Press <span class="btn">Play</span> or drag the slider. Check every hole, pocket and cut-out, in the right place and at the right depth. Press <b>Material</b> to watch the stock being cut away.</li>
    <li><b>Note the time and spindle speed</b>The time is an estimate; allow extra time for setting up.</li>
    <li><b>Save</b>Press <span class="btn">Save for USB stick</span>. Tick each item of the checklist (you will do these at the machine), then press <b>Save</b>. Each cutter has its own file, numbered in the order to run them.</li>
    <li><b>Read the instructions</b>After saving, CoreCAM shows how to run the files on the DNC18. <b>How to run this on the Warco DNC18</b> shows them again at any time.</li>
    <li><b>Copy the files to a USB stick</b>The files end <span class="mono">.nc</span>. If you saved from the browser version and they end <span class="mono">.txt</span>, rename them to <span class="mono">.nc</span>.</li>
  </ol>
  <div class="two">
    <figure><img src="img/d06-checklist.png" alt="Checklist shown before saving"><figcaption>The checklist shown before saving.</figcaption></figure>
    <figure><img src="img/d07-howto.png" alt="Instructions for running the files on the Warco DNC18"><figcaption>The instructions shown after saving.</figcaption></figure>
  </div>
</section>'''

s18 = '''<!-- ============ 18 PART B (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">18</span><div><h2>Part B: Run the job on the mill</h2><p>Follow these steps in order, every time. Have your USB stick and the cutters for the job ready.</p></div></div>
  <ol class="steps">
    <li><b>Before you start</b>Eye protection on. Hair tied back; no gloves, loose sleeves or jewellery. Find the emergency stop. Clear the table of tools and offcuts.</li>
    <li><b>Power on</b>Switch the machine on. If the emergency stop is pressed in, twist it to release it. Wait for the controller to start. If the screen shows <b>Reset</b> flashing, press <span class="keys">Reset and E-STOP</span> once: the state changes to <b>READY</b>.</li>
    <li><b>Home the machine</b>On the main (Monitor) screen press <span class="keys">F4</span> <b>Go Home</b>, then <span class="keys">F6</span> <b>All Go Home</b>. Check nothing is in the way first. Each axis moves to its home switch and a symbol appears next to it. If the controller asks whether to go home when it starts, answer yes.</li>
    <li><b>Hold the work</b>
      <ul>
        <li>Put the work on <b>parallels</b> (or a sacrificial plate) so through-cuts cannot reach the table or vice.</li>
        <li><b>Clamps:</b> place them where the orange blocks are in CoreCAM, at least 15 mm from any cut. Tighten evenly.</li>
        <li><b>Vice:</b> grip the work on parallels with its top above the jaws; tap it down with a soft mallet so it sits flat.</li>
        <li>Check that it cannot move, and that it is at least the <b>Material needed</b> size.</li>
      </ul>
    </li>
    <li><b>Learn to jog</b>The <span class="keys">Mode switch</span> key changes how the axis keys move the machine: <b>CONT</b> moves while you hold a key; <b>STEP</b> moves one step (1, 0.1, 0.01 or 0.001 mm) each press; <b>MPG</b> uses the handwheel, if fitted. Move fast only when well clear of the work; use STEP as you get close.</li>
  </ol>
</section>

<section class="cont">
  <ol class="steps" start="6" style="counter-reset:s 5">
    <li><b>Set X and Y zero with an edge finder</b>
      <div class="two-lr" style="margin-top:2mm">
        <svg class="dia" viewBox="0 0 100 66" role="img" aria-label="Top view: the edge finder touches the left edge of the stock; then move right by the edge finder radius plus 10 mm to reach X0">
          <rect x="24" y="10" width="66" height="46" fill="#d9dce0" stroke="#5b6374" stroke-width=".5"/>
          <rect x="34" y="18" width="48" height="30" rx="3" fill="none" stroke="#e4572e" stroke-width="1" stroke-dasharray="2 1.2"/>
          <circle cx="21.5" cy="34" r="2.5" fill="#c9ced8" stroke="#1240e0" stroke-width=".8"/>
          <path d="M21.5 40 L34 40" stroke="#1240e0" stroke-width=".7" marker-end="url(#ar2)"/>
          <text x="6" y="47" font-size="3.2" fill="#1240e0">radius + 10 mm</text>
          <circle cx="34" cy="48" r="1.8" fill="#1240e0"/><text x="36" y="53.5" font-size="3.2" font-weight="700" fill="#1240e0">X0 Y0</text>
          <text x="21.5" y="27" font-size="3.2" fill="#10131a" text-anchor="middle">edge finder</text>
          <text x="57" y="63" font-size="3.2" fill="#596173" text-anchor="middle">FRONT</text>
        </svg>
        <div>
          <ol>
            <li>Fit the <b>edge finder</b> in the collet. Note its tip diameter (often 10 mm or 6 mm), and halve it to get the <b>radius</b>.</li>
            <li>Start the spindle at the edge finder's speed, usually 500 to 1,000 rpm. Your technician will show you how on this controller (for example by typing <span class="mono">M3 S800</span> in MDI).</li>
            <li>Lower the tip beside the <b>left edge</b> of the stock, below its top. In STEP mode, move <b>X+</b> 0.01 mm at a time until the tip jumps sideways.</li>
            <li>Raise Z above the stock. Move <b>X+</b> by the radius plus <b>10 mm</b> (for the 10 mm border).</li>
            <li>Press <span class="keys">F2</span> <b>Coord Set</b>, select <b>G54</b>, then press <span class="keys">Clear X</span>.</li>
            <li>Repeat at the <b>front edge</b>, moving <b>Y+</b>, then <span class="keys">Clear Y</span>.</li>
            <li>Stop the spindle and remove the edge finder.</li>
          </ol>
          <p class="small"><b>Centre origin:</b> find both X edges, move halfway between them and Clear X; do the same for Y. <b>Do not change X or Y zero again during this job.</b></p>
        </div>
      </div>
    </li>
    <li><b>Fit the cutter</b>
      <div class="danger" style="margin-top:2mm"><b>Spindle stopped</b>Make sure the spindle cannot start: no program running, and the controller in Reset or the emergency stop pressed while your hands are at the spindle.</div>
      <ul>
        <li>Fit the R8 collet that matches the cutter's shank, lining up its slot with the key in the spindle. Screw the drawbar in by hand from the top.</li>
        <li>Push the cutter's shank fully into the collet, with the flutes outside. Keep the cutter as short as the job allows.</li>
        <li>Tighten the drawbar firmly with the spanner (do not force it). <b>Remove the spanner.</b></li>
        <li>To remove a collet: loosen the drawbar about one turn, tap its top with a soft mallet to free the taper, then unscrew it while holding the collet.</li>
        <li>Check that this is the cutter the file asks for: its number (T1, T2 …) and size are at the top of the file and in CoreCAM's list.</li>
      </ul>
    </li>
  </ol>
</section>

<section class="cont">
  <ol class="steps" start="8" style="counter-reset:s 7">
    <li><b>Set Z zero on the top of the work</b>
      <div class="two-lr" style="margin-top:2mm">
        <svg class="dia" viewBox="0 0 100 52" role="img" aria-label="Side view: lower the cutter until it just grips a strip of paper on the top of the work">
          <rect x="5" y="34" width="90" height="12" fill="#d9dce0" stroke="#5b6374" stroke-width=".5"/>
          <rect x="44" y="2" width="12" height="18" fill="#8d95a5"/><rect x="47" y="20" width="6" height="12" fill="#dde1e9" stroke="#5b6374" stroke-width=".3"/><path d="M47 25 l6 2 M47 29 l6 2" stroke="#5b6374" stroke-width=".4"/>
          <path d="M30 33.2 L70 33.2" stroke="#e4572e" stroke-width=".9"/><text x="72" y="31" font-size="3.4" fill="#e4572e">paper strip</text>
          <text x="8" y="44" font-size="3.4" fill="#1240e0" font-weight="700">Z0 = top of the work</text>
        </svg>
        <div>
          <ol>
            <li>With the spindle <b>stopped</b>, jog the cutter over the work, away from the edges.</li>
            <li>Slide a strip of paper on the work under the cutter. In STEP mode, lower Z by 0.1 mm, then 0.01 mm, until the paper just drags.</li>
            <li>Remove the paper and lower Z by 0.1 mm more (the thickness of the paper).</li>
            <li>In <b>Coord Set</b>, with <b>G54</b> selected, press <span class="keys">Clear Z</span>. Then raise Z by 10 mm.</li>
          </ol>
          <p class="small"><b>Tool height probe fitted?</b> Your technician can show you how to use it instead: place it on the work, jog the cutter above it and press <span class="keys">F1</span> (floating probe).</p>
        </div>
      </div>
    </li>
    <li><b>Load the file from the USB stick</b>Insert the stick. Open the <b>Program</b> page (<span class="keys">F2</span> from the main screen) and press <span class="keys">F1</span> <b>Switch Disks</b> to show the USB stick. Select file 1 with the knob or arrow keys, then on the second row of keys press <span class="keys">F4</span> <b>Load NC</b>. If your controller can show the toolpath, check that it matches CoreCAM's preview.</li>
    <li><b>Final checks</b>Work held firmly, on parallels. Correct cutter fitted, drawbar spanner removed. Zero set in G54. Coolant or air blast ready for metals. Feed (<b>FRO</b>) and spindle (<b>SRO</b>) overrides at 100 %. <b>Guard doors closed.</b> Technician has checked your set-up if required.</li>
    <li><b>Start</b>Press <span class="keys">Start operation</span>. The spindle starts by itself at the speed in the file and waits 3 seconds before moving. Watch the first moves closely, with a hand near the emergency stop.</li>
  </ol>
</section>

<section class="cont">
  <ol class="steps" start="12" style="counter-reset:s 11">
    <li><b>While it runs</b>
      <ul>
        <li>Stay at the controller. A steady sound is good; squealing, chatter or banging is not.</li>
        <li><span class="keys">Pause operation</span> stops the movement. Press <span class="keys">Start operation</span> to carry on.</li>
        <li><span class="keys">Reset and E-STOP</span> stops the program at once. For danger, use the red emergency stop.</li>
        <li><b>FRO</b> (feed override) and <b>SRO</b> (spindle override) change the feed and speed while it runs. Only change them if a technician advises.</li>
        <li>Never open the doors or reach in while the spindle is turning.</li>
      </ul>
    </li>
    <li><b>Finish up</b>At the end of the file the spindle stops and the cutter returns above X0 Y0.
      <ul class="check" style="margin-top:2mm">
        <li>Wait for the spindle to stop completely, then open the doors.</li>
        <li>Raise Z to get the cutter clear of the work.</li>
        <li>Brush away the swarf (never by hand), then unclamp the work.</li>
        <li>Cut through the tabs with a hacksaw and file them flush. Deburr all sharp edges with a file.</li>
        <li>Remove the cutter and collet, and clean the machine (chapter 22).</li>
      </ul>
    </li>
  </ol>
  <div class="tip"><b>Your first job: try it in the air</b>Ask your technician to set Z zero 20 mm <b>above</b> the work and run the file once without cutting. Check the moves stay over the work and clear of the clamps. Then set the real Z zero and run it.</div>
</section>'''

s19 = '''<!-- ============ 19 MULTI-TOOL (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">19</span><div><h2>Jobs with more than one tool</h2><p>For example a small cutter for holes and a larger one for the outline.</p></div></div>
  <p>CoreCAM makes <b>one file per cutter</b>, numbered in the order to run them: engraving and chamfers first, then pockets and holes, with parts cut out last so the material stays held. The file name shows the number and the cutter, for example <span class="mono">bracket_alu-6mm_1of2_T2-flat-3mm.nc</span>.</p>
  <h3>Between files</h3>
  <ol class="steps">
    <li><b>Wait for file 1 to finish</b>The spindle stops by itself at the end of the file.</li>
    <li><b>Change the cutter</b>Raise Z for room. With the spindle stopped and the controller in Reset (or the emergency stop pressed), fit the next cutter (chapter 18, step 7). Remove the spanner.</li>
    <li><b>Set Z zero again</b>Touch off the top of the work with paper (or the probe) and press <span class="keys">Clear Z</span> in G54. <b>Do not clear X or Y.</b></li>
    <li><b>Load and start the next file</b><b>Load NC</b> the next file from the USB stick, close the doors and press <span class="keys">Start operation</span>.</li>
  </ol>
  <div class="danger"><b>Never re-zero X or Y between files</b>All the files share the same X and Y zero. Changing it moves the later cuts away from the earlier ones and can ruin the part or hit a clamp.</div>
  <div class="note"><b>Why Z must be set again</b>Each cutter sits at a different height in its collet, so the new cutter's tip is not where the old one's was.</div>
</section>'''

s20 = '''<!-- ============ 20 TROUBLESHOOTING (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">20</span><div><h2>Troubleshooting</h2><p>Common problems on the Warco DNC18.</p></div></div>
  <table>
    <tr><th style="width:32%">Problem</th><th>Check</th></tr>
    <tr><td>Screen shows <b>Reset</b> flashing; nothing works</td><td>Emergency stop released? Press <span class="keys">Reset and E-STOP</span> once to make the controller ready.</td></tr>
    <tr><td>Program will not start</td><td>Guard doors closed? Machine homed? File loaded (<b>Load NC</b>)? Controller showing READY?</td></tr>
    <tr><td>File not shown on the USB stick</td><td>Does the name end <span class="mono">.nc</span>? Rename <span class="mono">.txt</span> files. Press <b>Switch Disks</b> to show the USB stick. Try another stick (FAT32 formatted).</td></tr>
    <tr><td>Part cut in the wrong place</td><td>Zero not set in <b>G54</b>, or not at the origin chosen in CoreCAM (bottom-left or centre). Did you add the edge finder radius and the 10 mm border? X or Y re-zeroed between files?</td></tr>
    <tr><td>Cutting air, or not cutting through</td><td>Z zero set on the top of the work, not the parallels or table? Thickness measured and entered correctly? Cutter long enough?</td></tr>
    <tr><td>Cutting into the parallels or vice</td><td>Stop at once. The work must sit high enough on parallels for the 0.5 mm break-through, with the parallels clear of the cut path.</td></tr>
    <tr><td>Chatter (loud vibration)</td><td>Work not held tightly? Cutter sticking out too far, blunt, or not tight in the collet? Ask a technician about lighter cuts.</td></tr>
    <tr><td>Cutter pulled down out of the collet</td><td>Drawbar not tight enough, or the wrong size collet. Re-zero Z after refitting. Brass can grab: hold it firmly, take light passes.</td></tr>
    <tr><td>Cutter burns, smokes or wears quickly</td><td>HSS cutter set as <b>Carbide</b> in CoreCAM (too fast)? No coolant in metal? Chips not cleared?</td></tr>
    <tr><td>Aluminium sticks to the cutter</td><td>Use coolant, cutting fluid or an air blast; sharp cutter; lighter depth per pass.</td></tr>
    <tr><td>Job takes longer than estimated</td><td>The estimate is approximate for this mill. Pauses and overrides add time.</td></tr>
    <tr><td>DXF imports with nothing in it</td><td>The drawing must be 2D lines, arcs, circles, polylines or splines. Convert text to outlines.</td></tr>
  </table>
  <div class="note"><b>Errors shown by the controller</b>Note the message, press the emergency stop if anything is moving unexpectedly, and fetch a technician. CoreCAM's files for the DNC18 use only basic G-code (straight-line moves, <span class="mono">M3</span>/<span class="mono">M5</span> spindle commands, <span class="mono">G54</span>, and <span class="mono">M30</span> at the end).</div>
  <h3 style="break-before:page;margin-top:0">What is in the top of each file</h3>
  <pre class="mono" style="display:block;padding:3mm;white-space:pre-wrap;font-size:8.3pt;line-height:1.45">(CoreCAM - G-code for DDCS Expert)
(Estimated run time 12 min 44 s, cutting 12.2 min)
(File 1 of 1: T1 Flat end mill 6 mm, 2 flute)
(Part: bracket-sample)
(Material: Aluminium, 6 mm thick, cut-through depth 6.5 mm)
(Spindle 4500 rpm, feed 360 mm/min, plunge 120 mm/min, depth per pass 1.5 mm)
(Entry: ramp 3 deg, finishing pass, 0.15 mm stock left by roughing)
(Work zero: X0 Y0 = bottom-left corner of the part. Z0 = top of stock. Material at least 176 x 80 mm)
(Hold-down: 4 clamps, on the left and right ends, at least 15 mm from any cut)
G21 G90 G17 G40 G49 G80
G54
G0 Z5
M3 S4500
G4 P3000</pre>
  <p class="small">Lines in brackets are notes the controller ignores. <span class="mono">G54</span> selects the work offset you zeroed; <span class="mono">M3 S4500</span> starts the spindle at 4,500 rpm; <span class="mono">G4 P3000</span> waits 3 seconds for it to reach speed.</p>
</section>'''

s21 = f'''<!-- ============ 21 REFERENCE (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">21</span><div><h2>Reference: feeds, speeds and settings</h2><p>CoreCAM's default starting values for the Warco DNC18.</p></div></div>
  <p>Deliberately cautious values for 2-flute cutters. The spindle speed comes from the cutter's surface speed: HSS cutters turn slower than carbide ones, and small cutters are limited to the spindle's 4,500 rpm. Feed is capped at 300 mm/min in mild steel, 600 in brass, 800 in aluminium, 1,200 in acrylic and 1,500 in wood and HDPE.</p>
  <table class="tight">
    <tr><th rowspan="2">Material</th><th class="n" rowspan="2">Cutter Ø</th><th class="n" colspan="2">HSS</th><th class="n" colspan="2">Carbide</th><th class="n" rowspan="2">Plunge HSS / carbide</th><th class="n" rowspan="2">Depth/ pass mm</th><th class="n" rowspan="2">Step-over mm</th></tr>
    <tr><th class="n">rpm</th><th class="n">mm/min</th><th class="n">rpm</th><th class="n">mm/min</th></tr>
    <tbody>{d_rows}</tbody>
  </table>
  <p class="small">Other sizes are interpolated; 3- and 4-flute cutters feed proportionally faster. Finishing passes leave 0.15 mm (0.1 mm in steel). Ramp angles: 8° wood and HDPE, 5° acrylic, 3° aluminium and brass, 2° steel.</p>
  <h3>Machine settings (defaults)</h3>
  <table>
    <tr><th style="width:44%">Setting</th><th>Default</th></tr>
    <tr><td>Machine travel X × Y × Z</td><td>520 × 200 × 260 mm</td></tr>
    <tr><td>Maximum feed / plunge</td><td>2,000 / 300 mm/min</td></tr>
    <tr><td>Rapid · acceleration (time estimates) · spindle</td><td>3,000 mm/min · 150 mm/s² · started by the file, up to 4,500 rpm</td></tr>
    <tr><td>Safe Z · break-through</td><td>5 mm above the material · 0.5 mm below it</td></tr>
    <tr><td>Border · clamp clearance · clamp grip</td><td>10 mm · 15 mm from the cut · 10 mm</td></tr>
    <tr><td>Holding tabs · G-code</td><td>4 per part, 6 × 2 mm · DDCS Expert, metric, G54, M30 at the end</td></tr>
  </table>
</section>'''

s22 = '''<!-- ============ 22 CARE (MILL) ============ -->
<section class="chapter">
  <div class="band"><span class="num">22</span><div><h2>Care of the mill</h2><p>Leave it ready for the next person.</p></div></div>
  <h3 style="margin-top:0">After every job</h3>
  <ul class="check">
    <li>Wait for the spindle to stop. Brush swarf off the work, table, vice and T-slots into the tray. Never use your hands or blow chips with compressed air.</li>
    <li>Remove the cutter and collet. Wipe them and the spindle taper clean, and return them to their places. Report blunt or chipped cutters.</li>
    <li>Wipe the table and vice, and give bare metal a light coat of oil to stop rust.</li>
    <li>Return clamps, parallels, the edge finder and spanners.</li>
    <li>Take your USB stick. Close the doors and switch off as your workshop requires.</li>
  </ul>
  <h3>Regularly (technician)</h3>
  <ul>
    <li>Check and top up the central lubrication oil, as Warco recommends.</li>
    <li>Check the coolant (if fitted): level, mix and cleanliness.</li>
    <li>Check the guard door interlocks and the emergency stop work.</li>
    <li>Check the collets, drawbar and vice for wear or damage.</li>
  </ul>
</section>'''

gloss = rep(gloss, '<tr><td style="width:26%"><b>Alarm</b></td><td>A locked state. The machine will not move until it is homed or unlocked.</td></tr>',
 '<tr><td style="width:26%"><b>Alarm</b></td><td>(Genmitsu) A locked state. The machine will not move until it is homed or unlocked.</td></tr>')
gloss = rep(gloss, '<tr><td><b>Chip load</b></td>', '<tr><td><b>Carbide / HSS</b></td><td>Cutter materials. Carbide is harder and runs faster; HSS (high-speed steel) is tougher and runs slower.</td></tr>\n    <tr><td><b>Chip load</b></td>')
gloss = rep(gloss, '<tr><td><b>Depth per pass</b></td>', '<tr><td><b>Collet / drawbar</b></td><td>The collet grips the cutter. On the mill, the R8 collet is pulled into the spindle by the drawbar.</td></tr>\n    <tr><td><b>DDCS Expert</b></td><td>The Warco DNC18\'s controller, which runs G-code files from a USB stick.</td></tr>\n    <tr><td><b>Depth per pass</b></td>')
gloss = rep(gloss, '<tr><td><b>Feed rate</b></td>', '<tr><td><b>Edge finder</b></td><td>A tool that jumps sideways when it touches an edge, used to set X and Y zero on the mill.</td></tr>\n    <tr><td><b>Feed rate</b></td>')
gloss = rep(gloss, '<tr><td><b>GRBL</b></td><td>The firmware in the machine\'s controller that turns G-code into motor movement.</td></tr>', '<tr><td><b>G54</b></td><td>The work offset: where the controller stores your zero. CoreCAM\'s mill files use G54.</td></tr>\n    <tr><td><b>GRBL</b></td><td>The firmware in the Genmitsu\'s controller that turns G-code into motor movement.</td></tr>')
gloss = rep(gloss, '<tr><td><b>Plunge / ramp</b></td>', '<tr><td><b>Parallels</b></td><td>Accurate steel bars that lift the work so through-cuts do not reach the vice or table.</td></tr>\n    <tr><td><b>Plunge / ramp</b></td>')
gloss = rep(gloss, '<tr><td><b>Tabs</b></td>', '<tr><td><b>Swarf</b></td><td>The chips cut from the material.</td></tr>\n    <tr><td><b>Tabs</b></td>')
gloss = '<section class="chapter">\n' + gloss.replace('style="margin-top:8mm"', '', 1) + '\n</section>'

html = '\n'.join([css, '</head>\n<body>', cover, intro, start, div1,
  g['safety'], g['machine'], g['quick'], g['partA'], g['partB'], g['multi'], g['more'], g['senders'], g['trouble'], g['ref'], g['care'] + '\n</section>',
  div2, s14, s15, s16, s17, s18, s19, s20, s21, s22, gloss, '</body>\n</html>'])
open('manual.html', 'w').write(html)
print('written', len(html))
