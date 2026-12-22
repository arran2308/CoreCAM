#!/bin/bash
# Opens the built Mac app with a drawing and checks that it runs:  test/mac.sh CoreCAM.app 3.0.0
set -euo pipefail
app=$1; version=$2; bin="$app/Contents/MacOS/CoreCAM"
lipo "$bin" -verify_arch arm64 x86_64 && echo "ok    built for Apple silicon and Intel"
codesign --verify --strict "$app" && echo "ok    signed"
[ "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version" ] && echo "ok    version $version"
sudo mkdir -p "/Library/Application Support/CoreCAM"
echo '{"v":3,"stamp":5,"machines":{"genmitsu":{"bedX":333}}}' | sudo tee "/Library/Application Support/CoreCAM/settings.json" >/dev/null
open -a "$PWD/$app" samples/bracket-sample.dxf
sleep 15
pgrep -x CoreCAM >/dev/null && echo "ok    running"
screencapture -x mac-app.png || true
# The page stores the deployed settings through the app, so finding them proves the page, bridge and storage all work.
if defaults read local.corecam.app corecam.settings.v2 | grep -q '"bedX":333'; then echo "ok    the page ran and kept the deployed settings"; else echo "FAIL  no settings were stored"; exit 1; fi
osascript -e 'tell application "CoreCAM" to quit' || pkill -x CoreCAM
sleep 2
if pgrep -x CoreCAM >/dev/null; then echo "FAIL  it did not quit"; exit 1; fi
echo "ALL PASS"
