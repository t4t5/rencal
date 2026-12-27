#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export XDG_CONFIG_HOME="$root/.config" CALDIR_PROVIDER_STORAGE_DIR="$root/.providers"
export RENCAL_BLOOD_DEMO="$root"
mkdir -p "$XDG_CONFIG_HOME/caldir" "$CALDIR_PROVIDER_STORAGE_DIR"
printf 'calendar_dir = "%s"\ndefault_calendar = "Personal"\n' "$root" > "$XDG_CONFIG_HOME/caldir/config.toml"
export TZ=${TZ:-Etc/UTC}
export XDG_DATA_DIRS="$PWD/target/rencal-blood/share:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
python3 - "$root" <<'PY'
from datetime import date, datetime, time, timedelta
from pathlib import Path
import sys

base = Path(sys.argv[1])
today = date.today()
monday = today - timedelta(days=today.weekday())
for cal, color in [('Work', '#ff955d'), ('Personal', '#71baff'), ('Holidays', '#e8bf58')]:
    meta = base / cal / '.caldir'
    meta.mkdir(parents=True)
    (meta / 'config.toml').write_text(f'name = "{cal}"\ncolor = "{color}"\n')

def add(cal, name, offset, clock='', minutes=60, rule='', place=''):
    day = monday + timedelta(days=offset)
    uid = f'{offset}-{name.replace(" ", "-")}'
    if clock:
        start = datetime.combine(day, time.fromisoformat(clock))
        end = start + timedelta(minutes=minutes)
        when = f'DTSTART:{start:%Y%m%dT%H%M%S}\nDTEND:{end:%Y%m%dT%H%M%S}'
    else:
        end = day + timedelta(days=minutes if minutes != 60 else 1)
        when = f'DTSTART;VALUE=DATE:{day:%Y%m%d}\nDTEND;VALUE=DATE:{end:%Y%m%d}'
    extra = (f'RRULE:FREQ=WEEKLY;COUNT=10;{rule}\n' if rule else '') + (f'LOCATION:{place}\n' if place else '')
    text = f'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:renCal\nBEGIN:VEVENT\nUID:{uid}@demo\nDTSTAMP:20260101T000000Z\nSUMMARY:{name}\n{when}\n{extra}END:VEVENT\nEND:VCALENDAR\n'
    (base / cal / f'{uid}.ics').write_text(text.replace('\n','\r\n'))

add('Personal','Gym',-28,'07:00',45,'BYDAY=MO,WE')
add('Work','Team standup',-28,'09:00',30,'BYDAY=MO,TH')
add('Work','Sprint retro',-24,'16:00',60,'BYDAY=FR','Studio B')
add('Work','Design review',-27,'11:00',90,'BYDAY=TU','Room 3')
add('Work','Product planning',1,'11:30',75)
add('Work','Stockholm offsite',-6,minutes=3)
add('Work','Web Summit Berlin',8,minutes=3)
add('Personal','Birthday dinner',-9,'19:00',120)
add('Personal','Concert at Berns',-3,'20:00',180)
add('Personal','Lunch with Sam',2,'12:30')
add('Personal','Copenhagen weekend',11,minutes=3)
add('Personal','Bike ride',5,'10:00',150)
add('Personal','Brunch',6,'11:00',90)
add('Personal','Visit grandpa',6,'15:00',120)
add('Holidays','Winter break',-14,minutes=2)
add('Holidays','Day off',14)
PY
if [[ $# -gt 0 ]]; then "$@" "$root"; else target/rencal-blood/renCal --root "$root"; fi
