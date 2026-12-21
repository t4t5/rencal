#!/usr/bin/env bash
# Install the portable app and its desktop files into a fresh prefix.
set -euo pipefail
prefix="${1:?expected install prefix}"
app="$prefix/lib/renCal"
icons=packaging/icons
mkdir -p "$app" "$prefix/bin"

# The CLI execs its sibling renCal. The runner looks beside itself for providers
# and the reminder icon. Keep this layout in the self-updating archive too.
cp -a target/linux/nsh/renCal/. "$app/"
strip -o "$app/rencal" target/release/rencal
ln -s ../lib/renCal/rencal "$prefix/bin/rencal"
install -Dm644 "$icons/128x128.png" "$app/icons/128x128.png"
install -Dm755 -t "$app/providers" native/providers/caldir-provider-{google,icloud,outlook,caldav,webcal}
share="$prefix/share"
install -Dm644 packaging/linux/renCal.desktop "$share/applications/renCal.desktop"
for size in 32x32 128x128 256x256; do
  install -Dm644 "$icons/$size.png" "$share/icons/hicolor/$size/apps/rencal.png"
done
install -Dm644 "$icons/linux.svg" "$share/icons/hicolor/scalable/apps/rencal.svg"
for theme in arcade papercraft; do
  install -Dm644 "$icons/omarchy/$theme/rencal.svg.tpl" "$share/omarchy-icons/$theme/rencal.svg.tpl"
done
install -Dm644 ../LICENSE "$share/licenses/rencal/LICENSE"
