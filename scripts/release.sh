#!/usr/bin/env bash
# Builds every CoreCAM package for the version in VERSION, into release/<version>/.
#   scripts/release.sh               build and test
#   scripts/release.sh --skip-tests  build only
# Needs: node + playwright + Chrome (page, tests, guide), Go (Windows launcher), llvm-rc/llvm-cvtres, python3, zip.
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(tr -d '[:space:]' < VERSION)
[[ $V =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "VERSION must look like 2.0.2"; exit 1; }
grep -q "^## \[$V\]" CHANGELOG.md || { echo "CHANGELOG.md has no '## [$V]' section: add one first"; exit 1; }
OUT="release/$V"; rm -rf "$OUT"; mkdir -p "$OUT"
stamp() { node scripts/stamp.js "$1" "$2"; }

echo "== CoreCAM $V: page"
node build.js
if [[ "${1:-}" != "--skip-tests" ]]; then
  echo "== tests"
  node test/engine-test.js | tail -1
  for t in test/e2e.js test/ui-more.js; do
    r=$(node "$t" 2>&1 | grep -E '^(ok|FAIL)'); echo "$t: $(grep -c '^ok' <<<"$r") passed"
    if grep -q '^FAIL' <<<"$r"; then grep '^FAIL' <<<"$r"; exit 1; fi
  done
fi
echo "== guide"
node docs/build-guide.js
cp "dist/CoreCAM Guide.pdf" "docs/CoreCAM Guide.pdf"   # the guide is kept in the repository too

echo "== Windows"
L=win/launcher
cp dist/corecam.html $L/app/index.html
stamp $L/app.manifest.in $L/app.manifest
stamp $L/cc.rc.in $L/cc.rc
(cd $L && llvm-rc /fo cc.res cc.rc && llvm-cvtres /machine:x64 /out:rsrc_windows_amd64.syso cc.res && rm cc.res \
  && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o ../../build/CoreCAM.exe .)
python3 win/msi/build_msi.py "$V" build/CoreCAM.exe "dist/CoreCAM Guide.pdf" "build/CoreCAM-$V-x64.msi"
W="build/pkgw/CoreCAM $V for Windows"; rm -rf build/pkgw; mkdir -p "$W"
cp "build/CoreCAM-$V-x64.msi" build/CoreCAM.exe "dist/CoreCAM Guide.pdf" "$W/"
stamp "win/Deploying with Group Policy.txt.in" "$W/Deploying with Group Policy.txt"
(cd build/pkgw && zip -qr "../../$OUT/CoreCAM-$V-Windows.zip" .)
cp "build/CoreCAM-$V-x64.msi" "$OUT/"

echo "== Mac"
M="build/pkgm/CoreCAM $V for Mac"; rm -rf build/pkgm; mkdir -p "$M/Resources" "$M/src"
cp mac/src/CoreCAM.swift "$M/src/"; cp "mac/Build CoreCAM.command" "$M/"; cp mac/Resources/AppIcon.icns "$M/Resources/"
cp dist/corecam.html "$M/Resources/index.html"; cp "dist/CoreCAM Guide.pdf" "$M/Resources/"
stamp mac/Info.plist.in "$M/Info.plist"; stamp "mac/READ ME FIRST.txt.in" "$M/READ ME FIRST.txt"
chmod +x "$M/Build CoreCAM.command"
(cd build/pkgm && zip -qry "../../$OUT/CoreCAM-$V-Mac.zip" .)

cp dist/corecam.html "$OUT/CoreCAM-$V.html"; cp "dist/CoreCAM Guide.pdf" "$OUT/CoreCAM-$V-Guide.pdf"
# release notes = this version's section of the change log
awk -v v="$V" '$0 ~ "^## \\[" v "\\]" {on=1; next} on && /^## \[/ {exit} on' CHANGELOG.md > "$OUT/RELEASE-NOTES.md"
(cd "$OUT" && sha256sum * > SHA256SUMS.txt)
echo "== done: $OUT"; ls -la "$OUT"
