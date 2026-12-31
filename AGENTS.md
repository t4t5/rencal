# renCal

Use pnpm. See [Development](README.md#development) for setup and commands. Read the conventions for the [app](app/AGENTS.md) or [website](website/AGENTS.md) before editing it.

## Development

- Use `just demo` for interactive testing. `just dev` uses real calendars. Only run `just fixtures` when requested because it replaces calendars in the active caldir.
- Never run bare `nsh test`. Event tests create and delete data. Use `just test <filter>` for isolated Rust and TS tests or `just test-rust <filter> [package]` for Rust alone. Pass `rencal` for the CLI.
- Use `just test-native` for focus and click routing on AppKit or GTK. Put these tests in `*.native.test.tsx` files so headless runs exclude them.
- Run `just check` before handing work over.

Keep the app version in `app/nsh.json`. Use `just bump-caldir <tag>` for caldir-core, provider checksums and the Nix input. Never edit provider checksums by hand.
