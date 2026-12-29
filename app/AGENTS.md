# renCal on NSH

renCal uses TSX screens on QuickJS and a Rust crate in `native/`. Read the NSH skill (`skills/nsh` in `longbridge/nsh`) before using an API you haven't used here.

## Commands

Run from `app/`, with `~/.local/bin` on `PATH`. The `nsh` CLI must match the version of nsh's crates in `native/Cargo.toml`, since it generates the hosts and the type declarations: `nsh upgrade` installs the latest release (`nsh update` updates the app's nshm in `nsh.lock`). `nsh.json`'s `nsh` makes every command refuse a CLI outside that version; bump it with the crates.

- `nsh check`: `cargo check`, then `tsc`. The only type check.
- `nsh build`: read every warning; it reports unknown classes.
- `just test [filter]`: the Rust and TS tests (only those whose name contains `filter`), against a mock caldir on the week they pin. Never a bare `nsh test .`: the flow tests write events to whatever caldir is active, real calendars included.
- `just demo`: the app on this week's mock data, TSX hot, Rust restarts. Use it, not a bare `nsh run .`; `just dev` is the user's, against their real calendars. Both `demo` and `test` use `../scripts/nsh-sandbox.sh` for private calendar, config, plugin and socket paths.
- `RENCAL_ANNOTATE=1 nsh run .`: annotate mode (`mod+shift+a`), for the user's feedback. It copies a Markdown prompt of pinned notes, with where each points and the app's state, for the user to paste; the screenshot it links goes in `../.agents/feedback/`. Views name themselves to it with `ref={inspectable(...)}` (`dev/annotate/inspect.ts`).

## Fast feedback

A cold Rust build here takes 6+ minutes on every core; a warm one, seconds. Keep it warm and run as little as tells you what you need:

- After an edit, the post-edit hook type checks it: nsh's `tsc` for TSX (under a second), `cargo check` for `native/`. Don't run `nsh check` or tests on top of that per edit.
- Looks and layout: read the code, change the TSX, and let the user's running `nsh run` hot-reload it. Don't build or test to look at a change.
- For Rust logic run `just test-rust <filter>` from the repo root. Append `rencal` for the CLI or the package name for a sibling crate. Check that the filter matched the expected tests.
- For TypeScript or cross-boundary changes run `just test <filter>`. Run the whole suite only when asked. Reserve release builds for changes that require the packaged app or an explicit request.
- Never change `HOME`, `CARGO_HOME`, `RUSTUP_HOME` or `XDG_CACHE_HOME` for an nsh command: the registry path is in every crate's fingerprint, so it rebuilds everything, and does again when it's put back. `../scripts/nsh-sandbox.sh` isolates what needs it.
- One build at a time: `app/target` is shared with the user's `nsh run`. Never wrap a build in a `timeout`; run a long one in the background and wait for it.

## Layout

- `native/` is the Rust workspace. The [native backend](#native-backend) lives in `src/`. The config, reminder and plugin contract crates, plugin indexer and reminder daemon live in `crates/`. `just providers` puts caldir’s provider binaries in `providers/`.
- `App.tsx` starts everything. `shell/` assembles the window, sidebar, header and overlays from views and features.
- `views/` contains the built-in calendar views. Keep each view's rendering, layout and interactions together. Day and week share `week/`. Only code used by multiple views belongs in `views/shared/`. The SDK also ships `views/shared/layout/`.
- `themes/` holds one JSON file per built-in palette. The app and website share `themes/manifest.ts`. The baseline tokens live in `theme.json`.
- `features/`: a directory per capability, with its UI, state, helpers and tests together: `features/sync/` has the indicator, the confirmation dialog and the sync itself. To change something the user can name, start here. Give a feature a `README.md` only when its behaviour isn't obvious from the code, as `features/event-editor/` has.
- `stores/` holds state shared across the app, including loaded events, calendars, the active date, the clock, settings and sidebar visibility. State owned by a feature stays with it even if other features read it.
- `models/`: calendar values and their rules (event identity, recurrence, event times, groups). Read `models/event-time/README.md` before changing event times. Use `EventTime` helpers from `@/models/event-time`.
- `api/`: the Rust bridge. `@/api` is the public client and `@/api/internal` is for host orchestration. `api/wire/` converts the backend's shapes to `models/` and back.
- `platform/` holds infrastructure another NSH app could reuse, including storage, logging, the toast queue, `Temporal` and its `Zones` lookup. Keep calendar rules in `models/` and shared app state in `stores/`.
- `ui/` contains reusable controls over `nsh/base` and their helpers. `ui/theme/` renders tokens, typography, motion and event colors. `icons/` and `fonts/` hold assets.
- `sdk/`: what view plugins import. `../scripts/build-sdk.mjs` ships every file it reaches.
- `dev/annotate/`: annotate mode and the regions it names.
- `packaging/`: `linux/` and `macos/` build the distributed packages, `icons/` has the desktop icons. `packaging/macos/package.sh` builds, signs and notarizes the macOS app, DMG and update archive.

### Native backend

Start in `native/src/`. The app registers its native modules and starts background work in `lib.rs`.

- `routes/` holds what TSX can call, one `#[module]` per domain, exported under `rencal/native`. See [adding a backend call](#adding-a-backend-call).
- `state/` owns shared calendar state, the event cache and provider discovery. Filesystem watchers live in `watchers/`. `state_bridge.rs` turns state changes into typed `AppEvent`s that `host.rs` delivers to `Backend.onEvent`.
- `plugins/` handles package storage, scanning, themes, fonts and views. Start in `plugins/installer/` for catalog browsing, downloads, release selection, staging and local checkouts. The native component that runs a view plugin lives in `plugins/view_host.rs`.
- `platform/` handles desktop integration such as opening URLs and choosing window decorations. `platform/mod.rs` picks the running OS's version, and code only one OS can build goes in a file named after it, such as `platform/linux.rs`. Keep OS-specific reminder delivery in `notifications/` and shared scheduling rules in `native/crates/reminder-core/`.
- `dev/` is the native half of `app/dev/`: annotate mode's screenshots.

### Adding a theme or view

- For a built-in theme, copy `themes/nord.json`, set `name`, `appearance` and `vars`, then import it in `themes/manifest.ts` and add it to `builtins` in display order. Use the filename without `.json` as the key. Keep published IDs stable. Omarchy follows the desktop and has a separate fallback palette. `features/theming/` handles selection, persistence, external themes and fonts.
- For a built-in view, create `views/<id>/` and register the component, source path and optional shortcuts in `views/manifest.ts`. The switcher, command palette and macOS menu use that list. `features/view-switching/` resolves and remembers the selection. `features/plugin-views/` hosts plugin views and handles their requests.

### Adding a backend call

1. Add the method to its domain's `#[module]` in `native/src/routes/`. For a new domain, declare its file in `routes/mod.rs` and register the module in `lib.rs`. DTOs derive `JsObject` or `PropEnum`, and `RpcError` maps to a `JsError` with a `.kind`.
2. Run `nsh check`, which generates its declaration in `.nsh/types/rencal/native.d.ts`.
3. Wrap it in the domain's file in `api/`, since the rest of the app can't call `rencal/native` directly, and export it through `api/index.ts`, or through `api/internal.ts` when only host orchestration needs it.

### Adding a setting

renCal's own settings live in its `config.toml`. `show_week_numbers` is a small one to copy:

1. Add the field and its default to `RencalConfig` in `native/crates/rencal-config/src/lib.rs`, above the tables.
2. Add its getter and setter to `native/src/routes/config.rs`, and wrap both in `api/settings.ts`.
3. In `stores/settings.ts`, add its signal and accessor, load it in `refreshConfig`, and add a setter that updates the signal, saves, then emits `rencal-config-changed`.
4. Add its control to a page in `features/settings/`. A new page also needs an entry in `NAV_ITEMS` (`SettingsSidebar.tsx`).

The time format, default calendar, default reminders and calendar directory are caldir's settings, shared with its CLI, and go through `native/src/routes/caldir/`. What the app only remembers for itself, such as the hidden sidebar, goes in `@/platform/local-storage`.

### Other changes that span directories

- `stores/events.ts` owns the event cache. `features/event-editor/editor-state.ts` selects an event or draft for editing. `features/agenda/agenda-state.ts` decides which loaded events to list, and `features/agenda/join-window.ts` decides when to offer Join.
- `features/event-drag/drag.ts` owns drag-to-create, rescheduling and resizing. Views register their day areas in `features/event-drag/day-hits.ts`.
- `features/shortcuts/command-dispatch.ts` runs every command, whether from a key, the palette, the menu or the CLI. The command IDs in `features/shortcuts/commands.ts` are shared by all of them: preserve them for user bindings and scripts.
- Updates: `nsh.json`'s `updater` reads `nsh-latest.json` from the latest GitHub release, `features/update/update.ts` drives the check and install, and `../scripts/write-update-manifests.sh` writes that manifest for a release, with the `latest.json` that moves Tauri installs over.

## Dependencies

ESLint checks imports between directories. The SDK build also checks transitive imports.

- The shell assembles the active view and features. Only `App.tsx` can import shell modules from outside the shell.
- Features may call each other's actions and read each other's accessors. The signals themselves stay private to the feature that owns them. When two features need the same standalone control, move it and its UI helpers to `ui/` (for example, `ReminderSelect`).
- `stores/` never import features, views, `ui/` or the shell. State that needs a feature belongs in one.
- `ui/` never imports features, views, stores or the shell. A control that follows a setting takes it as a prop, and its feature and the SDK each wrap it (`DatePicker`).
- `models/` import only each other and `platform/`, plus types from `rencal/native`. `models/event-time/` can't use even those, because the SDK ships it.
- `themes/` stays pure data with no app or `nsh` imports, because both the app and `website/` import `themes/manifest.ts`.
- Nothing `sdk/` reaches, directly or through other files, may import `stores/`, `features/`, `shell/`, `api/` or `dev/`, not even for a type.

## Conventions

- Imports are absolute (`@/`); relative only for same-directory siblings. No `any`.
- One owner per piece of state; read it through functions.
- Colors are theme tokens (`bg-selected`, `text-muted-foreground`). The one exception is event colors, from `ui/theme/event-paint.ts`, which come from data.
- Text takes a role, never a scale size: `typography.caption()` from `@/ui/theme` (the roles are in `ui/theme/typography.ts`) is the role's size with its face's font, case and weight, all from the theme. Weight or color classes go after it; `font-mono` is only for code. Bold and semibold go through `emphasis(face)`: Geist Mono has no bold, and GTK would fake one where the web drew regular. Radii go through tokens (`rounded-(--radius-md)`), because Ren's are 0.
- Control sizes go through tokens: `h-(--control-height)`, `p-(--layout-padding)`.
- Backend access goes through `@/api` (or `@/api/internal`), never `rencal/native` directly; ESLint enforces this.

## NSH conventions

- A component runs once. Read props and signals in JSX or closures, never destructure props or read them in the body. In `Each` and `List`, items are accessors: `row().title`.
- Give state one owner. Derive values with accessors or `computed`, and use `linkedSignal` for an editable value that resets with its source. Change state in the action or event handler that caused it. Keep `effect` for work like focusing a field or binding keys, with cleanup when needed.
- Use `resource` or an async `computed` for loads tied to reactive inputs. NSH drops superseded results and keeps the last value during a refresh or when the source is disabled. Check the source and load state before offering a result for selection.
- Read the output of focused tests for signal writes in effects or component bodies. Trace the owner of the write. Avoid wrapping state synchronization in `untracked` to silence a warning.
- `List` cells are recycled: no per-row signals, no `const x = row().y` at the top of the row.
- `<If>` for branches with state, `<Each key=...>` for lists; `cond && <X/>` and `.map` rebuild.
- All text goes in `<Text>`; a bare string or number in a `View` shows nothing and passes every tool.
- Text color doesn't default to the theme: it inherits from a parent with `text-*`. The root sets `text-foreground`.
- `numberOfLines` is a style: use `line-clamp-1` or `truncate`.
- `Image` takes `src`; `onLayout` gives `{ bounds: { origin, size } }`.
- `signal(..)`, `spawn` and other runtime calls panic in a synchronous `#[module]` member (`no reactive runtime`). Make the member `async` or take `cx`.
- `Intl` needs `new`, and only knows the device's zone and UTC. Use `Temporal` from `@/platform/temporal` for dates and named zones. There's no `Temporal`, `window`, `document` or `localStorage` (`@/platform/local-storage` has its surface).
- `List` keeps every size it measured, so after a resize its offsets are no longer multiples of a uniform item size. The month and week tracks are a `Scroll` with `views/shared/track-window.ts` instead, which also keeps item math exact for snapping and hit tests.
- A view's position comes from `measure()`; day hit testing is `features/event-drag/day-hits.ts`, fed by each view from its scroll offsets. Mouse drags go to responders, finger drags to the scroll views around them, so `app.drag` headless only reaches a responder across a scroll view's axis.
- A view with `onWheel` and no pan axis in its `panActivation` takes every wheel over it from the scroll views around it, touchpad gestures too, with raw deltas and no momentum, so following them by hand feels jagged. Scrolling that only has to stop on a row wants the scroll view's own `snapToInterval`, as the month has. An `Overlay` hears Escape along with the dialog above it.
- Settings is a `<Window kind="dialog">` (`features/settings/SettingsWindow.tsx`), rendered from the app's one engine: it reads the same stores, with no syncing between windows. Escape goes to its own dialogs first, then closes it. `currentWindow()` only works while rendering; `focusedWindow()` says which window has the keys (`settingsFocused` keeps the calendar's keys out of Settings). Headless tests run as iOS unless `open` names a desktop `platform`, and `<Window>` renders nothing off desktops.
- A signal made in a component throws `not a live signal` once the component has gone: after `await`, never write one past `onClose()`. No `finally { saving.set(false) }` in a dialog.
- No `capabilities` key doesn't mean `fs`: `fs/promises` refuses every path until `capabilities.fs` grants it, and declaring the key limits everything else. The backend reads files; `Backend.pickPath` shows the system's file dialog. `Picker.pickFiles` gives a file's bytes but no path, and picks no folders, so it doesn't replace it.
- On desktops Tab stops at every enabled `Input`, ignoring `focusable={false}`: keep a hidden or inert field out with `disabled`. A ref's `focus()` still works on it there.
- On Linux a ref's `focus()` does nothing until the input is on screen, so one in a just-opened `Overlay` misses even after a `setTimeout`. Use `autoFocus`, which waits for the input to show.
- On Linux Tab follows GTK's focus chain across the window, so an `Overlay` isn't next after what opened it. `onFocus` / `onBlur` are only a view's own: for focus coming into or leaving a subtree, use `onFocusIn` / `onFocusOut` on a view around it.
- On macOS NSH 0.10.1 misses clicks on native text fields inside an anchored `Overlay`'s panel (the event popover): `window_root_for` in `nsh-platform-macos`'s `input.rs` knows no overlay panels, so its hosted-press monitor drops them. The first click doesn't focus, and a combobox never opens on a click. Fixed upstream in longbridge/nsh#7024, released in 0.11.0 but not yet verified here. `features/event-editor/field-presses.test.tsx` (`just test-native`) catches it; drop this note once it passes on macOS.
- On macOS an anchored `Overlay` is a panel of its own. `autoFocus` there loses track of the focus as the panel shows, and a field under any transform, an identity one included, gets no `keymap` keys: drop an animation's style once it has played.
- Mounting a view next to a focused `Input` (an `<If>` sibling in its parent) as it changes takes the keys after that change from the field, though it reports no blur. Keep such views mounted and hide them (`ComposeEventInput`'s outline and clear button).
- Only `Input` reports keys, without modifiers. To capture a keystroke, bind them all (`features/settings/shortcuts/key-capture.ts`).
- `style={{ display: "flex" }}` makes a view a row, like the `flex` class: write `flex-col` too.
- `Command`'s `renderItem` content sits in a host a `flex-row` item would shrink to fit: keep `itemClass` a column (`ui/command.tsx` does).
- `keymap` consumes every key it fires for, whatever the handler does, and `passThrough` lets every press go on as well, so neither makes a key conditional. A key whose command won't run must not be bound: `GlobalShortcuts` rebinds as the app's state changes. A focused control that isn't a text field (a date, a select) counts as not editing, so a `notEditing` binding still takes its keys: the event keys on Tab are off while the sidebar's draft card is open (`offWhileDrafting`).
- `List` matches rows by identity, so rows must keep their objects across reloads (`keepUnchangedRows` in `features/agenda/agenda-rows.ts`). `scrollToIndex` goes by the sizes it has: scroll again once the rows are measured.
- `rencal` (`native/src/bin/rencal`) is a binary of its own: `cargo build --release --bin rencal` in `native/`, shipped next to the packaged `renCal`, which it starts for anything that isn't its own subcommand.
- `tsconfig.json` must keep its `include` and restate NSH's `paths`; without them `nsh check` silently checks nothing.
- Tests import from `nsh/test`.
