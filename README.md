# CoreCAM

CoreCAM turns a student's DXF drawing into G-code for the workshop's **Genmitsu 4040-PRO MAX** (GRBL router) and **Warco DNC18** (DDCS Expert mill). It guides students with no CNC experience through seven steps and prints a job sheet for the machine. It runs on Windows (MSI for Group Policy), on Mac, and as a single web page.

See `CHANGELOG.md` for what changed in each version.

## Version numbers

CoreCAM uses [Semantic Versioning](https://semver.org/), `MAJOR.MINOR.PATCH` (for example `2.0.2`):

| Part | Goes up when… | Example |
|---|---|---|
| **MAJOR** | The way students or technicians work changes a lot, or old settings/files can't be used as they were | 1.x → 2.0.0: rebuilt from scratch |
| **MINOR** | New features are added and everything that worked before still works | a new material or cut type → 2.1.0 |
| **PATCH** | Only bug fixes, wording or small adjustments | a wrong label fixed → 2.0.3 |

When MINOR goes up, PATCH goes back to 0. When MAJOR goes up, both go back to 0.

The number lives in **one place**: the `VERSION` file. The release script copies it into the app (shown next to the name), the job sheet, every G-code file, the Windows program and MSI, the Mac app and the guide. Group Policy upgrades PCs automatically when you assign an MSI with a higher number.

## Making a release

1. Change `VERSION` to the new number.
2. Add a section to the top of `CHANGELOG.md`: `## [x.y.z] - YYYY-MM-DD`, with **Added / Changed / Fixed / Removed** as needed.
3. Run `scripts/release.sh`. It builds the page and runs every test (it stops if any fail), then builds the guide, the Windows exe, the MSI and zip, and the Mac zip. They go into `release/x.y.z/` with release notes and checksums.
4. Commit, tag and publish:
   ```
   git add -A
   git commit -m "CoreCAM x.y.z"
   git tag -a vx.y.z -m "CoreCAM x.y.z"
   git push origin main --tags
   gh release create vx.y.z release/x.y.z/* --title "CoreCAM x.y.z" --notes-file release/x.y.z/RELEASE-NOTES.md
   ```

Every GitHub release then has the tag, its change log, and the files to install.

## What is where

| Folder | Contents |
|---|---|
| `src/` | The app: `engine.js` (DXF reading, toolpaths, G-code), `data.js` (machines, materials, cutters), `settings.js`, `feeds.js`, `job.js`, `view.js` (2D/3D view), `ui.js` (the seven steps), `tech.js` (technician area), `index.html` (layout and styles) |
| `assets/` | Machine photos built into the app |
| `samples/` | Sample drawings offered to students |
| `test/` | Engine tests, full student walk-throughs on both machines, technician/settings tests, awkward DXF files |
| `docs/` | The guide (HTML, turned into a PDF with screenshots of the real app) |
| `win/` | Windows launcher (Go), MSI builder, IT deployment notes |
| `mac/` | Mac app (Swift) and its build script |
| `scripts/` | `release.sh` and `stamp.js` (fills in the version number) |

## Building just the page

`node build.js` makes `dist/corecam.html`, the whole app in one file.
