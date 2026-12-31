# Custom calendar views

For Linux and macOS use Node 22.12+, NSH 0.12 and renCal SDK 0.5.0. Check the target before porting an existing view. Tauri uses React SDK 0.4.0.

## Create a view

See the [SDK example](https://github.com/t4t5/rencal/blob/main/packages/sdk/README.md#first-view). For a new plugin, give `rencal-plugin.toml` an `id`, `name`, `description` and `min_rencal_version = "0.11.0"`. Each `[[contributes.views]]` needs its own `id`, `name` and `bundle = "dist/<view-id>.nsh.js"`.

Run once in the plugin directory.

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 init
```

Keep `nsh.json` and `tsconfig.json` in Git. Ignore `.nsh/` and `dist/`. The CLI preserves existing configs, so set `"nsh": "~0.12"` when upgrading.

Call `mountView(YourComponent)` in `App.tsx` beside `nsh.json`. For multiple views, use a separate `<view-id>.tsx` per bundle.

## Design and data

Read [this release’s SDK](https://github.com/t4t5/rencal/tree/main/app/sdk) or `.nsh/sdk/sdk/index.tsx` for types and exports. Import only from `@rencomputer/rencal-sdk`, `nsh` and your own modules.

- Components run once. Read accessors in JSX, closures or `computed`. Use keyed `<Each>` with `event.key`, read rows as `event()` and put text in `<Text>`.
- Call `eventsInRange(start, end)` once with two `Temporal.PlainDate` accessors. The end is exclusive. An event’s `firstDay` and `lastDay` are inclusive. Draw `transient` events but exclude them from counts.
- Follow `activeDate()` and `onNavigate`. Use `goToDate` for navigation and `openEvent` or `openEventAt` for popovers. Use SDK typography, theme tokens, `event.paint` and the user’s time format.
- Switching views recreates the engine. Restore drafts with `initialSession()` and persist them in memory with `saveSession(text)`.

## Check and publish

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 check
pnpm dlx @rencomputer/rencal-sdk@0.5.0 build
```

Test in renCal with a local plugin path. Switch away and back after rebuilding. Check date changes, empty ranges, light and dark themes, popovers and resizing.

Attach each bundle to a stable versioned GitHub release. Use unique filenames and keep each script within 2 MiB.

For a dual release, preserve both IDs, `script`, optional `css` and the existing minimum version. Add `bundle` to the same view. Build React first, then run the NSH commands in a separate `nsh/` subdirectory. Attach all outputs to the same release.
