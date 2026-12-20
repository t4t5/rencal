# renCal Agent Guide

renCal is a desktop calendar built with NSH. The TSX app is in `app/` and its Rust workspace is in `app/native/`. Read `app/AGENTS.md` for the app conventions. The Astro site and public docs have their own guide in `website/AGENTS.md`. Procedures live in `.agents/skills/`.

## Commands

- `just install` installs dependencies with pnpm.
- `just demo` runs the app against mock calendars. Use this for interactive testing. `just dev` uses the user's real calendars.
- `just check` runs workspace Clippy, generates native declarations with `nsh check`, type checks the frontend, then runs ESLint and Knip. Run it before handing work over.
- Use `just test-rust <filter>` for backend tests or `just test-rust <filter> rencal` for the CLI. Both use a private calendar and skip the UI runner.
- `just test [filter]` runs Rust and TS tests in isolation. Never run bare `nsh test` here. Event tests create and delete data.
- `just test-native [filter]` runs the `native:` TS tests on this machine's real host (AppKit or GTK) with real mouse and keys. They check focus and press routing, which the headless engine doesn't model, and pass at once headless.
- `just build` builds the app bundle. `just package-linux` and `just package-macos` build and verify platform packages.
- `just test-sdk` packs the view SDK and builds a standalone plugin.
- `just fixtures [scenario] [week]` replaces local `fixtures-*` calendars in the active caldir. Use only when requested.

## Conventions

Use pnpm. Import app modules through `@/` and use relative paths only for siblings. ESLint enforces the import rules and prohibits explicit `any`. The post-edit hook in `.agents/hooks/post-edit.sh` checks edited TSX and Rust files where supported.

Keep the app version in `app/nsh.json`. Use `just bump-caldir <tag>` to update caldir-core, provider checksums and the Nix input together. Never edit provider checksums by hand.
