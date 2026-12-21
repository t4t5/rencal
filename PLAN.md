# Reorganise renCal for contributors

Make it easy to find the code for a change. Keep behaviour, command IDs and the plugin SDK stable. Retire `app/components/` and `app/lib/` as their contents move to their owners.

## Where code belongs under `app/`

- `shell/` assembles the window, sidebar, header and overlays. It decides where the sync indicator appears.
- `views/` owns switchable calendar views, their manifest, plugin host and shared grid layout. Day and week share `week/`, including `TimeZoneControls.tsx`.
- `features/` contains one directory per capability. Keep UI, state, helpers and tests together. For example, `sync/` owns the indicator, confirmation dialog and sync logic. Other areas include agenda, compose, event-editor, event-drag, ics-import, invites, search, settings, shortcuts and update.
- `stores/` owns shared application state such as loaded events, visible calendars, the clock and preferences. A feature keeps its own state even when other features call its actions.
- `models/` defines calendar values and their rules, including event identity, recurrence, event-time arithmetic, calendar groups and `DateRange`.
- `api/` wraps the Rust bridge and converts wire data. Preserve the public and internal entry points.
- `platform/` holds shared infrastructure with no feature owner, such as local storage, logging, `temporal.ts` and the plugin-safe `Zones` bridge it runs on.
- `ui/` holds reusable controls such as the time zone picker, and what they share: `cn`, toasts, `calendar-prefs` and `event-paint`. Keep `themes/`, `icons/` and `fonts/` alongside it.
- `dev/annotate/` groups the overlay, state and inspection helpers.
- `native/` remains the Rust workspace. Move Linux and macOS distribution files and desktop icons into `packaging/{linux,macos,icons}/`.

## Dependency rules

- `models/` stays independent of UI, features, stores and the app API. When splitting `cal-events.ts`, keep event identity in `models/` and wire conversions in `api/`. When splitting `calendar-groups.ts`, keep group rules in `models/` and move `getStoredActiveGroup()` and `ACTIVE_GROUP_KEY` to `stores/calendar.ts`.
- App-only models may use type-only imports from `rencal/native`. Models the SDK imports directly or indirectly must avoid `rencal/native` entirely because the SDK builder follows type-only imports too.
- `ui/` never imports features, views, stores or the shell. Move the open-dialog counter from `stores/dialogs.ts` into `ui/`, since `dialog.tsx` updates it.
- Shared stores never import features. Move `stores/deep-links.ts` to `shell/` because it opens events through the agenda. Move command dispatch from `stores/commands.ts` to `features/shortcuts/` because it coordinates actions across features.
- Features can call each other's actions and read each other's accessors. The owning feature keeps its state private.
- `shell/` assembles views and features. Neither imports the shell.

## Migration

1. Delete `calendar-styles.ts`, `debug.ts` and `preload-data.ts` from `lib/`. Nothing imports them.
2. Move one area at a time, starting with sync. Keep tests beside their subjects. Update imports, annotation paths, contributor docs and ESLint boundaries as files move.
3. Extract `DialogFocus` into its own UI module so the SDK's `Button` no longer pulls in `dialog.tsx` and the open-dialog counter. Have `scripts/build-sdk.mjs` reject direct and transitive imports from `stores/`, `features/`, `shell/`, `api/` and `dev/`. Keep shared controls, grid layout, time helpers and the `Zones` bridge available to plugins.
4. Move packaging separately. Update scripts, Just recipes, CI, Nix and the notification icon lookup.
5. Run `just check` and focused `just test` cases after each move, and `just test-sdk` when it touches SDK code. Finish with one full `just test` run. Verify packaging on each target OS.
