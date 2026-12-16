#!/usr/bin/env bash
# Check the actual Linux packages, not the intermediate AppDir. An optional bundle
# directory lets release CI check downloaded artifacts using the same test.
# RPM extraction requires bsdtar (libarchive-tools on Debian/Ubuntu).
# Pass --nsh after the directory to include the portable archive and NSH CLI.
set -euo pipefail
shopt -s nullglob

cd "$(dirname "$0")/.."
bundle="$(realpath "${1:-src-tauri/target/release/bundle}")"
appimages=("$bundle"/appimage/*.AppImage)
debs=("$bundle"/deb/*.deb)
rpms=("$bundle"/rpm/*.rpm)
if [[ ${#appimages[@]} -ne 1 || ${#debs[@]} -ne 1 || ${#rpms[@]} -ne 1 ]]; then
  echo "Expected exactly one AppImage, one deb, and one RPM in $bundle/{appimage,deb,rpm}." >&2
  exit 1
fi
if ! command -v bsdtar >/dev/null 2>&1; then
  echo "RPM extraction requires bsdtar (install libarchive-tools on Debian/Ubuntu)." >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/appimage" "$work/deb" "$work/rpm"
# Extraction does not require FUSE or a desktop session.
(cd "$work/appimage" && "${appimages[0]}" --appimage-extract >/dev/null)
data_archive="$(ar t "${debs[0]}" | grep -E '^data\.tar(\.(gz|xz|zst|bz2))?$')"
ar p "${debs[0]}" "$data_archive" > "$work/$data_archive"
tar -xf "$work/$data_archive" -C "$work/deb"
bsdtar -xf "${rpms[0]}" -C "$work/rpm"

backend=src-tauri
image="$work/appimage/squashfs-root"
dirs=("$work/deb/usr/lib/renCal" "$work/rpm/usr/lib/renCal")
if [[ ${2:-} == --nsh ]]; then
  backend=app/native
  version="$(jq -er .version app/nsh.json)"
  jq '{id, version, name, build} + .updater' app/nsh.json > "$work/expected-updater.json"
  tar -xzf "$bundle/update/renCal-$version-linux-$(uname -m).tar.gz" -C "$work"
  for root in "$work/deb" "$work/rpm" "$image"; do
    desktop="$root/usr/share/applications/renCal.desktop"
    desktop-file-validate "$desktop"
    cmp app/linux/renCal.desktop "$desktop"
    [[ "$(readlink "$root/usr/bin/rencal")" == ../lib/renCal/rencal ]]
    "$root/usr/bin/rencal" skill show >/dev/null
    if [[ "$root" != "$image" ]]; then
      test -x "$root/usr/bin/rencal-notifierd"
      cmp app/native/crates/notifierd/rencal-notifierd.service "$root/usr/lib/systemd/user/rencal-notifierd.service"
    fi
  done
  "$image/AppRun" skill show >/dev/null
  dirs+=("$image/usr/lib/renCal" "$work/renCal")
  for dir in "${dirs[@]}"; do
    test -x "$dir/renCal"
    test -x "$dir/rencal"
    test -s "$dir/nsh/bundle.nshc"
    test -s "$dir/icons/128x128.png"
    jq -e --arg v "$version" '.id == "org.ren.rencal" and .version == $v' "$dir/nsh/app.json" >/dev/null
    jq -e --slurpfile expected "$work/expected-updater.json" '. == $expected[0]' "$dir/nsh/assets/nsh-updater.json" >/dev/null
  done
else
  # Tauri's linuxdeploy rewrites providers left in usr/lib.
  if [[ -e "$image/usr/lib/renCal/providers" ]]; then
    echo "AppImage still ships providers under usr/lib/renCal/providers (linuxdeploy rewrites these)." >&2
    exit 1
  fi
  dirs+=("$image/usr/libexec/renCal")
fi

status=0
for provider in google icloud outlook caldav webcal; do
  name="caldir-provider-$provider"
  input="$backend/providers/$name"
  if [[ ! -s "$input" || ! -x "$input" ]]; then
    echo "Missing or empty input provider: $input (install real providers first)." >&2
    status=1
    continue
  fi
  for dir in "${dirs[@]}"; do
    copy="$dir/providers/$name"
    if ! cmp --silent "$input" "$copy"; then
      echo "Packaging modified or dropped $copy" >&2
      status=1
    fi
    if [[ ! -x "$copy" ]]; then
      echo "Provider is missing or not executable: $copy" >&2
      status=1
      continue
    fi
    if ! dynamic="$(readelf -dW "$copy")"; then
      echo "Could not read ELF metadata: $copy" >&2
      status=1
    elif grep -qE 'RPATH|RUNPATH' <<< "$dynamic"; then
      echo "Provider has an RPATH/RUNPATH: $copy" >&2
      status=1
    fi
    # Providers read RPC requests from stdin and ignore CLI flags like --help.
    # Close stdin so healthy providers exit instead of waiting for terminal input.
    # A corrupted musl static-PIE still dies before main().
    if ! timeout 10s "$copy" </dev/null >"$work/startup.log" 2>&1; then
      echo "Provider failed to start: $copy" >&2
      cat "$work/startup.log" >&2
      status=1
    fi
  done
done

if [[ $status -eq 0 ]]; then
  echo "All five providers are byte-identical, have no RPATH/RUNPATH, and start in every package."
fi
exit "$status"
