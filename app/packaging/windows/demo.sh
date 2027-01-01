#!/usr/bin/env bash
# A portable debug build. Only debug builds honor RENCAL_MOCK_ROOT.
set -euo pipefail
cd "$(dirname "$0")/../.."
source ../scripts/local-jobs.sh

if [[ "$(uname -sm)" != "Linux x86_64" ]]; then
  echo "Build the Windows demo on x86_64 Linux." >&2
  exit 1
fi

target=x86_64-pc-windows-gnullvm
if ! rustup target list --installed --toolchain stable | grep -qx "$target"; then
  echo "Run rustup target add --toolchain stable $target first." >&2
  exit 1
fi

build="$PWD/target/windows"
mkdir -p "$build"
work="$(mktemp -d "$build/stage.XXXXXX")"
trap 'rm -rf "$work"' EXIT
demo="$work/renCal"
mkdir -p "$demo/bin/nsh" "$demo/bin/providers"

# Keep the Windows binaries separate from the host's dev providers.
CALDIR_TARGET=x86_64-pc-windows-msvc CALDIR_PROVIDERS_DIR="$build/providers" \
  ../scripts/install-caldir-providers.sh
cp "$build"/providers/caldir-provider-*.exe "$demo/bin/providers/"

# nsh build generates the app's Windows entry point alongside the host that
# describes the native exports. Compile it with LLVM-MinGW instead of MSVC.
nsh build -o "$work/bundle"
cp -r "$work/bundle"/{assets,bundle.nshc} "$demo/bin/nsh/"
# Keep NSH storage separate and leave registered file and URL handlers alone.
jq '{name, id: (.id + ".demo"), version, window, appearance, singleInstance}' \
  nsh.json > "$demo/bin/nsh/app.json"

version=20261215
tool="llvm-mingw-$version-ucrt-ubuntu-22.04-x86_64"
mingw="$build/$tool"
if [[ ! -x "$mingw/bin/x86_64-w64-mingw32-clang" ]]; then
  curl -fsSL --retry 3 "https://github.com/mstorsjo/llvm-mingw/releases/download/$version/$tool.tar.xz" \
    -o "$work/tool.tar.xz"
  echo "7f4e94c4c3a22644d55d161c15c3c0cb4aae2373a83af87e460bb8c0af7058be  $work/tool.tar.xz" | sha256sum -c -
  tar -xJf "$work/tool.tar.xz" -C "$build"
fi
export PATH="$mingw/bin:$PATH"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER=x86_64-w64-mingw32-clang
export CC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang
export AR_x86_64_pc_windows_gnullvm=llvm-ar
export CFLAGS_x86_64_pc_windows_gnullvm=-D_WIN32_WINNT=0x0A00
export BINDGEN_EXTRA_CLANG_ARGS_x86_64_pc_windows_gnullvm="--target=x86_64-w64-mingw32 -isystem $mingw/x86_64-w64-mingw32/include"
export RUSTC="$(rustup which --toolchain stable rustc)"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_DEV_STRIP=symbols CARGO_PROFILE_DEV_DEBUG_ASSERTIONS=true

# Copy the runner so any changes to its lockfile stay local to the demo.
runner="$build/runner"
mkdir -p "$runner"
cp -u .nsh/rust-describe/windows-app/{Cargo.toml,main.rs} .nsh/rust-describe/Cargo.lock "$runner/"
# socket2 0.6.6 exposes Linux-only IUCV sockets on Windows GNU.
if grep -A1 '^name = "socket2"$' "$runner/Cargo.lock" | grep -Fq 'version = "0.6.6"'; then
  rustup run stable cargo update --manifest-path "$runner/Cargo.toml" -p socket2@0.6.6 --precise 0.6.7
fi

magick packaging/icons/256x256.png -define icon:auto-resize=256,128,64,48,32,16 "$demo/bin/nsh/icon.ico"
printf '1 ICON "%s"\n1 24 "%s"\n' "$demo/bin/nsh/icon.ico" "$PWD/packaging/windows/renCal.manifest" > "$work/demo.rc"
x86_64-w64-mingw32-windres "$work/demo.rc" -o "$work/demo.o"
# The compose form uses crypto.randomUUID() for optimistic events.
rustup run stable cargo rustc --manifest-path "$runner/Cargo.toml" --target-dir "$build/cargo" \
  --target "$target" --no-default-features --features js,svg,net,updater,crypto \
  -- -C "link-arg=$work/demo.o" -L "native=$mingw/x86_64-w64-mingw32/lib" -l static=unwind
cp "$build/cargo/$target/debug/nsh-app-rencal-native-windows-app.exe" "$demo/bin/renCal.exe"

# Demo.cmd starts the process in sample/, so the calendar moves with the ZIP.
RENCAL_SHOTS_DIR="$demo/sample" ../scripts/nsh-sandbox.sh setup
sed -i 's|^calendar_dir = .*|calendar_dir = "caldir"|' "$demo/sample/xdg/caldir/config.toml"
sed 's/$/\r/' packaging/windows/Demo.cmd > "$demo/Demo.cmd"
(cd "$work" && zip -qr renCal-demo.zip renCal)
mv "$work/renCal-demo.zip" "$build/"
echo "Extract $build/renCal-demo.zip on Windows and run renCal\\Demo.cmd."
