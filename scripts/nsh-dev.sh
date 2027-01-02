#!/usr/bin/env bash
# `nsh run` with an app ID of its own, so it opens beside an installed renCal
# instead of focusing it. Extra arguments go to `nsh run`.
set -euo pipefail
cd "$(dirname "$0")/../app"

# nsh only reads the ID from nsh.json, so this process sees a copy of the file
# with another one. Restart to pick up edits to nsh.json. macOS needs none of this.
run=()
if [[ "$(uname -s)" == Linux ]]; then
  if bwrap --dev-bind / / true 2>/dev/null; then
    mkdir -p .nsh
    # Renamed into place: another run may have the old copy mounted.
    config="$(mktemp .nsh/dev-config.XXXXXX)"
    jq '.id += ".dev"' nsh.json > "$config"
    mv "$config" .nsh/dev-config.json
    run=(bwrap --dev-bind / / --bind "$PWD/.nsh/dev-config.json" "$PWD/nsh.json" --)
  else
    echo "bubblewrap isn't available: quit any installed renCal first, or this run only focuses it." >&2
  fi
fi
exec ${run[@]+"${run[@]}"} nsh run . "$@"
