# CoreCAM 1.1.7

CoreCAM turns a DXF drawing into G-code for the workshop CNC machines.

This commit is the saved build of version 1.1.7, made on 2026-12-04. See `CHANGELOG.md` for what it added. Installers and manuals for this version are attached to its GitHub release.

| Path | Contents |
|---|---|
| `app/index.html` | The whole app as one web page (open it in Chrome, Edge or Safari) |
| `mac/` | Mac app: Swift source, Info.plist and the one-click build script |
| `win/` | Windows launcher (Go) and MSI builder for Group Policy |
| `src/` | Source of the page; `node src/build.js` rebuilds `dist/corecam.html` (identical to `app/index.html`) |
| `test/` | Test scripts and awkward DXF files |
| `manual/` | Scripts that built the student manual |
