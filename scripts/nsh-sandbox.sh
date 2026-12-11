#!/usr/bin/env bash
# Run an nsh command in app/ against a generated mock caldir, never the real one.
#
#   scripts/nsh-sandbox.sh test . [--filter NAME]   headless tests, on the week they pin
#   scripts/nsh-sandbox.sh run .                    the app, on this week's mock data
#
# Only the XDG config, data and state dirs move. HOME, ~/.cargo and ~/.cache/nsh
# stay put: moving them changes every crate's fingerprint and forces a full rebuild.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mode="${1:?usage: nsh-sandbox.sh <nsh subcommand> [args...]}"
dir="${RENCAL_SANDBOX_DIR:-${XDG_RUNTIME_DIR:-/tmp}/rencal-sandbox}/$mode"

# Regenerated every run: the flow tests write to the mock, and leftovers break them.
week=()
[[ "$mode" == test ]] && week=(2026-11-02)
RENCAL_SHOTS_DIR="$dir" "$repo/.agents/skills/screenshots/scripts/shots.sh" setup "${week[@]}" >/dev/null

mkdir -p "$dir/data" "$dir/state"
export XDG_CONFIG_HOME="$dir/xdg" XDG_DATA_HOME="$dir/data" XDG_STATE_HOME="$dir/state"

if [[ "$mode" == test ]]; then
  # Headless needs no display: keep the tests off the real app's socket and notifications.
  mkdir -p -m 700 "$dir/run"
  export XDG_RUNTIME_DIR="$dir/run"
  unset DBUS_SESSION_BUS_ADDRESS
fi

cd "$repo/app"
exec nsh "$@"
