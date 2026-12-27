#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v blood >/dev/null; then
    export NIX_CONFIG="${NIX_CONFIG:-}
extra-experimental-features = nix-command flakes"
    case "${1:-}" in
        demo|build|test) exec nix-shell blood/shell.nix --run "bash blood/run.sh $1" ;;
        *) exit 2 ;;
    esac
fi
case "$1" in
    demo) blood/build.sh; exec blood/demo.sh ;;
    build) blood/build.sh --release ;;
    test)
        blood/build.sh
        (
            export BLOOD_GTK_CC=${BLOOD_CC:-clang} BLOOD_CC="$PWD/blood/gtk/cc.sh"
            cd target/rencal-blood
            blood lint
            blood test --engine native -k 'embedded TZif fallback'
            TZ=Europe/Stockholm blood test --engine native -k renCal
        )
        blood/tests/sync.sh
        blood/tests/desktop.sh
        ;;
    *) exit 2 ;;
esac
