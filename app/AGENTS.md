# renCal on NSH

Read the [root guide](../AGENTS.md) for safe test commands and the NSH skill (`skills/nsh` in `longbridge/nsh`) before using an unfamiliar API.

## Development

- Use hot reload for layout changes. The post-edit hook checks TSX and Rust where supported. Run focused tests and check what matched. Run the full suite only when asked. Reserve release builds for packaging work or explicit requests.
- Run one build at a time without a timeout. The user’s `nsh run` shares `app/target`. Keep `HOME`, `CARGO_HOME`, `RUSTUP_HOME` and `XDG_CACHE_HOME` unchanged to reuse Cargo’s cache.
- Keep the CLI pin in `nsh-tools.json`, the range in `nsh.json` and the Rust crates in sync. Keep `include` and `paths` in `tsconfig.json` or `nsh check` can silently skip the app.

## App conventions

- Keep state with the feature that owns it. Expose actions and accessors. Keep signals private and pass settings into shared controls as props.
- Use `@/` imports except for siblings. No explicit `any`. Call Rust through `@/api` or `@/api/internal` for host orchestration. [ESLint](../eslint.config.mjs) enforces import boundaries.
- The [SDK build](../scripts/build-sdk.mjs) follows even type imports. Keep app state and native bindings out of its dependencies. Built-in themes also ship on the website and must stay pure data.
- Read the [event time rules](models/event-time/README.md) before changing dates or times. Use `Temporal` from `@/platform/temporal` for named zones.
- Preserve published theme, view and command IDs. Settings, key bindings and scripts depend on them.
- Use theme tokens for colors, sizes and radii. Event colors come from calendar data. Use typography roles from `@/ui/theme` and `emphasis(face)` for bold text because Geist Mono has no bold face.

## NSH pitfalls

- Components run once. Read props and signals in JSX or closures. Derive values with `computed` and use `linkedSignal` for edits that reset with their source. Write state in actions. Trace signal-write warnings to their owner.
- `resource` and async `computed` keep their last result during refresh. Check the source and load state before allowing selection. Never write a component signal after its dialog closes.
- `List` recycles cells and matches rows by identity. Preserve unchanged row objects and read items as accessors. Its cached sizes can drift after a resize, so month and week use `Scroll` for precise snapping.
- Bind shortcuts only while their actions can run. `keymap` consumes the key even if the handler returns early. Remove completed animation transforms so macOS fields receive keys.
- Headless tests default to iOS. Set a desktop `platform` in `open` for window tests. The [popover tests](features/event-editor/field-presses.native.test.tsx) still need a native macOS run to confirm the first-click fix in longbridge/nsh#7024.
- Native module methods that use `signal`, `spawn` or other runtime APIs must be async or take `cx`.
