#!/usr/bin/env bash
# Check the extracted release ZIP with the same LLVM tools used to build it.
set -euo pipefail
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
unzip -q "$1" -d "$work"
app="$work/renCal"

test ! -e "$app/Demo.cmd"
test ! -e "$app/sample"
test -s "$app/nsh/bundle.nshc"
test -s "$app/nsh/assets/fonts/GeistMono-Regular.ttf"
test -s "$app/nsh/icon.ico"
jq -e --slurpfile config nsh.json '
  . == ($config[0] | {name, id, version, window, appearance, singleInstance, schemes, fileTypes})
' "$app/nsh/app.json" >/dev/null
jq -e --slurpfile config nsh.json '
  . == ($config[0] | {id, version, name, build} + .updater)
' "$app/nsh/assets/nsh-updater.json" >/dev/null

check_exe() {
  local headers
  headers="$(llvm-readobj --file-headers --coff-imports "$1")"
  if ! grep -q IMAGE_FILE_MACHINE_AMD64 <<< "$headers" || ! grep -q IMAGE_SUBSYSTEM_WINDOWS_GUI <<< "$headers"; then
    echo "Expected an x64 executable without a console: $1" >&2
    exit 1
  fi
  if grep -Ei 'Name: (vcruntime|msvcp[0-9]|lib(unwind|winpthread|gcc|stdc\+\+|c\+\+)).*\.dll' <<< "$headers"; then
    echo "$1 depends on an unbundled compiler runtime." >&2
    exit 1
  fi
}

check_exe "$app/renCal.exe"
for provider in google icloud outlook caldav webcal; do
  name="caldir-provider-$provider.exe"
  cmp "$2/$name" "$app/providers/$name"
  check_exe "$app/providers/$name"
done
