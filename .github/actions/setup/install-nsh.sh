#!/usr/bin/env bash
set -euo pipefail
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) target=macos-arm64 ;;
  Linux:x86_64) target=linux-x86_64 ;;
  Linux:aarch64) target=linux-arm64 ;;
  *) exit 1 ;;
esac
version=$(jq -er .version app/nsh-tools.json)
digest=$(jq -er --arg target "$target" '.[$target]' app/nsh-tools.json)
cd "$RUNNER_TEMP"
curl -fsSL --retry 3 "https://github.com/longbridge/nsh/releases/download/v$version/nsh-$target.tar.gz" -o nsh.tar.gz
echo "$digest  nsh.tar.gz" | shasum -a 256 -c -
tar -xzf nsh.tar.gz
echo "$RUNNER_TEMP/nsh/bin" >> "$GITHUB_PATH"
