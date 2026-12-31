#!/usr/bin/env bash
# Use the same mock calendars for headless tests, demos and screenshots. Keep
# HOME and the toolchain caches in place so Cargo can reuse its build.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
mode="${1:?expected test, test-ts, test-rust, test-native, run, setup or start}"
shift
source "$repo/scripts/local-jobs.sh"
base="${RENCAL_SANDBOX_DIR:-${XDG_RUNTIME_DIR:-/tmp}/rencal-sandbox-$UID}"
case "$mode" in
  test|test-ts|test-rust|test-native) dir="$(mktemp -d /tmp/rencal-test.XXXXXXXX)"; trap 'rm -rf "$dir"' EXIT ;;
  run) dir="$base/run" ;;
  setup|start) dir="${RENCAL_SHOTS_DIR:?missing screenshot directory}" ;;
  *) exit 2 ;;
esac
umask 077
mkdir -p "$dir"/{xdg/caldir,xdg/rencal,data,state,run}
dir="$(cd "$dir" && pwd)"
export RENCAL_MOCK_ROOT="$dir"
export XDG_CONFIG_HOME="$dir/xdg" XDG_DATA_HOME="$dir/data" XDG_STATE_HOME="$dir/state"

if [[ "$mode" != start ]]; then
  printf 'calendar_dir = "%s"\ntime_format = "24h"\ndefault_reminders = []\n' "$dir/caldir" > "$dir/xdg/caldir/config.toml"
  cat > "$dir/xdg/rencal/config.toml" <<'EOF'
notifications_enabled = false
auto_sync_enabled = false
first_day_of_week = "monday"

[theme]
mode = "single"
single = "ren"
light = "ren-light"
dark = "ren"
EOF
  echo 'plugins = []' > "$dir/xdg/rencal/plugins.toml"
  week=""
  if [[ "$mode" == test* ]]; then
    week=2026-11-02
  elif [[ "$mode" == setup && -n "${1:-}" ]]; then
    week="$1"
  fi
  python3 -I "$repo/scripts/mock-caldir.py" ${week:+"$week"}
fi

cd "$repo/app"
case "$mode" in
  setup) exit 0 ;;
  test|test-ts|test-rust|test-native)
    export XDG_RUNTIME_DIR="$dir/run"
    unset DBUS_SESSION_BUS_ADDRESS
    if [[ "$mode" == test-rust ]]; then
      # CI builds the whole workspace once. For focused local runs, keep the
      # app's cached dependency features instead of unifying them with the tools'.
      case "${2:-rencal-native}" in
        rencal-native) cargo_args=(--lib) ;;
        rencal) cargo_args=(--bin rencal) ;;
        workspace) cargo_args=(--workspace --no-fail-fast) ;;
        *) cargo_args=(-p "$2") ;;
      esac
      # Omit debug symbols from the large test executable, keeping debug
      # assertions and the normal dependency cache.
      cargo test --locked --manifest-path native/Cargo.toml "${cargo_args[@]}" \
        --config 'profile.test.package.rencal-native.debug=0' \
        --config 'profile.test.package.rencal-native.strip="debuginfo"' -- "${1:-}"
      exit 0
    fi
    if [[ "$mode" == test-native ]]; then
      # On this machine's own host (AppKit, GTK), with its real input: what a
      # headless run can't see, like presses on native fields in a panel.
      case "$(uname -s)" in
        Darwin) target=macos ;;
        Linux) target=linux ;;
        *) echo "test-native: no host for $(uname -s)" >&2; exit 2 ;;
      esac
      # Only the files with such tests: a real host loads every file it's
      # given, and the plain unit tests can't load there.
      status=0
      while IFS= read -r file; do
        nsh test "$file" --target "$target" --filter "${1:-native:}" || status=1
      done < <(grep -rlE --include='*.test.tsx' --exclude-dir=.nsh --exclude-dir=target \
        --exclude-dir=node_modules '\bnative\(' . | sort)
      exit "$status"
    fi
    if [[ "$mode" == test-ts ]]; then
      # NSH runs cargo test first when given the app directory. Pass the
      # files explicitly so CI can build the headless runner independently.
      files=()
      while IFS= read -r -d '' file; do
        [[ -f "$file" ]] && files+=("./$file")
      done < <(git ls-files -z --cached --others --exclude-standard -- '*.test.ts' '*.test.tsx')
      if (( ${#files[@]} == 0 )); then
        echo "No NSH test files found" >&2
        exit 1
      fi
    else
      # NSH tests the native crate. Its sibling crates have their own suites.
      cargo test --locked --manifest-path native/Cargo.toml --workspace --exclude rencal-native -- "${1:-}"
      files=(.)
    fi
    nsh test "${files[@]}" ${RENCAL_TEST_JOBS:+-j "$RENCAL_TEST_JOBS"} ${1:+--filter "$1"}
    ;;
  run|start)
    test -f "$dir/xdg/caldir/config.toml"
    for name in fontconfig gtk-4.0; do
      if [[ -e "$HOME/.config/$name" ]]; then
        ln -sfn "$HOME/.config/$name" "$dir/xdg/$name"
      fi
    done
    exec nsh run .
    ;;
esac
