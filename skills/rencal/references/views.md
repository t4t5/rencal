# Custom calendar views

Use NSH 0.10 and the renCal SDK 0.5.0 for Linux. Plugin views need a Linux host. For a Tauri installation, keep its 0.4.0 React SDK and follow the guide bundled with that version. Check the user's target before porting existing code.

## Create a view

Use a directory per plugin. Keep the lowercase GitHub owner in the plugin ID. Save `rencal-plugin.toml` at its root.

```toml
id = "alice.count"
name = "Event count"
description = "Count events on the selected day."
min_rencal_version = "0.11.0"

[[contributes.views]]
id = "count"
name = "Count"
bundle = "dist/count.nsh.js"
```

Use Node 22.12 or newer and the NSH 0.10 CLI on PATH. Generate the NSH and TypeScript configs once, then keep them in Git. The CLI preserves existing configs, so update the `nsh` field in an older plugin's `nsh.json` to `"~0.10"`. Ignore `.nsh/` and `dist/`.

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 init
```

Make `App.tsx` beside `nsh.json`. For multiple bundles use a separate `<view-id>.tsx` per view.

```tsx
import { activeDate, eventsInRange, mountView, typography } from "@rencomputer/rencal-sdk"
import { Text, View } from "nsh"

function Count() {
  const events = eventsInRange(activeDate, () => activeDate().add({ days: 1 }))
  const count = () => events().filter((event) => !event.transient).length
  return (
    <View class="flex-1 items-center justify-center bg-background text-foreground">
      <Text class={typography.display()}>{count()}</Text>
    </View>
  )
}

mountView(Count)
```

## Design and data

Read [this version's SDK](https://github.com/t4t5/rencal/tree/main/app/sdk) for the exact exports and event types. The CLI also puts them in `.nsh/sdk/sdk/index.tsx`. Import only from `@rencomputer/rencal-sdk`, `nsh` and your own modules. The host supplies calendar context, theme, time zones and the clipboard. Avoid browser APIs, React, CSS files and direct access to the backend.

- NSH components run once. Read accessors inside JSX, closures and `computed`. Use `<If>` for conditional subtrees and `<Each of={events()} key={event => event.key}>` for lists. Its child receives an accessor, so read `event().summary`. Put text inside `<Text>`.
- Call `eventsInRange(start, end)` once in the mounted view. Both arguments are accessors returning SDK `Temporal.PlainDate` values. The end is exclusive. Events overlap the range, including events starting earlier. The returned accessor follows visible calendars, edits and selection.
- `event.firstDay` and `lastDay` are inclusive in the viewer's zone. `start.kind === "date"` means all day. Use `formatTime(event.start, displaySettings().timeFormat)` for timed events. Draw drafts and drag previews but exclude `transient` events from counts.
- Follow `activeDate()` for navigation, `today()` for the real day and `onNavigate` to bring a selected date back into view. Use `goToDate(date)` to change selection. Use `openEvent(event, ref)` with a `ViewRef` or `openEventAt(event, pagePosition)` with a canvas press.
- View switches recreate the engine. For work in progress, read `initialSession()` once on mount and use `saveSession(text)` to keep a small draft in memory until renCal quits.
- Use theme classes like `bg-background text-foreground`, SDK typography roles and controls, and `event.paint.color` for markers. Respect `event.selected` and `dimmed()`.

## Check, build and share

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 check
pnpm dlx @rencomputer/rencal-sdk@0.5.0 build
```

Test the built bundle in renCal with a local plugin path. After rebuilding, switch views and back. The host runs the bundle in its own engine. A standalone NSH window has no calendar context. Check day changes, empty ranges, light and dark themes, event popovers and resizing.

Attach the generated JavaScript file to a stable versioned GitHub release. The builder embeds imported images. Each script must fit in 2 MiB. Use distinct filenames across views.

When porting a React plugin, preserve the plugin ID, view ID, `script`, optional `css` and original compatible minimum for the dual release. Add `bundle` alongside `script`. Run the NSH commands under `nsh/` with its own configs and entry. Limit the React tsconfig to its own source. Build React first and NSH last, then attach all outputs to the same release.
