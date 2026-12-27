#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Always start a private X server, including on workstations with a display.
if [[ $# == 0 ]]; then
    export GSK_RENDERER=cairo GTK_A11Y=none GDK_BACKEND=x11
    exec xvfb-run -a -s '-screen 0 1440x960x24' bash blood/demo.sh bash blood/tests/desktop.sh
fi
root=${RENCAL_BLOOD_DEMO:?Run this test without arguments}
[[ $root == "$1" && $XDG_CONFIG_HOME == "$root/.config" ]]
out=target/rencal-blood/screenshots
mkdir -p "$out"
log="$out/desktop.log"
pid=
cleanup() {
    if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; fi
    cat "$log"
}
trap cleanup EXIT
target/rencal-blood/renCal --root "$root" >"$log" 2>&1 &
pid=$!
await_window() {
    echo "Checking $1"
    for _ in {1..80}; do
        kill -0 "$pid"
        if xdotool search --onlyvisible --name "^$1$" >/dev/null; then sleep .18; return; fi
        sleep .08
    done
    xdotool search --onlyvisible --name ".*" getwindowname %@ || true
    shot failed
    echo "Window did not appear: $1" >&2
    exit 1
}
key() { xdotool key --clearmodifiers "$@"; sleep .18; }
shot() { sleep .25; magick import -window root -crop 1320x850+0+0 "$out/$1.png"; }
await_window renCal
xdotool mousemove 850 25
for view in month week day year; do key "${view:0:1}"; shot "$view"; done
key m
key c
await_window "Compose event"
xdotool type --delay 4 'Coffee with Ada tomorrow at 1pm'
key Return
await_window "New event"
shot editor
key ctrl+s
grep -qr 'SUMMARY:Coffee with Ada' "$root"
coffee=$(grep -rl 'SUMMARY:Coffee with Ada' "$root/Personal")
grep -q 'DTSTART.*T130000' "$coffee"
xdotool windowfocus "$(xdotool search --onlyvisible --name '^renCal$' | head -1)"
key slash
await_window "Search events"
xdotool type 'Coffee'
sleep .2
key Return
await_window "Edit event"
key ctrl+a
xdotool type 'Coffee with Grace'
key ctrl+s
grep -qr 'SUMMARY:Coffee with Grace' "$root"
xdotool windowfocus "$(xdotool search --onlyvisible --name '^renCal$' | head -1)"
key slash
await_window "Search events"
xdotool type 'Coffee'
sleep .2
key Return
await_window "Edit event"
# Delete is the first button of the action row in an editing dialog.
dialog=$(xdotool search --onlyvisible --name '^Edit event$' | tail -1)
height=$(xdotool getwindowgeometry --shell "$dialog" | sed -n 's/^HEIGHT=//p')
xdotool mousemove --window "$dialog" 45 "$((height-32))" click 1 sleep .2 click 1
sleep .3
if grep -qr 'SUMMARY:Coffee with Grace' "$root"; then exit 1; fi
key t
xdotool mousemove 360 350 mousedown 1 sleep .12 mousemove 650 350 sleep .15 mouseup 1
await_window "New event"
xdotool type 'Three days away'
key ctrl+s
grep -qr 'SUMMARY:Three days away' "$root"
key ctrl+k
await_window "Commands"
xdotool type 'setting'
key Return
await_window Settings
key Escape
key s
await_window "Review calendar sync"
key Escape
key ctrl+q
wait "$pid"
pid=
if grep -Ei 'critical|warning|trap|failed' "$log"; then exit 1; fi
echo "Passed GTK views, editing, deletion, drag, commands, settings and sync dialog."
