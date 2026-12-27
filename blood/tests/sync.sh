#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work" XDG_CONFIG_HOME="$work/config" TZ=Etc/UTC
export RENCAL_TEST_REMOTE="$work/remote" PATH="$PWD/blood/tests:$PATH"
bin=target/rencal-blood/renCal
root="$work/calendars"
mkdir -p "$root" "$RENCAL_TEST_REMOTE"
printf '["Fixture"]\n["1"]\n' | "$bin" --account ren-fixture "$root" | grep -q 'Connected 1 calendars'
folder="$root/office-hours"
cat > "$folder/test.ics" <<ICS
BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:1@test
DTSTAMP:20260101T000000Z
DTSTART:$(date +%Y%m%d)T130000Z
SUMMARY:Hello
END:VEVENT
END:VCALENDAR
ICS
sed 's/1@test/2@test/;s/Hello/Remote/' "$folder/test.ics" >"$RENCAL_TEST_REMOTE/test.ics"
review=$("$bin" --preview "$root")
grep -q '↓ 1   ↑ 1' <<< "$review"
test ! -e "$RENCAL_TEST_REMOTE/pushed.ics"
sed -i 's/Hello/Updated/' "$folder/test.ics"
if "$bin" --apply="${review%%$'\n'*}" "$root" 2>"$work/changed"; then exit 1; fi
grep -q 'changed after preview' "$work/changed"
test ! -e "$RENCAL_TEST_REMOTE/pushed.ics"
review=$("$bin" --preview "$root")
"$bin" --apply="${review%%$'\n'*}" "$root" | grep -q '2 changes applied'
grep -q 'SUMMARY:Updated' "$RENCAL_TEST_REMOTE/pushed.ics"
grep -q 'SUMMARY:Remote' "$folder"/*.ics
"$bin" --preview "$root" | grep -q '↓ 0   ↑ 0'
echo 'Passed provider setup, stale preview rejection, pull, push and clean preview.'
