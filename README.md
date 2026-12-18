<p align="center"><img src="assets/logo/corecam-logo.svg" alt="CoreCAM logo" width="112"></p>

<h1 align="center">CoreCAM</h1>

CoreCAM is CAM software for GRBL and DDCS-controlled CNC routers and mills. It converts 2D DXF drawings into machine-ready G-code through a guided workflow, with built-in profiles for the Genmitsu 4040-PRO MAX and Warco DNC18.

Unlike general-purpose CAM packages, CoreCAM is designed for shared workshops and users with no prior CNC experience. Each step is validated before the next. Tools, materials and machine limits are controlled from an administration panel. Every job produces a printed setup sheet alongside its G-code.

CoreCAM runs on Windows and macOS, or in any modern web browser.

## Features

- **DXF import:** lines, arcs, polylines and splines, with unit detection and a size check against the machine's travel.
- **Machining operations:** outside and inside profiles with holding tabs, pockets, engraving, V-carving and chamfers.
- **Tooling:** automatic cutter selection from a configurable tool library, using the fewest cutters possible. Each cutter gets its own G-code file, in machining order.
- **Feeds and speeds:** calculated for each machine, material and cutter, including the router's speed-dial setting.
- **Workholding:** clamp, vice or tape/screw layouts, with the minimum stock size and the clearances needed.
- **Simulation:** a 3D material-removal preview with playback controls and estimated machining time.
- **Job sheet:** a one-page printable setup sheet covering layout, work zero, cutters, speeds and the steps at the machine.
- **Administration:** a PIN-protected panel for machine parameters, materials, tools and defaults. Settings can be exported and deployed to every workstation.

## Supported machines

CoreCAM includes the following machine profiles. Travel, feed limits, spindle behaviour and G-code output are set per profile and can be adjusted from the administration panel.

| Machine | Controller | Output |
|---|---|---|
| Genmitsu 4040-PRO MAX | GRBL | `G21 G90 G94 G17`, linear moves only, program end `M2`. Spindle speed is set manually on the router dial. |
| Warco DNC18 | DDCS Expert | `G21 G90 G17 G40 G49 G80`, `G54`, `G4 P` dwell in milliseconds, program end `M30`. Spindle speed is set by the program. |

## Installation

Installers are attached to each [release](../../releases).

| Platform | Package | Notes |
|---|---|---|
| Windows 10/11 (x64) | `CoreCAM-x.y.z-x64.msi` | Per-machine installer, suitable for Group Policy software deployment. Requires Microsoft Edge or Google Chrome. |
| macOS 12 or later | `CoreCAM-x.y.z-Mac.zip` | Run *Build CoreCAM* to compile and install the app. Requires Apple's Command Line Tools. |
| Web browser | `CoreCAM-x.y.z.html` | A single self-contained page. No installation needed. |

To apply the same settings on every workstation, export them from the administration panel and place the file at:

- Windows: `C:\ProgramData\CoreCAM\settings.json`
- macOS: `/Library/Application Support/CoreCAM/settings.json`

## Documentation

- [CoreCAM Guide](docs/CoreCAM%20Guide.pdf): operation, machine setup, administration and deployment. Each release includes the guide for that version.
- [Changelog](CHANGELOG.md): changes in each release.

## Building from source

Requirements: Node.js with Playwright and Google Chrome, Go 1.22 or later, LLVM (`llvm-rc`, `llvm-cvtres`), Python 3 and `zip`.

```sh
node build.js            # build the application page: dist/corecam.html
scripts/release.sh       # run the tests and build every package into release/<version>/
```

## Versioning

CoreCAM follows [Semantic Versioning](https://semver.org/). The current version is held in [`VERSION`](VERSION). Each release is a commit titled `CoreCAM x.y.z` on `main`. A GitHub Actions workflow tags it `vx.y.z` and publishes a release with its notes from the changelog.

## Repository layout

| Path | Contents |
|---|---|
| `src/` | Application source: DXF parsing, toolpath generation and G-code output (`engine.js`), and the user interface |
| `assets/` | Images built into the application, and the CoreCAM logo (`assets/logo/`) |
| `samples/` | Sample DXF drawings |
| `test/` | Engine tests, end-to-end tests and malformed DXF test cases |
| `docs/` | The guide: source (`guide.html`), build script and PDF |
| `win/` | Windows launcher (Go) and MSI build scripts |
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
