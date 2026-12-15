#!/bin/bash
# Builds "CoreCAM.app" on this Mac. Run it again any time to rebuild after an update.
set -euo pipefail
cd "$(dirname "$0")"

echo ""
echo "  CoreCAM – macOS build"
echo "  --------------------------"

if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo ""
  echo "  Apple's free Command Line Tools are needed to build the app."
  echo "  An installer window will open now. When it has finished,"
  echo "  double-click 'Build CoreCAM' again."
  xcode-select --install >/dev/null 2>&1 || true
  echo ""
  read -r -p "  Press Return to close this window. " _
  exit 1
fi

BUILD="build"
APP="$BUILD/CoreCAM.app"
mkdir -p "$BUILD"
rm -rf "$APP" "$BUILD"/CoreCAM-*

echo "  Compiling…"
BUILT=()
for ARCH in arm64 x86_64; do
  if xcrun swiftc -O -swift-version 5 -parse-as-library \
       -target "$ARCH-apple-macos12.0" \
       src/CoreCAM.swift -o "$BUILD/CoreCAM-$ARCH" 2> "$BUILD/compile-$ARCH.log"; then
    BUILT+=("$BUILD/CoreCAM-$ARCH")
    echo "    ✓ $ARCH"
  else
    echo "    – $ARCH skipped (see $BUILD/compile-$ARCH.log)"
  fi
done

if [ ${#BUILT[@]} -eq 0 ]; then
  echo ""
  echo "  The build failed. The error is in build/compile-arm64.log:"
  echo ""
  head -n 30 "$BUILD/compile-arm64.log" || true
  read -r -p "  Press Return to close this window. " _
  exit 1
fi

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
lipo -create "${BUILT[@]}" -output "$APP/Contents/MacOS/CoreCAM"
rm -f "$BUILD"/CoreCAM-*
cp Info.plist "$APP/Contents/Info.plist"
cp Resources/index.html Resources/AppIcon.icns "Resources/CoreCAM Guide.pdf" "$APP/Contents/Resources/"
printf 'APPL????' > "$APP/Contents/PkgInfo"

echo "  Signing for this Mac…"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1

echo ""
echo "  Built: $(pwd)/$APP"
echo ""
read -r -p "  Install it in your Applications folder? [Y/n] " ANSWER
if [[ ! "$ANSWER" =~ ^[Nn] ]]; then
  if rm -rf "/Applications/CoreCAM.app" 2>/dev/null && cp -R "$APP" /Applications/; then
    echo "  Installed in Applications."
    open "/Applications/CoreCAM.app"
  else
    echo "  Could not write to /Applications. Drag the app from the build folder instead."
    open "$BUILD"
  fi
else
  open "$BUILD"
fi
echo ""
echo "  Done. You can close this window."
