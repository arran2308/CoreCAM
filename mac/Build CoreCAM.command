#!/bin/bash
# Makes CoreCAM.app for Apple silicon and Intel Macs, and offers to install it.
#   --quiet   build only, and ask nothing
set -euo pipefail
cd "$(dirname "$0")"
quiet=${1:-}
app="build/CoreCAM.app"

pause() { [ -n "$quiet" ] || read -r -p "$1" answer; }

echo
echo "  Building CoreCAM"
if ! xcrun --find swiftc >/dev/null 2>&1; then
  xcode-select --install >/dev/null 2>&1 || true
  echo "  Apple's free Command Line Tools are needed. Install them from the window that has opened,"
  echo "  then double-click Build CoreCAM again."
  pause "  Press Return to close this window. "
  exit 1
fi

rm -rf build
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
parts=()
for cpu in arm64 x86_64; do
  if xcrun swiftc -O -swift-version 5 -parse-as-library -target "$cpu-apple-macos12.0" src/*.swift -o "build/$cpu" 2>"build/$cpu.log"; then
    parts+=("build/$cpu")
  fi
done
if [ ${#parts[@]} -eq 0 ]; then
  echo "  It could not be built. The reason is:"
  grep -h "error" build/*.log | head -20 || true
  pause "  Press Return to close this window. "
  exit 1
fi

lipo -create "${parts[@]}" -output "$app/Contents/MacOS/CoreCAM"
cp Info.plist "$app/Contents/"
cp Resources/* "$app/Contents/Resources/"
printf 'APPL????' > "$app/Contents/PkgInfo"
codesign --force --sign - "$app" 2>/dev/null
echo "  Built $PWD/$app"
[ -n "$quiet" ] && exit 0

pause "  Put it in Applications? [Y/n] "
if [[ $answer =~ ^[Nn] ]]; then
  open build
elif rm -rf /Applications/CoreCAM.app 2>/dev/null && cp -R "$app" /Applications/; then
  echo "  Installed."
  open /Applications/CoreCAM.app
else
  echo "  This account can't change Applications. Drag CoreCAM from the build folder instead."
  open build
fi
