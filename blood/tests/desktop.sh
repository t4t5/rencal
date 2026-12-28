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
xdotool type --delay 12 'Coffee with Ada tomorrow at 1pm'
shot compose
key Return
coffee=$(grep -rl 'SUMMARY:Coffee with Ada' "$root/personal")
grep -q 'DTSTART.*T130000' "$coffee"
key slash
xdotool type 'Coffee with Ada'
shot search
key Return
shot editor
# Opening is safe for single-key commands. Tab places the caret at the end.
key z
key Tab
xdotool type ' edited'
key Escape
grep -q 'SUMMARY:Coffee with Ada edited' "$coffee"
key slash
xdotool type 'Coffee with Ada'
sleep .2
key Return
key Tab
key ctrl+a
xdotool type 'Coffee with Grace'
xdotool mousemove 920 350 click 1 sleep .4
grep -q 'SUMMARY:Coffee with Grace' "$coffee"

# Search jumps to the event and focuses no field in the popover.
key slash
xdotool type 'Grace'
sleep .2
key Return
key ctrl+Delete
test -f "$coffee"
key ctrl+Delete
test ! -f "$coffee"

# The day starts at 08:00 away from today. Move the whole event, then
# resize both edges and verify that all three changes reached the file.
key c
xdotool type 'Hour check 2030-06-12 at 11am'
key Return
key d
sleep .35
hour=$(grep -rl 'SUMMARY:Hour check' "$root/personal")
drag() { xdotool mousemove 550 "$1" mousedown 1 sleep .12 mousemove 550 "$2" sleep .15 mouseup 1 sleep .35; }
drag 273 321
grep -q 'DTSTART.*T120000' "$hour"
drag 342 386
grep -q 'DTEND.*T140000' "$hour"
drag 301 325
grep -q 'DTSTART.*T123000' "$hour"
key t
key m
key a
xdotool type 'Planning with colleagues'
for _ in {1..9}; do key Tab; done
xdotool type 'maya'
shot contacts
key Down
key Up
key Return
key ctrl+s
people=$(grep -rl 'SUMMARY:Planning with colleagues' "$root/personal")
grep -qi '^ATTENDEE:mailto:maya@northwind.io' "$people"

key c
xdotool type 'Weekly review every friday at 1pm'
key Return
key slash
xdotool type 'Weekly review'
sleep .25
key Return
key Tab
xdotool type ' once'
key Escape
shot occurrence
key Return
once=$(grep -rl 'SUMMARY:Weekly review once' "$root/personal")
grep -q '^RECURRENCE-ID' "$once"
grep -qr '^RRULE:FREQ=WEEKLY' "$root/personal"
key t
key m

# A right click opens the day menu. Cancel without creating anything.
key t
xdotool mousemove 360 350 click 3
shot context
key Escape
xdotool mousemove 360 350 mousedown 1 sleep .12 mousemove 650 350 sleep .15 mouseup 1
sleep .3
xdotool type 'Three days away'
key ctrl+s
away=$(grep -rl 'SUMMARY:Three days away' "$root/personal")
python3 - "$away" <<'PY'
from datetime import datetime
from pathlib import Path
import sys
dates = {line.split(";")[0]: datetime.strptime(line.split(":")[-1], "%Y%m%d") for line in Path(sys.argv[1]).read_text().splitlines() if ";VALUE=DATE:" in line}
assert (dates["DTEND"]-dates["DTSTART"]).days == 3, dates
PY

# Choose Week through the view menu. Set a second clock and exercise
# single-click selection vs double-click creation on the same column.
xdotool mousemove 1200 28 click 1 sleep .3 mousemove 1210 106 click 1
sleep .3
xdotool mousemove 320 72 click 1 sleep .3
xdotool type 'New York'
key Return
xdotool mousemove 850 20
shot zones
xdotool mousemove 580 370 click 1 sleep .4
xdotool mousemove 580 370 click --repeat 2 --delay 80 1 sleep .25
xdotool type 'Timed session'
key Return
session=$(grep -rl 'SUMMARY:Timed session' "$root/personal")
grep -Eq '^DTSTART.*T[0-9]{2}0000' "$session"
key slash
xdotool type 'Timed session'
sleep .2
key Return
key Escape
key Escape
key Tab
key shift+Tab
key shift+d
sleep .2
key ctrl+a
xdotool type 'Duplicate by keyboard'
key Return
grep -qr 'SUMMARY:Duplicate by keyboard' "$root/personal"

key ctrl+k
xdotool type 'theme'
sleep .2
key Return
xdotool type 'ren light'
sleep .2
key Return
key m
shot light
key ctrl+k
xdotool type 'setting'
sleep .2
key Return
await_window Settings
xdotool mousemove 80 187 click 1
shot themes
# Rebind the first row (Add event) and check it reaches the same editor.
xdotool mousemove 72 230 click 1 sleep .25 mousemove 658 127 click 1
key z
shot shortcuts
key Escape
xdotool windowfocus "$(xdotool search --onlyvisible --name '^renCal$' | head -1)"
key z
xdotool type 'Custom key'
key Return
grep -qr 'SUMMARY:Custom key' "$root/personal"
main=$(xdotool getwindowfocus)
xdotool windowsize "$main" 530 760
shot narrow
xdotool windowsize "$main" 1320 850
sleep .2
key s
shot sync
key Escape
key ctrl+q
wait "$pid"
pid=
if grep -Ei 'critical|warning|trap|failed' "$log"; then exit 1; fi
echo 'Passed GTK views, inline draft, search, editor, deletion, drag, time zones, keyboard duplication, themes, settings and resizing.'
