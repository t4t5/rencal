#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source_dir=${CALDIR_BLOOD:-/home/t4t5/.worktrees/caldir/blood}
rev=${CALDIR_REV:-77768e07ffc307142c783065dd845939c029410c}
out=../target/rencal-blood
mkdir -p "$out"
# Caldir's high-level operations have package visibility. Extend a private
# build copy with the desktop API, leaving the upstream checkout untouched.
for member in caldir icalendar rrule tzid gtk rencal; do
    mkdir -p "$out/$member"
    find "$out/$member" -maxdepth 1 -name '*.blood' -delete
done
git -C "$source_dir" archive "$rev" blood/{caldir,icalendar,rrule,tzid,zone_assets.py,package.lock,workspace.blood} |
    tar -x -C "$out" --strip-components=1
sed -i 's/members: \[/members: ["gtk", "rencal", /' "$out/workspace.blood"
cp desktop.blood account.blood "$out/caldir/"
# Apply the reviewed adapter to the disposable copy only.
patch --batch --fuzz=0 -d "$out/caldir" -p0 < agenda.patch
# Match Caldir's CLI fallback when the target has no system zoneinfo.
python3 -B "$out/zone_assets.py" > "$out/caldir/bundled.blood"
cp -R gtk rencal "$out/"
# Include pkg-config's host paths without encoding Nix store paths in sources.
export BLOOD_GTK_CC=${BLOOD_CC:-clang}
export BLOOD_CC="$PWD/gtk/cc.sh"
cd "$out"
blood pkg fetch --frozen
blood check --frozen
if [[ ${1:-} == check ]]; then exit; fi
blood build rencal.main "${@}" -o renCal
# Keep the desktop ID separate from the NSH app. This local prefix also
# supports launching via GTK's desktop entry without installing system files.
mkdir -p share/applications share/icons/hicolor/256x256/apps
cp ../../app/packaging/icons/256x256.png share/icons/hicolor/256x256/apps/org.rencal.Blood.png
cat >share/applications/org.rencal.Blood.desktop <<DESKTOP
[Desktop Entry]
Name=renCal (Blood)
Comment=Local-first calendar built with Blood and GTK
Exec="$PWD/renCal"
Icon=org.rencal.Blood
Type=Application
Terminal=false
StartupWMClass=org.rencal.Blood
Categories=Office;Calendar;
DESKTOP
