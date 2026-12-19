#!/usr/bin/env bash
# Use the public example and the actual npm payload outside this workspace.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
sdk="$root/packages/sdk"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(cd "$sdk" && pnpm pack --pack-destination "$work" >/dev/null)
cd "$work"
printf '%s\n' '{"private":true}' >package.json
pnpm add -D ./*.tgz
example() {
  awk -v lang="$1" '$0 == "```" lang { show=1; next } show && $0 == "```" { exit } show' "$sdk/README.md"
}
example toml >rencal-plugin.toml
example tsx >App.tsx
pnpm exec rencal-sdk init
node -e 'require("node:assert/strict").equal(require("./nsh.json").nsh, require(process.argv[1]).nsh)' "$root/app/nsh.json"
pnpm exec rencal-sdk check
pnpm exec rencal-sdk build
test -s dist/count.nsh.js

# Build a dual view beside its old script. Imported images must survive with
# only the three files a release attaches.
mkdir nsh
mv App.tsx nsh/
echo 'script = "dist/count.js"' >>rencal-plugin.toml
echo 'css = "dist/count.css"' >>rencal-plugin.toml
echo 'react' >dist/count.js
echo '.count {}' >dist/count.css
cd nsh
sed -i.bak 's/{ activeDate,/{ ChevronLeftIcon, activeDate,/; s|<Text class|<ChevronLeftIcon /><Text class|' App.tsx
../node_modules/.bin/rencal-sdk init
../node_modules/.bin/rencal-sdk check
../node_modules/.bin/rencal-sdk build
grep -q 'data:image/svg+xml;base64,' ../dist/count.nsh.js
if grep -q 'asset:/' ../dist/count.nsh.js; then exit 1; fi
grep -qx 'react' ../dist/count.js
grep -Fqx '.count {}' ../dist/count.css
