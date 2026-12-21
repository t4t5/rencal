#!/usr/bin/env bash
# Run on Arch as a regular user, with the previous Tauri package as the argument.
set -euo pipefail
previous="$(realpath "${1:?Pass a cached Tauri rencal-bin .pkg.tar.zst}")"
cd "$(dirname "$0")/../../.."
version="$(jq -er .version app/nsh.json)"
machine="$(uname -m)"
case "$machine" in
  x86_64) arch=amd64 ;;
  aarch64) arch=arm64 ;;
  *) exit 1 ;;
esac
deb="$PWD/app/target/linux/bundle/deb/renCal_${version}_$arch.deb"
old="$(pacman -Qp "$previous")"
[[ "$old" == 'rencal-bin '* ]]
rel=1
# Let a build of the current version exercise an actual upgrade, locally only.
if [[ "$old" == "rencal-bin $version-"* ]]; then
  rel=$((${old##*-} + 1))
fi
[[ "$(vercmp "$version-$rel" "${old#* }")" == 1 ]]

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
root="$work/root"
mkdir -p "$root/var/lib/pacman" "$work/cache" "$work/home/.config/rencal" "$work/run"
chmod 700 "$work/run"
sum="$(sha256sum "$deb" | cut -d' ' -f1)"
sed -e "s/VERSION_PLACEHOLDER/$version/" -e "s/^pkgrel=.*/pkgrel=$rel/" \
    -e "s/^sha256sums_$machine=.*/sha256sums_$machine=('$sum')/" aur/PKGBUILD-bin.template > "$work/PKGBUILD"
cp "$deb" "$work/rencal-$version.deb"
cd "$work"
export PKGDEST="$work" SRCDEST="$work" BUILDDIR="$work"
makepkg --noconfirm --nosign

# This empty database only knows about renCal. makepkg checked the actual
# runtime dependencies on the host. No package scripts run in the test root.
printf '[options]\nLocalFileSigLevel = Optional\n' > pacman.conf
pm=(pacman --config "$work/pacman.conf" --root "$root" --dbpath "$root/var/lib/pacman"
    --cachedir "$work/cache" --logfile "$work/pacman.log")
install_package=(fakeroot "${pm[@]}" --noconfirm --nodeps --nodeps --noscriptlet -U)
"${install_package[@]}" "$previous"
test -f "$root/usr/bin/rencal"
test ! -e "$root/usr/lib/renCal/nsh"
printf 'show_week_numbers = true\nauto_sync_enabled = false\n' > home/.config/rencal/config.toml

# Use a private display, home, control socket and session bus. In particular
# the app must never contact the developer's running app or systemd session.
env -i PATH="$root/usr/bin:/usr/bin" HOME="$work/home" XDG_RUNTIME_DIR="$work/run" \
  XDG_DATA_DIRS="$root/usr/share:/usr/share" LANG=C.UTF-8 GDK_BACKEND=x11 GSK_RENDERER=cairo GTK_A11Y=none GIO_USE_VFS=local \
  xvfb-run -a dbus-run-session -- bash -eu -s -- "${install_package[@]}" "$(makepkg --packagelist)" <<'SMOKE'
wait_for_app() {
  for _ in {1..150}; do
    kill -0 "$1"
    if [[ -S "$XDG_RUNTIME_DIR/rencal-control.sock" ]] && rencal commands > commands.txt; then
      grep -q 'view.switch' commands.txt
      return
    fi
    sleep 0.1
  done
  echo "renCal did not start" >&2
  exit 1
}

# Leave Tauri running through the package replacement. Only its old socket
# can tell it to check whether the executable has been unlinked.
rencal &
tauri=$!
trap 'kill "$tauri" 2>/dev/null || true' EXIT
wait_for_app "$tauri"
test -S "$XDG_RUNTIME_DIR/rencal.sock"
"$@" # install the NSH package into the temporary root
kill -0 "$tauri"
[[ "$(readlink "/proc/$tauri/exe")" == *" (deleted)" ]]

rencal &
pid=$!
trap 'kill "$tauri" "$pid" 2>/dev/null || true' EXIT
for _ in {1..100}; do
  kill -0 "$tauri" 2>/dev/null || break
  sleep 0.1
done
if kill -0 "$tauri" 2>/dev/null; then
  echo "Tauri stayed running after launching NSH" >&2
  exit 1
fi
wait "$tauri"
trap 'kill "$pid" 2>/dev/null || true' EXIT
wait_for_app "$pid"
rencal do view.switch week
timeout 10s rencal
kill -0 "$pid"
rencal do date.today
# The old preference was true. Toggle it twice to prove NSH loads and saves
# the same config, allowing the asynchronous write to finish after each call.
for value in false true; do
  rencal do week-numbers.toggle
  for _ in {1..50}; do
    grep -q "^show_week_numbers = $value$" "$HOME/.config/rencal/config.toml" && break
    sleep 0.1
  done
  grep -q "^show_week_numbers = $value$" "$HOME/.config/rencal/config.toml"
done
SMOKE
"${pm[@]}" -Qk rencal-bin
[[ "$("${pm[@]}" -Q rencal-bin)" == "rencal-bin $version-$rel" ]]
test -x "$root/usr/bin/rencal-notifierd"
test -f "$root/usr/lib/systemd/user/rencal-notifierd.service"
[[ "$(realpath "$root/usr/bin/rencal")" == "$root/usr/lib/renCal/rencal" ]]
test -x "$root/usr/bin/rencal"
test -s "$root/usr/lib/renCal/nsh/bundle.nshc"
grep -q 'auto_sync_enabled = false' home/.config/rencal/config.toml
echo "Upgraded $old to $version-$rel and drove the packaged app through its CLI."
