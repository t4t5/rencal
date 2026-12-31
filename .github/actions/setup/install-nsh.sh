#!/usr/bin/env bash
set -euo pipefail
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) target=macos-arm64 ;;
  Linux:x86_64) target=linux-x86_64 ;;
  Linux:aarch64) target=linux-arm64 ;;
  *) exit 1 ;;
esac
version=$(jq -er .version app/nsh-tools.json)
if [[ -x /usr/local/bin/nsh && -f /usr/local/share/nsh-version && "$(</usr/local/share/nsh-version)" == "$version" ]]; then
  echo "Using preinstalled NSH v$version"
  exit 0
fi
digest=$(jq -er --arg target "$target" '.[$target]' app/nsh-tools.json)
cd "$RUNNER_TEMP"
curl -fsSL --retry 3 "https://github.com/longbridge/nsh/releases/download/v$version/nsh-$target.tar.gz" -o nsh.tar.gz
if command -v sha256sum >/dev/null 2>&1; then
  echo "$digest  nsh.tar.gz" | sha256sum -c -
else
  echo "$digest  nsh.tar.gz" | shasum -a 256 -c -
fi
tar -xzf nsh.tar.gz
echo "$RUNNER_TEMP/nsh/bin" >> "$GITHUB_PATH"
