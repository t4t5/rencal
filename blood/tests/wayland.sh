#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ $# == 0 ]]; then
    exec bash blood/demo.sh dbus-run-session -- bash blood/tests/wayland.sh
fi

# Use a private runtime directory and socket. Never send keys to the user's seat.
root=${RENCAL_BLOOD_DEMO:?Run this test without arguments}
[[ $root == "$1" && $XDG_CONFIG_HOME == "$root/.config" ]]
export HOME="$root" XDG_RUNTIME_DIR="$root/.runtime"
export GDK_BACKEND=wayland GSK_RENDERER=cairo GTK_A11Y=none
export WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman
unset DISPLAY SWAYSOCK WAYLAND_DISPLAY
out=target/rencal-blood/screenshots
mkdir -p "$out"
mkdir -m 700 "$XDG_RUNTIME_DIR"
printf 'xwayland disable\noutput * mode 1440x900\ndefault_border none\n' >"$root/.sway"
sway -c "$root/.sway" >"$out/sway.log" 2>&1 &
compositor=$!
trap 'kill "$compositor" 2>/dev/null || true' EXIT
for _ in {1..80}; do
    kill -0 "$compositor"
    SWAYSOCK=$(find "$XDG_RUNTIME_DIR" -name 'sway-ipc*' -type s -print -quit)
    WAYLAND_DISPLAY=$(find "$XDG_RUNTIME_DIR" -name 'wayland-*' -type s -printf '%f' -quit)
    if [[ -n $SWAYSOCK && -n $WAYLAND_DISPLAY ]]; then break; fi
    sleep .1
done
[[ -n $SWAYSOCK && -n $WAYLAND_DISPLAY ]]
export SWAYSOCK WAYLAND_DISPLAY
mako >"$out/mako.log" 2>&1 &
cat > "$root/Personal/notice.ics" <<ICS
BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:notice@test
DTSTAMP:20260101T000000Z
DTSTART:$(date -u +%Y%m%dT%H%M%SZ)
SUMMARY:Wayland reminder
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:PT0S
DESCRIPTION:Test
END:VALARM
END:VEVENT
END:VCALENDAR
ICS
target/rencal-blood/renCal --root "$root" >"$out/wayland.log" 2>&1 &
app=$!
for _ in {1..60}; do
    kill -0 "$app"
    if makoctl list 2>/dev/null | grep -q 'Wayland reminder'; then break; fi
    sleep .25
done
makoctl list | grep -q 'Wayland reminder'
grim "$out/wayland-reminder.png"
makoctl dismiss
swaymsg -t get_tree | jq -e '.. | objects | select(.focused and .app_id=="org.rencal.Blood")' >/dev/null
wtype -s 300 -k w -s 700 -k c -s 600 -d 45 'Walk tomorrow at 11am' -s 200 -k Return -s 600 -M ctrl -k s -m ctrl -s 1000
grep -qr 'SUMMARY:Walk' "$root/Personal"
grim "$out/wayland-week.png"
swaymsg '[app_id="org.rencal.Blood"] kill' >/dev/null
wait "$app"
echo "Passed Wayland launch, keyboard entry and desktop reminder."
