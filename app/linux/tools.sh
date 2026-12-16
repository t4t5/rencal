#!/usr/bin/env bash
# Download packaging tools into the build tree. No system install or FUSE needed.
set -euo pipefail
mkdir -p "$1"
cd "$1"

fetch() {
  local url="$1" file="$2" digest="$3"
  if ! echo "$digest  $file" | sha256sum --check --status 2>/dev/null; then
    curl --fail --location --retry 3 --show-error --silent "$url" -o "$file"
    echo "$digest  $file" | sha256sum --check
  fi
}

machine="$(uname -m)"
case "$machine" in
  x86_64)
    nfpm_arch=x86_64
    nfpm_sha=494554fc9105c0bcea5c5e8e6cb9b4ac155ff5b22f27501c9e9e8d8803ca1c15
    tool_sha=ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0
    runtime_sha=2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d
    ;;
  aarch64)
    nfpm_arch=arm64
    nfpm_sha=c8fbda66464c76d0dff238ac6edbca5d818c14b333a10611f7dd9a492b7cefde
    tool_sha=f0837e7448a0c1e4e650a93bb3e85802546e60654ef287576f46c71c126a9158
    runtime_sha=00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444
    ;;
  *) echo "Unsupported Linux architecture: $machine" >&2; exit 1 ;;
esac

fetch "https://github.com/goreleaser/nfpm/releases/download/v2.49.2/nfpm_2.49.2_Linux_$nfpm_arch.tar.gz" nfpm.tar.gz "$nfpm_sha"
fetch "https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-$machine.AppImage" appimagetool "$tool_sha"
fetch "https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-$machine" runtime "$runtime_sha"
tar -xzf nfpm.tar.gz nfpm
chmod +x appimagetool
