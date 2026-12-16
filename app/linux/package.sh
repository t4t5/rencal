#!/usr/bin/env bash
# Build all four Linux artifacts from the same NSH runner and resources.
set -euo pipefail
cd "$(dirname "$0")/.."

machine="$(uname -m)"
case "$(uname -s):$machine" in
  Linux:x86_64) export DEB_ARCH=amd64; image_arch=amd64 ;;
  Linux:aarch64) export DEB_ARCH=arm64; image_arch=aarch64 ;;
  *) echo "Build on x86_64 or aarch64 Linux." >&2; exit 1 ;;
esac

version="$(jq -er .version nsh.json)"
export RENCAL_VERSION="$version"
build="$PWD/target/linux"
tools="$build/tools"
out="$build/bundle"
icons=../src-tauri/icons
linux/tools.sh "$tools"
../scripts/install-caldir-providers.sh app/native
if [[ "$(<native/providers/.caldir-version)" != "v"*' '"$machine-unknown-linux-musl" ]]; then
  echo "Release builds require the pinned Linux providers in app/native/providers." >&2
  exit 1
fi

nsh package --target linux -v --icon "$icons/128x128@2x.png" --out target/linux/nsh
cargo build --release --locked --manifest-path native/Cargo.toml --target-dir target \
  --workspace --bin rencal --bin rencal-notifierd

work="$(mktemp -d "$build/stage.XXXXXX")"
trap 'rm -rf "$work"' EXIT
root="$work/AppDir"
app="$root/usr/lib/renCal"
mkdir -p "$app" "$root/usr/bin" "$work/bundle"/{deb,rpm,appimage,update}
bundle="$work/bundle"

# The CLI execs its sibling renCal. The runner looks beside itself for providers
# and the reminder icon. Keep this layout in the self-updating archive too.
cp -a "$build/nsh/renCal/." "$app/"
strip -o "$app/rencal" target/release/rencal
ln -s ../lib/renCal/rencal "$root/usr/bin/rencal"
install -Dm644 "$icons/128x128.png" "$app/icons/128x128.png"
install -Dm755 -t "$app/providers" native/providers/caldir-provider-{google,icloud,outlook,caldav,webcal}
install -m644 native/providers/.caldir-version "$app/providers/"
tar -C "$root/usr/lib" -czf "$bundle/update/renCal-$version-linux-$machine.tar.gz" renCal

share="$root/usr/share"
install -Dm644 linux/renCal.desktop "$share/applications/renCal.desktop"
for size in 32x32 128x128; do
  install -Dm644 "$icons/$size.png" "$share/icons/hicolor/$size/apps/rencal.png"
done
install -Dm644 "$icons/128x128@2x.png" "$share/icons/hicolor/256x256/apps/rencal.png"
install -Dm644 "$icons/linux/icon.svg" "$share/icons/hicolor/scalable/apps/rencal.svg"
for theme in arcade papercraft; do
  install -Dm644 "$icons/omarchy/$theme/rencal.svg.tpl" "$share/omarchy-icons/$theme/rencal.svg.tpl"
done
install -Dm644 ../LICENSE "$share/licenses/rencal/LICENSE"

# AppImage runs reminders in process. Only system packages install the user service.
ln -s usr/bin/rencal "$root/AppRun"
cp linux/renCal.desktop "$root/"
cp "$icons/128x128@2x.png" "$root/rencal.png"
ARCH="$machine" "$tools/appimagetool" --appimage-extract-and-run --no-appstream \
  --runtime-file "$tools/runtime" "$root" "$bundle/appimage/renCal_${version}_$image_arch.AppImage"

strip -o "$root/usr/bin/rencal-notifierd" target/release/rencal-notifierd
install -Dm644 native/crates/notifierd/rencal-notifierd.service "$root/usr/lib/systemd/user/rencal-notifierd.service"
config="$PWD/linux/nfpm.yaml"
# A local Arch build can require newer glibc symbols than the Ubuntu release build.
glibc="$(readelf --version-info "$app/renCal" "$app/rencal" "$root/usr/bin/rencal-notifierd" |
  grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tail -1)"
export GLIBC_MIN="${glibc#GLIBC_}"
(
  cd "$root"
  "$tools/nfpm" package --config "$config" -p deb -t "$bundle/deb/renCal_${version}_$DEB_ARCH.deb"
  "$tools/nfpm" package --config "$config" -p rpm -t "$bundle/rpm/renCal-$version-1.$machine.rpm"
)

../scripts/check-bundled-providers.sh "$bundle" --nsh
rm -rf "$out"
mv "$bundle" "$out"
echo "Linux packages are in $out"
