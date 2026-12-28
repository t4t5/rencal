#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
# Keep the same five calendars, colors, guests and meetings as the NSH demo.
RENCAL_MOCK_ROOT="$sandbox" python3 -I scripts/mock-caldir.py
root="$sandbox/caldir"
export XDG_CONFIG_HOME="$root/.config" CALDIR_PROVIDER_STORAGE_DIR="$root/.providers"
export RENCAL_BLOOD_DEMO="$root"
mkdir -p "$XDG_CONFIG_HOME/caldir" "$CALDIR_PROVIDER_STORAGE_DIR"
printf 'calendar_dir = "%s"\ndefault_calendar = "personal"\ntime_format = "24h"\n' "$root" > "$XDG_CONFIG_HOME/caldir/config.toml"
export XDG_DATA_DIRS="$PWD/target/rencal-blood/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
if [[ $# -gt 0 ]]; then "$@" "$root"; else target/rencal-blood/renCal --root "$root"; fi
