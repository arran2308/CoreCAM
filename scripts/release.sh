#!/usr/bin/env bash
# Builds and tests CoreCAM, and puts everything to publish in release/<version>/.
#   scripts/release.sh                 build and test
#   scripts/release.sh --skip-tests    build only
# Needs Node with Playwright, Chrome, Go, LLVM (llvm-rc and llvm-cvtres), Python 3 and zip.
# The Mac app needs a Mac: .github/workflows/build.yml builds it and adds it to the Mac download.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(tr -d '[:space:]' < VERSION)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "VERSION must be three numbers, such as 3.0.0"; exit 1; }
grep -q "^## \[$version\]" CHANGELOG.md || { echo "CHANGELOG.md needs a section headed ## [$version]"; exit 1; }
out="release/$version"; launcher=win/launcher
rm -rf "$out" build; mkdir -p "$out" build
stamp() { node scripts/stamp.js "$1" "$2"; }

echo "== page"
node build.js
echo "== guide"
node docs/build-guide.js
cp "dist/CoreCAM Guide.pdf" docs/

echo "== Windows"
cp dist/corecam.html $launcher/app/index.html
stamp $launcher/app.manifest.in $launcher/app.manifest
stamp $launcher/cc.rc.in $launcher/cc.rc
(cd $launcher
  llvm-rc /fo cc.res cc.rc && llvm-cvtres /machine:x64 /out:rsrc_windows_amd64.syso cc.res && rm cc.res
  GOOS=windows GOARCH=amd64 go vet .
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui -X main.version=$version" -o ../../build/CoreCAM.exe .
  go build -ldflags "-X main.version=$version" -o ../../build/launcher-test .)
msi="CoreCAM-$version-x64.msi"
python3 win/msi/package.py "$version" build/CoreCAM.exe "dist/CoreCAM Guide.pdf" "$out/$msi"
python3 win/msi/check.py "$out/$msi" build/CoreCAM.exe "dist/CoreCAM Guide.pdf" "$version"

if [[ ${1:-} != --skip-tests ]]; then
  echo "== tests"
  node test/engine.test.js
  node test/app.test.js "$PWD/build/launcher-test"
fi

echo "== downloads"
folder="build/windows/CoreCAM $version for Windows"; mkdir -p "$folder"
cp "$out/$msi" build/CoreCAM.exe "dist/CoreCAM Guide.pdf" "$folder/"
stamp "win/Deploying with Group Policy.txt.in" "$folder/Deploying with Group Policy.txt"
(cd build/windows && zip -qr "../../$out/CoreCAM-$version-Windows.zip" .)

folder="build/mac/CoreCAM $version for Mac"; source="$folder/Build from source"; mkdir -p "$source/src" "$source/Resources"
cp "dist/CoreCAM Guide.pdf" "$folder/"
stamp "mac/READ ME FIRST.txt.in" "$folder/READ ME FIRST.txt"
cp mac/src/*.swift "$source/src/"; cp "mac/Build CoreCAM.command" "$source/"; chmod +x "$source/Build CoreCAM.command"
cp mac/Resources/AppIcon.icns "dist/CoreCAM Guide.pdf" "$source/Resources/"; cp dist/corecam.html "$source/Resources/index.html"
stamp mac/Info.plist.in "$source/Info.plist"
if [[ -d build/CoreCAM.app ]]; then cp -R build/CoreCAM.app "$folder/"; fi
(cd build/mac && zip -qry "../../$out/CoreCAM-$version-Mac.zip" .)

cp dist/corecam.html "$out/CoreCAM-$version.html"
cp "dist/CoreCAM Guide.pdf" "$out/CoreCAM-$version-Guide.pdf"
awk -v v="$version" '$0 ~ "^## \\[" v "\\]" {on=1; next} on && /^## \[/ {exit} on' CHANGELOG.md > build/release-notes.md
ls -l "$out"
