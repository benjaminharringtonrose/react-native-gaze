#!/bin/sh
# Builds the example app (Release) and installs it on a connected iPhone.
#   yarn ios:device
# Settings, from the environment or scripts/device.env (git-ignored; copy
# scripts/device.env.example):
#   RNGAZE_DEVICE     the iPhone's UDID (xcrun devicectl list devices, then
#                     xcrun devicectl device info details --device <name>)
#   RNGAZE_TEAM       your Apple development team ID
#   RNGAZE_BUNDLE_ID  a bundle ID your team can sign (default: the project's)
set -eu
cd "$(dirname "$0")/.."
[ -f scripts/device.env ] && . scripts/device.env
: "${RNGAZE_DEVICE:?set RNGAZE_DEVICE (see scripts/ios-device.sh)}"
: "${RNGAZE_TEAM:?set RNGAZE_TEAM (see scripts/ios-device.sh)}"
cd example/ios
LOG="$(mktemp)"
echo "Building (Release) for $RNGAZE_DEVICE; log: $LOG"
if ! xcodebuild -project GazeExample.xcodeproj -scheme GazeExample \
    -configuration Release -destination "id=$RNGAZE_DEVICE" \
    -derivedDataPath build/dd ${RNGAZE_BUNDLE_ID:+PRODUCT_BUNDLE_IDENTIFIER=$RNGAZE_BUNDLE_ID} \
    DEVELOPMENT_TEAM="$RNGAZE_TEAM" CODE_SIGN_STYLE=Automatic \
    -allowProvisioningUpdates build >"$LOG" 2>&1; then
  grep -E "error:" "$LOG" | sort -u | head -20 >&2
  echo "Build failed; full log: $LOG" >&2
  exit 1
fi
echo "Installing"
xcrun devicectl device install app --device "$RNGAZE_DEVICE" \
  build/dd/Build/Products/Release-iphoneos/GazeExample.app | grep -i "installed" || true
rm -f "$LOG"
