#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../app/packaging/icons"

# NSH takes a PNG on both desktops. Linux also ships the scalable original.
for size in 32 128 256; do
  rsvg-convert -w "$size" -h "$size" linux.svg -o "${size}x${size}.png"
done
rsvg-convert -w 1024 -h 1024 mac.svg -o mac.png
