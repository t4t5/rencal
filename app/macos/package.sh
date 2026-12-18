#!/usr/bin/env bash
# Build, sign and notarize renCal for macOS: the .app, the DMG that the website
# and the Homebrew cask download, and the update archive that both updaters
# install (scripts/write-update-manifests.sh).
#
# Needs APPLE_SIGNING_IDENTITY ("Developer ID Application: …") and, to notarize,
# either NOTARY_PROFILE (a `xcrun notarytool store-credentials` profile) or
# APPLE_ID, APPLE_PASSWORD (an app-specific password) and APPLE_TEAM_ID.
# SKIP_NOTARIZE=1 builds and signs without notarizing, for local testing only.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s):$(uname -m)" != Darwin:arm64 ]]; then
  echo "Build on Apple silicon." >&2
  exit 1
fi
: "${APPLE_SIGNING_IDENTITY:?Set APPLE_SIGNING_IDENTITY to the Developer ID Application identity.}"

notary_args=()
if [[ -n "${NOTARY_PROFILE:-}" ]]; then
  notary_args=(--keychain-profile "$NOTARY_PROFILE")
elif [[ -n "${APPLE_ID:-}" ]]; then
  : "${APPLE_PASSWORD:?Set APPLE_PASSWORD to an app-specific password for APPLE_ID.}"
  : "${APPLE_TEAM_ID:?Set APPLE_TEAM_ID.}"
  notary_args=(--apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID")
elif [[ "${SKIP_NOTARIZE:-}" != 1 ]]; then
  echo "Set NOTARY_PROFILE, or APPLE_ID, APPLE_PASSWORD and APPLE_TEAM_ID, to notarize (SKIP_NOTARIZE=1 to skip)." >&2
  exit 1
fi

version="$(jq -er .version nsh.json)"
build="$PWD/target/macos"
out="$build/bundle"
icons=../src-tauri/icons

../scripts/install-caldir-providers.sh app/native
if [[ "$(<native/providers/.caldir-version)" != "v"*' aarch64-apple-darwin' ]]; then
  echo "Release builds require the pinned macOS providers in app/native/providers." >&2
  exit 1
fi

# The Tauri icon set holds the macOS icon at 1024px, with its rounded backdrop.
rm -rf "$build/icon.iconset"
mkdir -p "$build"
iconutil -c iconset "$icons/icon.icns" -o "$build/icon.iconset"

rm -rf "$build/nsh"
nsh package --target macos -v --arch arm64 --sign "$APPLE_SIGNING_IDENTITY" \
  --icon "$build/icon.iconset/icon_512x512@2x.png" --out "$build/nsh"

work="$(mktemp -d "$build/stage.XXXXXX")"
trap 'rm -rf "$work"' EXIT
app="$work/renCal.app"
ditto "$build/nsh/renCal.app" "$app"

sign() {
  codesign --force --sign "$APPLE_SIGNING_IDENTITY" --timestamp --options runtime "$@"
}

notarize() {
  if [[ "${SKIP_NOTARIZE:-}" == 1 ]]; then
    echo "Skipping notarization of $(basename "$1")." >&2
    return
  fi
  local submission="$1"
  if [[ "$submission" == *.app ]]; then
    submission="$work/notarize.zip"
    ditto -c -k --keepParent "$1" "$submission"
  fi
  xcrun notarytool submit "$submission" "${notary_args[@]}" --wait --timeout 30m
  xcrun stapler staple "$1"
}

# The backend runs providers from beside its executable (bundled_providers_dir).
# No other files go there: Contents/MacOS holds only signed code. The `rencal`
# CLI isn't shipped: on a case-insensitive volume it would be the runner `renCal`.
providers="$app/Contents/MacOS/providers"
mkdir -p "$providers"
for provider in google icloud outlook caldav webcal; do
  install -m755 "native/providers/caldir-provider-$provider" "$providers/"
  sign "$providers/caldir-provider-$provider"
done
# Sealing the app again keeps the entitlements nsh signed it with.
sign --preserve-metadata=entitlements,requirements,flags "$app"
codesign --verify --deep --strict --verbose=2 "$app"

notarize "$app"

mkdir -p "$work/bundle"/{macos,dmg,update}
bundle="$work/bundle"
ditto "$app" "$bundle/macos/renCal.app"

# What the old Tauri updater and the NSH updater install: one top-level renCal.app.
COPYFILE_DISABLE=1 tar -C "$work" --no-xattrs -czf "$bundle/update/renCal-$version-macos-aarch64.tar.gz" renCal.app

# The DMG keeps Tauri's name, which the download page and the Homebrew cask expect.
dmg="$bundle/dmg/renCal_${version}_aarch64.dmg"
mkdir "$work/dmg"
ditto "$app" "$work/dmg/renCal.app"
ln -s /Applications "$work/dmg/Applications"
hdiutil create -volname renCal -srcfolder "$work/dmg" -fs HFS+ -format UDZO -ov "$dmg"
codesign --force --sign "$APPLE_SIGNING_IDENTITY" --timestamp "$dmg"
notarize "$dmg"

../scripts/check-macos-bundle.sh "$bundle"
rm -rf "$out"
mv "$bundle" "$out"
echo "macOS packages are in $out"
