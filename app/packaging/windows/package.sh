#!/usr/bin/env bash
# The x64 release and the isolated demo share the same Windows runner and tools.
set -euo pipefail
cd "$(dirname "$0")/../.."
source ../scripts/local-jobs.sh

if [[ "$(uname -sm)" != "Linux x86_64" ]]; then
  echo "Build the Windows packages on x86_64 Linux." >&2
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
root="$work/renCal"
mode="${1:-}"
case "$mode" in
  --demo|--smoke)
    profile=debug
    flags=()
    app="$root/bin"
    archive="renCal-${mode#--}.zip"
    # Only debug builds honor RENCAL_MOCK_ROOT.
    export CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_DEV_STRIP=symbols CARGO_PROFILE_DEV_DEBUG_ASSERTIONS=true
    ;;
  "")
    profile=release
    flags=(--release)
    app="$root"
    RENCAL_VERSION="$(jq -er .version nsh.json)"
    export RENCAL_VERSION CARGO_PROFILE_RELEASE_STRIP=symbols
    archive="renCal-$RENCAL_VERSION-windows-x86_64.zip"
    ;;
  *) echo "Usage: $0 [--demo|--smoke]" >&2; exit 1 ;;
esac
mkdir -p "$app/nsh" "$app/providers"

# nsh build generates the app's Windows entry point alongside the host that
# describes the native exports. Compile it with LLVM-MinGW instead of MSVC.
nsh build "${flags[@]}" -o "$work/bundle"
cp -r "$work/bundle"/{assets,bundle.nshc} "$app/nsh/"
if [[ "$profile" == release ]]; then
  jq '{name, id, version, window, appearance, singleInstance, schemes, fileTypes}' nsh.json > "$app/nsh/app.json"
  jq '{id, version, name, build} + .updater' nsh.json > "$app/nsh/assets/nsh-updater.json"
else
  # Keep demo storage separate and leave registered file and URL handlers alone.
  jq '{name, id: (.id + ".demo"), version, window, appearance, singleInstance}' nsh.json > "$app/nsh/app.json"
fi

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

runtime=(-L "native=$mingw/x86_64-w64-mingw32/lib" -l static=unwind)
providers="$build/cargo/$target/release"
# The launch test only uses local calendars. Skip the five provider builds.
if [[ "$mode" != --smoke ]]; then
  # The MSVC provider downloads require VCRUNTIME140.dll on a clean Windows
  # install. Build the same pinned release with the runner's static runtime.
  tag="$(sed -n 's/^provider-tag = "\([^"]*\)".*/\1/p' native/Cargo.toml)"
  rev="$(jq -er --arg tag "$tag" '.nodes.caldir | select(.original.ref == $tag) | .locked.rev' ../flake.lock)"
  caldir="$build/caldir-$rev"
  if [[ ! -d "$caldir" ]]; then
    git -c advice.detachedHead=false clone --quiet --sparse --depth 1 --branch "$tag" https://github.com/t4t5/caldir.git "$work/caldir"
    mv "$work/caldir" "$caldir"
  fi
  if [[ "$(git -C "$caldir" rev-parse HEAD)" != "$rev" ]] || ! git -C "$caldir" diff --quiet HEAD; then
    echo "Expected an unmodified caldir $tag ($rev) in $caldir." >&2
    exit 1
  fi
  # Keep caldir's website out of renCal's TypeScript source tree.
  names=(caldir-provider-{google,icloud,outlook,caldav,webcal})
  git -C "$caldir" sparse-checkout set caldir-cli caldir-core "${names[@]}"
  for name in "${names[@]}"; do
    # Providers use pipes. A GUI subsystem keeps Windows from opening a
    # console for every sync.
    CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 CARGO_PROFILE_RELEASE_STRIP=symbols \
      rustup run stable cargo rustc --locked --release --target-dir "$build/cargo" --target "$target" \
        --manifest-path "$caldir/$name/Cargo.toml" --bin "$name" -- -C link-arg=-mwindows "${runtime[@]}"
    cp "$providers/$name.exe" "$app/providers/"
  done
fi

# Copy the runner so any changes to its lockfile stay local to Windows.
runner="$build/runner"
mkdir -p "$runner"
cp -u .nsh/rust-describe/windows-app/{Cargo.toml,main.rs} .nsh/rust-describe/Cargo.lock "$runner/"
# socket2 0.6.6 exposes Linux-only IUCV sockets on Windows GNU.
if grep -A1 '^name = "socket2"$' "$runner/Cargo.lock" | grep -Fq 'version = "0.6.6"'; then
  rustup run stable cargo update --manifest-path "$runner/Cargo.toml" -p socket2@0.6.6 --precise 0.6.7
fi

# Ubuntu 24.04 ships ImageMagick 6, whose command is still called convert.
imagemagick=magick
command -v magick >/dev/null || imagemagick=convert
"$imagemagick" packaging/icons/256x256.png -define icon:auto-resize=256,128,64,48,32,16 "$app/nsh/icon.ico"
printf '1 ICON "%s"\n1 24 "%s"\n' "$app/nsh/icon.ico" "$PWD/packaging/windows/renCal.manifest" > "$work/app.rc"
x86_64-w64-mingw32-windres "$work/app.rc" -o "$work/app.o"
# The compose form uses crypto.randomUUID() for optimistic events.
rustup run stable cargo rustc --manifest-path "$runner/Cargo.toml" --target-dir "$build/cargo" \
  --target "$target" "${flags[@]}" --no-default-features --features js,svg,net,updater,crypto \
  -- -C "link-arg=$work/app.o" "${runtime[@]}"
cp "$build/cargo/$target/$profile/nsh-app-rencal-native-windows-app.exe" "$app/renCal.exe"

if [[ "$profile" == debug ]]; then
  # Demo.cmd starts the process in sample/, so the calendar moves with the ZIP.
  RENCAL_SHOTS_DIR="$root/sample" ../scripts/nsh-sandbox.sh setup
  sed -i 's|^calendar_dir = .*|calendar_dir = "caldir"|' "$root/sample/xdg/caldir/config.toml"
  sed 's/$/\r/' packaging/windows/Demo.cmd > "$root/Demo.cmd"
fi
(cd "$work" && zip -qr "$archive" renCal)
if [[ "$profile" == release ]]; then
  bash packaging/windows/check.sh "$work/$archive" "$providers"
fi
mv "$work/$archive" "$build/"
echo "Windows package: $build/$archive"
