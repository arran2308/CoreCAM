<p align="center"><img src="assets/logo/corecam-logo.svg" alt="CoreCAM logo" width="112"></p>

<h1 align="center">CoreCAM</h1>

CoreCAM is CAM software for GRBL and DDCS-controlled CNC routers and mills. It converts 2D DXF drawings into machine-ready G-code through a guided workflow, with built-in profiles for the Genmitsu 4040-PRO MAX and Warco DNC18.

Unlike general-purpose CAM packages, CoreCAM is designed for shared workshops and users with no prior CNC experience. Each step is validated before the next. Tools, materials and machine limits are controlled from an administration panel. Every job produces a printed setup sheet alongside its G-code.

CoreCAM runs on Windows and macOS, or in any modern web browser.

![The CoreCAM preview step, showing a bracket being cut from wood](docs/preview.jpg)

## Features

- **DXF import:** lines, arcs, circles, ellipses, polylines, splines and blocks. Units are detected, small gaps are closed, and the size is checked against the machine's travel.
- **Machining operations:** outside and inside profiles with holding tabs, pockets with islands, engraving, V-carving and chamfers.
- **Checks:** parts that are too close together, crossing outlines, and features too small, narrow or deep for the cutter are found before a file can be saved.
- **Tooling:** automatic cutter selection from a configurable tool library, using the fewest cutters possible. Each cutter gets its own G-code file, in machining order.
- **Feeds and speeds:** calculated for each machine, material and cutter, including the router's speed-dial setting.
- **Workholding:** clamp, vice or tape/screw layouts, with the minimum stock size and the clearances needed.
- **Simulation:** a 3D preview of the material being removed, starting at the machine's real speed, with a toolpath view and an estimated machining time.
- **Job sheet:** a one-page printable setup sheet covering layout, work zero, cutters, speeds and the steps at the machine.
- **Administration:** PIN-protected settings for machine parameters, materials, tools and defaults. Settings can be exported and deployed to every workstation.

## Supported machines

CoreCAM includes the following machine profiles. Travel, feed limits, spindle behaviour and G-code output are set per profile and can be adjusted in the technician settings.

| Machine | Controller | Output |
|---|---|---|
| Genmitsu 4040-PRO MAX | GRBL | `G21 G90 G94 G17`, linear moves only, program end `M2`. Spindle speed is set manually on the router dial. |
| Warco DNC18 | DDCS Expert | `G21 G90 G17 G40 G49 G80`, `G54`, `G4 P` dwell in milliseconds, program end `M30`. Spindle speed is set by the program. |

## Installation

Installers are attached to each [release](../../releases).

| Platform | Package | Notes |
|---|---|---|
| Windows 10/11 (x64) | `CoreCAM-x.y.z-x64.msi` | Per-machine installer, suitable for Group Policy software deployment. Requires Microsoft Edge or Google Chrome. |
| macOS 12 or later | `CoreCAM-x.y.z-Mac.zip` | Contains `CoreCAM.app` for Apple silicon and Intel, and a script that builds it from source. Not notarised: the first launch needs *Open Anyway* in System Settings. |
| Web browser | `CoreCAM-x.y.z.html` | A single self-contained page. No installation needed. |

To apply the same settings on every workstation, export them from the technician settings and place the file at:

- Windows: `C:\ProgramData\CoreCAM\settings.json`
- macOS: `/Library/Application Support/CoreCAM/settings.json`

## Documentation

- [CoreCAM Guide](docs/CoreCAM%20Guide.pdf): operation, machine setup, administration and deployment. Each release includes the guide for that version.
- [Changelog](CHANGELOG.md): changes in each release.

## Building from source

Requirements: Node.js with Playwright and Google Chrome, Go 1.22 or later, LLVM (`llvm-rc`, `llvm-cvtres`), Python 3 and `zip`. The application page itself needs only Node.js and has no runtime dependencies.

```sh
node build.js              # build the application page: dist/corecam.html
node test/engine.test.js   # test the toolpaths
node test/app.test.js      # test the application in Chrome
scripts/release.sh         # build, test and pack everything into release/<version>/
```

The G-code is checked by a separate simulator (`test/simulate.js`) that shares no code with the toolpath engine.

## Versioning

CoreCAM follows [Semantic Versioning](https://semver.org/). The current version is held in [`VERSION`](VERSION). Every push is built and tested on Linux, Windows and macOS. A commit titled `CoreCAM x.y.z` on `main` is then tagged `vx.y.z` and published as a release, with its notes from the changelog.

## Repository layout

| Path | Contents |
|---|---|
| `src/core/` | The engine: DXF reading, offsets, toolpaths, feeds, G-code and stock simulation. It has no user interface and also runs in Node.js |
| `src/app/`, `src/style/` | The user interface |
| `assets/` | Machine photographs, the CoreCAM logo and the Barlow typeface (SIL Open Font License) |
| `samples/` | Sample DXF drawings |
| `test/` | Tests for the engine, application, Windows installer and Mac app, with difficult DXF files |
| `docs/` | The guide: text, build script and PDF |
| `win/` | Windows launcher (Go) and installer builder (Python) |
| `mac/` | macOS application (Swift) and build script |
| `scripts/` | Release tooling |

## Disclaimer

CoreCAM is provided "as is", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose and non-infringement.

CNC machines can cause serious injury and damage. G-code, feeds and speeds, toolpaths, time estimates, workholding layouts and setup instructions produced by CoreCAM are guidance only, and may contain errors. The user is responsible for:

- checking all output before running it on a machine;
- making sure that machines, tools and workholding are set up correctly;
- following the machine manufacturer's instructions and all applicable safety rules and regulations.

In no event shall the author or contributors be liable for any claim, damages, injury, loss or other liability arising from the use of, or inability to use, CoreCAM or its output, whether in contract, tort or otherwise.

Genmitsu is a trademark of SainSmart, and Warco is a trademark of Warco. CoreCAM is an independent project and is not affiliated with, or endorsed by, either company.
