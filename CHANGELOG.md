# Changelog

All notable changes to CoreCAM are documented in this file. Versions 0.1.0 to 1.0.0 were released under the name Router Ready.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.0.0] - 2026-12-22

A complete rewrite of the application, the packages and the guide. Settings from version 2 are kept.

### Added
- Checks on every shape before a job can be saved: parts closer together than the cutter, outlines that cross, shapes too small or too narrow for the cutter, and cuts deeper than the cutter's cutting length. Each message says what to do.
- Leave raised, a cut for shapes that stand up inside a pocket or V-carving.
- Holes and pockets inside a pocket, such as counterbores.
- A choice of cutter: the automatic choice can be replaced for one shape.
- 3D preview drawn by the graphics processor, with a switch between material and toolpath, and playback of the whole job or one file.
- Rulers, dimensions and a zero mark on the drawing.
- A mark on the drawing and in the list for the shape that is selected, and a message beside **Next** when a step is not finished.
- macOS: the download contains a finished app for Apple silicon and Intel, so it no longer has to be built first.
- Every release is installed, used and removed on Windows and run on macOS automatically before it is published.

### Changed
- New interface. The seven steps run down the side as a toolpath, with the drawing always in view. It uses the Barlow typeface, which is built in.
- Toolpaths are worked out in the background, so the window never freezes. A drawing of 241 shapes, all pocketed, takes less than half the time.
- Chamfer is added to a cut-out, hole or pocket. It used to replace the cut.
- Playback starts at the machine's real speed.
- One cutter is used for the whole job when it can also do the engraving, which saves a cutter change.
- Technician settings are arranged as Cutters, Materials, Machine, and Sharing and PIN.
- The CoreCAM Guide has been rewritten, with 17 filled pages. Its pictures and tables of speeds and settings are taken from the application when it is built.

### Fixed
- Windows: the `.msi` could not be installed (error 1620), in any earlier version. The program itself, `CoreCAM.exe`, was not affected.
- Parts closer together than the width of the cutter were cut into, with no warning.
- Notches narrower than the cutter were left uncut, with no warning.
- Some complicated outlines, such as gears, could lose their toolpath.
- V-carved areas could be left with ridges up to 0.9 mm high. Floors are now flat to 0.1 mm.
- A finishing pass could cut through the holding tabs of a shape with several outlines.
- Lines on hidden and frozen layers were cut.
- Mirrored ellipses and splines were misplaced.
- Small drawings with no units were read as inches without saying so. They are now read as millimetres, and the units can be changed.
- Large cutters could come closer to the clamps than the set clearance.
- The guide said that Genmitsu files contain `M3`. They do so only when the G-code sets the spindle speed.
- Windows: a settings file saved by Notepad with a byte-order mark was ignored.

## [2.0.5] - 2026-12-18

### Changed
- CoreCAM Guide layout: the explanation of each step now sits beside its screenshot, so pages are no longer left half empty. The guide is down from 13 pages to 9.

## [2.0.4] - 2026-12-15

### Changed
- New CoreCAM logo, a "C" drawn as a toolpath ending at the cutter, used consistently in the application header, browser tab, Windows and macOS application icons and the guide.
- The CoreCAM Guide has been rewritten in a neutral, third-person style and reorganised into five sections: creating a job, running a job on each machine, administration, and installation and deployment.

## [2.0.3] - 2026-12-15

### Added
- Complete version history from 0.1.0, with a tag and GitHub release for each version.
- Automated tagging: a GitHub Actions workflow tags each release commit on `main` and publishes a GitHub release with its notes from this changelog.

### Fixed
- Machine photo preview in the administration panel lost its styling in 2.0.2 and could appear at full size.

## [2.0.2] - 2026-12-15

### Added
- Photos of the Genmitsu 4040-PRO MAX and the Warco DNC18 are built in as the standard machine pictures. They can be replaced, or a drawing used instead, from the administration panel.
- The version number is shown next to the CoreCAM name, on the job sheet, in the first comment of every G-code file and in the guide's footer.

### Changed
- Redesigned welcome screen. It is wider and has less empty space. Each machine card shows its photo, then a short table: materials (as tags), maximum part size and how the job is run, with a clear button for each machine. The seven "how it works" boxes are now one line.
- Firmer wording throughout. "About" is gone: "dial 3 (14,000 rpm)", "Estimated machine time: 12 min", "Raise the cutter 10 mm".

## [2.0.1] - 2026-12-15

### Added
- A photo can be set for each machine from the administration panel. It is saved with the settings, so the exported settings file takes it to every PC.

### Changed
- The standard cutters on both machines are now a 5 mm 2-flute and a 3 mm 4-flute carbide end mill, and CoreCAM chooses between them for every job. It uses the 5 mm when it can reach everything. It uses the 3 mm alone when there are small holes or narrow gaps, so there are no cutter changes. It uses both only when neither can do the whole job. Flute lengths are assumed to be 15 mm and 12 mm.
- V-bits are listed but not ticked. V-carve and Chamfer are offered only when a V-bit is enabled.
- PCs still using the old supplied cutter list get the new one automatically. Customised lists are preserved.

## [2.0.0] - 2026-12-15

Complete rewrite with a guided workflow for users with no prior CNC experience.

### Added
- A guided seven-step workflow: Machine, Drawing, Material, Cuts, Cutters, Preview, Save. Each step is validated before the next can be opened, with plain-language explanations of any problem.
- G-code for both machines: the Genmitsu 4040-PRO MAX (GRBL, router speed set on the dial) and the Warco DNC18 (DDCS Expert, spindle speed set by the file).
- Cut types: cut out (with tabs), hole, pocket, engrave, V-carve and chamfer. Identical shapes are grouped and set together.
- As many cutters as the job needs, chosen automatically, one file per cutter, numbered in the order to run them.
- Materials: wood, acrylic, HDPE and aluminium, plus brass and mild steel on the DNC18. Feeds and speeds are worked out for each machine.
- Work zero at the front-left corner or the centre of the part. A units check for drawings saved in cm or inches.
- Hold-down planning: clamp positions, tape/screws, or the DNC18 vice (with room kept for the jaws and parallels), and the size of material needed.
- A 3D material-removal preview and a top view, with play, speed and scrub controls.
- A printable one-page job sheet: layout, cutters, speeds, every step at the machine, and a technician sign-off.
- PIN-protected administration panel (default PIN 1234) for machine settings, materials, cutters and job defaults, with export and import.
- A deployed settings file (Windows: `C:\ProgramData\CoreCAM\settings.json`, Mac: `/Library/Application Support/CoreCAM/settings.json`) that is applied when it is newer.
- Windows: an MSI for Group Policy with Start menu and desktop shortcuts. It upgrades every 1.x version. A native folder chooser allows files to be saved directly to a USB drive.
- Mac: a native app with Save, Print, Open and the Help menu.
- CoreCAM Guide (PDF) covering operation, administration and deployment.

### Removed
- Live machine control of the Genmitsu and the built-in GRBL simulator. Files are now run in Candle (or the workshop's sender) and from USB on the DNC18.

## [1.1.7] - 2026-12-04

The app is renamed from Router Ready to **CoreCAM** and supports a second machine. Versions 1.0.1 to 1.1.6 were released between 1.0.0 and this one, but their builds weren't kept, so this entry covers every change since 1.0.0.

### Added
- **Warco DNC18 support.** DDCS Expert G-code (`G54`, `G4 P` dwell in milliseconds, `M30`), with the spindle speed set by the file. Mill feeds and speeds, plus brass and mild steel. Hold-down in the machine vice or on a fixture plate, on parallels or a sacrificial plate. USB-stick instructions (files saved as .txt in some browsers need renaming to .nc).
- Choosing a machine switches all the machine settings and defaults.
- An alarm dialog that explains GRBL alarms in plain words and gives the steps to recover.
- The simulator places practice material on its bed and starts with zero set on it, so the job lines up. Setting zero and probing Z can also be practised manually.
- "How to run" instructions for each machine.
- User manual (PDF) covering both machines.
- Windows installer: Start menu and desktop shortcuts, and an upgrade from the early 1.9.x test builds.

### Fixed
- Saved settings were ignored when the app started.
- The machine was treated as homed only after the app's own `$H`.
- An alarm part-way through a job caused a cascade of `error:9` messages.
- The simulator's Z zero ended up 12 mm too deep. The simulator now models the touch plate.
- The simulator's material didn't line up with the job.
- On the first run, Z couldn't be raised above the work because the app thought it was at the top of its travel.
- The "does not fit from here" travel check rejected jobs that fit.
- The estimated job time changed between versions (21 min versus 13 min for the same drawing). The time estimate was reviewed.

## [1.0.0] - 2026-12-02

Router Ready 1.0. Released as Mac build 10, and as version 1.0.0 on Windows.

### Added
- A check, before a job runs, that it fits within the machine's travel from the current zero ("This job does not fit from here"), with what to do about it.
- Jogging stops at the end of travel instead of hitting the end stops.
- Safety checks before moving: the bit is still in the material, the machine is busy, or it is still moving.
- Machine settings are checked and kept within safe limits.

### Changed
- The Windows version number was reset from 1.9.0 to 1.0.0.

## [0.8.0] - 2026-12-02

The first Windows version. It was released as **Router Ready 1.9.0** before the version numbers were reset to 1.0.

### Added
- A Windows app. A small launcher serves the page on `127.0.0.1` and opens it in an Edge (or Chrome) app window, then quits when no window is left open.
- An MSI installer for deployment with Group Policy, with deployment notes.
- Proper Save dialogs in Edge and Chrome: a file picker for one file, or a folder picker for several.

## [0.7.0] - 2026-11-27

### Added
- Suggested clamp positions on the material. The app chooses the sides (left and right ends, or front and back edges) that need the least extra material.
- A choice of hold-down: clamps, or tape/screws in the waste area. The material size is worked out to match.
- The machine page can show the material being cut away in real time, as well as the wireframe toolpath, with a switch between them and a Reset material button.

## [0.6.0] - 2026-11-26

### Changed
- Speeds and feeds reviewed. The Genmitsu router's speed dial (6,500 to 30,000 rpm) is mapped, and the dial setting for each job is shown.
- Job time estimate reworked.
- The built-in GRBL simulator runs in real time by default, with a control to speed it up.

## [0.5.1] - 2026-11-26

### Fixed
- The machine page animation ran at 1 to 2 frames per second and jumped between moves. It now moves smoothly, like the setup simulator.

## [0.5.0] - 2026-11-25

### Changed
- A simpler workflow: drawing, cuts, preview, save. Matching shapes are grouped, and clicking a row or a shape highlights it.
- The origin (X0 Y0) can be set at the front-left corner or the centre of the part.
- The machine page is simpler and less busy, without losing any functions.
- A units picker for drawings whose files don't say which units they use.

## [0.4.0] - 2026-11-24

### Added
- An optional step-by-step guide panel. It asks at start-up, explains each screen and walks through setting up and running the machine.
- The first PDF manual: *Router Ready Manual – Genmitsu 4040-PRO MAX*.

## [0.3.1] - 2026-11-24

### Fixed
- The Z-probe touch plate thickness is now 12.15 mm (it was 20 mm), and saved settings are corrected.
- Ramps and helical entries are checked so they stay inside the shape.
- The surface of the 3D material view is smoother.

## [0.3.0] - 2026-11-24

### Added
- **Machine control** (like Candle). Connect to the Genmitsu over USB (Web Serial in Chrome/Edge, or natively in the Mac app). Home, jog, zero, probe Z with a touch plate, run the job with progress, and use the console. GRBL errors and alarms are explained, and there is a firmware settings (`$$`) editor.
- A built-in GRBL simulator for practising without a machine.
- Height-map probing for warped or uneven stock, with Z adjusted while cutting.
- A 3D material-removal view (WebGL height map).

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
