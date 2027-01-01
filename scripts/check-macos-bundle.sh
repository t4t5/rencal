#!/usr/bin/env bash
# Check the macOS packages app/packaging/macos/package.sh wrote: the .app inside the DMG
# and inside the update archive, as users get them.
#
# Usage: scripts/check-macos-bundle.sh [bundle_dir]   (default app/target/macos/bundle)
# SKIP_NOTARIZE=1 skips the Gatekeeper and stapling checks.
set -euo pipefail
shopt -s nullglob

cd "$(dirname "$0")/.."
bundle="$(realpath "${1:-app/target/macos/bundle}")"
version="$(jq -er .version app/nsh.json)"
min_macos="$(jq -er .macos.infoPlist.LSMinimumSystemVersion app/nsh.json)"
readonly team=32B4PT2579 id=org.ren.rencal

dmgs=("$bundle"/dmg/*.dmg)
archive="$bundle/update/renCal-$version-macos-aarch64.tar.gz"
if [[ ${#dmgs[@]} -ne 1 || "${dmgs[0]}" != */renCal_${version}_aarch64.dmg || ! -s "$archive" ]]; then
  echo "Expected renCal_${version}_aarch64.dmg and $(basename "$archive") in $bundle/{dmg,update}." >&2
  exit 1
fi

work="$(mktemp -d)"
mount="$work/mount"
cleanup() {
  [[ -d "$mount" ]] && hdiutil detach -quiet "$mount" || true
  rm -rf "$work"
}
trap cleanup EXIT

mkdir -p "$work/update" "$mount"
tar -xzf "$archive" -C "$work/update"
if [[ "$(ls "$work/update")" != renCal.app ]]; then
  echo "The update archive must hold only renCal.app at its top level." >&2
  exit 1
fi
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$mount" "${dmgs[0]}"
[[ "$(readlink "$mount/Applications")" == /Applications ]]

status=0
fail() {
  echo "$1" >&2
  status=1
}

# Signed by renCal's team with the hardened runtime, as notarization requires.
check_code() {
  local info
  info="$(codesign -dvv "$1" 2>&1)"
  grep -q "^TeamIdentifier=$team$" <<< "$info" || fail "Not signed by team $team: $1"
  grep -q "^Authority=Developer ID Application:" <<< "$info" || fail "Not signed with a Developer ID: $1"
  grep -Eq '^CodeDirectory .*flags=0x[0-9a-f]*\(.*runtime' <<< "$info" || fail "No hardened runtime: $1"
  grep -q "^Timestamp=" <<< "$info" || fail "No secure timestamp: $1"
}

for app in "$mount/renCal.app" "$work/update/renCal.app"; do
  plist="$app/Contents/Info.plist"
  [[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == "$id" ]] || fail "Wrong bundle id in $plist"
  [[ "$(plutil -extract CFBundleShortVersionString raw "$plist")" == "$version" ]] || fail "Wrong version in $plist"
  # Homebrew copies this into the cask's `depends_on macos:`.
  [[ "$(plutil -extract LSMinimumSystemVersion raw "$plist")" == "$min_macos" ]] || fail "Wrong minimum macOS in $plist"
  plutil -extract CFBundleURLTypes xml1 -o - "$plist" | grep -q '<string>rencal</string>' ||
    fail "rencal:// isn't registered in $plist"
  plutil -extract CFBundleDocumentTypes xml1 -o - "$plist" | grep -q '<string>ics</string>' ||
    fail ".ics files aren't registered in $plist"

  codesign --verify --deep --strict "$app" || fail "Signature doesn't verify: $app"
  check_code "$app"
  executable="$app/Contents/MacOS/$(plutil -extract CFBundleExecutable raw "$plist")"
  test -x "$executable" || fail "Missing executable: $executable"

  for provider in google icloud outlook caldav webcal; do
    copy="$app/Contents/MacOS/providers/caldir-provider-$provider"
    if [[ ! -x "$copy" ]]; then
      fail "Provider is missing or not executable: $copy"
      continue
    fi
    check_code "$copy"
    # Providers read RPC requests from stdin: with it closed, a healthy one exits.
    "$copy" </dev/null >"$work/startup.log" 2>&1 &
    pid=$!
    for _ in $(seq 100); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.1
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid"
      fail "Provider didn't exit with stdin closed: $copy"
    elif ! wait "$pid"; then
      fail "Provider failed to start: $copy"
      cat "$work/startup.log" >&2
    fi
  done

  if [[ "${SKIP_NOTARIZE:-}" != 1 ]]; then
    xcrun stapler validate -q "$app" || fail "No stapled notarization ticket: $app"
    spctl --assess --type execute "$app" || fail "Gatekeeper rejects $app"
  fi
done

if [[ "${SKIP_NOTARIZE:-}" != 1 ]]; then
  xcrun stapler validate -q "${dmgs[0]}" || fail "No stapled notarization ticket: ${dmgs[0]}"
  spctl --assess --type open --context context:primary-signature "${dmgs[0]}" || fail "Gatekeeper rejects ${dmgs[0]}"
fi

if [[ $status -eq 0 ]]; then
  echo "The DMG and the update archive each hold a signed renCal $version with all five providers."
fi
exit "$status"
