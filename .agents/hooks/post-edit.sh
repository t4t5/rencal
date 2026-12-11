#!/usr/bin/env bash
# PostToolUse hook: typecheck + lint after frontend edits, cargo check after Rust edits.
# Exit 2 feeds the compiler output back to Claude.
set -uo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
case "$file" in
  "$root"/src-tauri/*.rs)
    out=$(cargo check --workspace --manifest-path src-tauri/Cargo.toml -q 2>&1) || { echo "$out" >&2; exit 2; } ;;
  "$root"/src/*.ts|"$root"/src/*.tsx)
    out=$(pnpm exec tsc --noEmit 2>&1) || { echo "$out" >&2; exit 2; }
    out=$(pnpm exec eslint "$file" 2>&1) || { echo "$out" >&2; exit 2; } ;;
  "$root"/app/native/*.rs)
    out=$(cargo check --workspace --manifest-path app/native/Cargo.toml -q 2>&1) || { echo "$out" >&2; exit 2; } ;;
  "$root"/app/*.ts|"$root"/app/*.tsx)
    # nsh's pinned TypeScript, without the `cargo check` that `nsh check` runs first.
    tsc=$(ls -d "${XDG_CACHE_HOME:-$HOME/.cache}"/nsh/typescript-*/package/lib/tsc 2>/dev/null | sort -V | tail -1)
    if [[ -n "$tsc" ]]; then
      out=$("$tsc" -p app/tsconfig.json --noEmit 2>&1) || { echo "$out" >&2; exit 2; }
    fi ;;
esac
exit 0
