# Change log

Every release of CoreCAM (called Router Ready until 1.1) is listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow [Semantic Versioning](https://semver.org/) (see README.md).

Each entry uses these headings, where they apply:
- **Added**: new features.
- **Changed**: changes to how existing features work.
- **Fixed**: bug fixes.
- **Removed**: features taken out.

## [0.2.0] - 2026-11-24

### Added
- Several tools in one job. Each tool gets its own G-code file, run one after another with the same X/Y zero.
- Automatic tool choice for each shape.
- A finishing pass: roughing leaves a thin skin, then a full-depth pass cuts to the line.
- A 3D toolpath view with orbit, pan and zoom.
- Buttons to increase or decrease depth per pass. Corner radius and tip diameter fields for tools.
- Copy G-code to the clipboard.

## [0.1.0] - 2026-11-24

The first version, called **Router Ready**.

### Added
- A single web page that turns a DXF drawing (lines, arcs, polylines, splines) into GRBL G-code for the Genmitsu 4040-PRO MAX.
- Material choice with recommended feeds, speeds and depth per pass.
- One tool per job: flat end mill, V-bit or chamfer bit.
- Operations: profile outside, profile inside, pocket, engrave and chamfer, with holding tabs and ramping. Engraving, chamfers and pockets run first, and through-profiles run last.
- A 2D simulation, a set-up checklist that unlocks export, and export as .txt for Candle, UGS and gSender.
- A Mac app (a native window around the page) with a one-click build script.
