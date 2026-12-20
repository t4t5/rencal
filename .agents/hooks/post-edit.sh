#!/usr/bin/env bash
# PostToolUse hook: typecheck + lint after frontend edits, cargo check after Rust edits.
# Exit 2 feeds the compiler output back to Claude.
set -uo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root" || exit 1
source scripts/local-jobs.sh
file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
case "$file" in
  "$root"/app/native/*.rs)
    out=$(cargo check --workspace --manifest-path app/native/Cargo.toml -q 2>&1) || { echo "$out" >&2; exit 2; } ;;
  "$root"/app/*.ts|"$root"/app/*.tsx)
    # nsh's pinned TypeScript, without the `cargo check` that `nsh check` runs first.
    tsc=$(ls -d "${XDG_CACHE_HOME:-$HOME/.cache}"/nsh/typescript-*/package/lib/tsc 2>/dev/null | sort -V | tail -1)
    if [[ -x "$tsc" && -f app/.nsh/tsconfig.json ]]; then
      out=$("$tsc" -p app/tsconfig.json --noEmit 2>&1) || { echo "$out" >&2; exit 2; }
    else
      pnpm typecheck >&2 || exit 2
    fi
    pnpm exec eslint "$file" >&2 || exit 2 ;;
esac
exit 0
