# renCal view SDK

Build a calendar view for renCal on Linux and macOS with NSH 0.12, Node 22.12 or later and pnpm. SDK 0.5.0 targets renCal 0.11.0 and later. Use SDK 0.4.0 for React views on Tauri.

## First view

Build a view that counts events on the selected day. It follows the date as you navigate and counts events from visible calendars, excluding drafts and drag previews.

Create a directory and save this as `rencal-plugin.toml`. Replace `alice` with the lowercase GitHub owner.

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

Generate `nsh.json` and `tsconfig.json` once. The CLI preserves existing configs. If you used an earlier NSH version, change the `nsh` field in your plugin's `nsh.json` to `"~0.12"`.

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 init
```

Create `App.tsx` in the same directory.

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

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 check
pnpm dlx @rencomputer/rencal-sdk@0.5.0 build
```

The build writes `dist/count.nsh.js`. The CLI stages the runtime under `.nsh/sdk` on every invocation. Ignore `.nsh/` and `dist/` in Git. You can also install the SDK with `pnpm add -D -E @rencomputer/rencal-sdk@0.5.0` and use `pnpm exec rencal-sdk` for these commands.

Add the checkout's absolute path to the `plugins` array in `~/.config/rencal/plugins.toml`. Open **Count** in renCal's view switcher. After rebuilding, switch away and back. The plugin runs inside renCal and depends on its calendar context and time zone support.

## API

The [SDK source](https://github.com/t4t5/rencal/tree/main/app/sdk) documents all exports. Components run once. Read accessors in JSX, callbacks or `computed`. Call `eventsInRange` once per view with an inclusive start and exclusive end. Use `event.key` for identity, `event.paint` for colors and `openEvent(event, ref)` to show the built-in popover. Use `openEventAt(event, pagePosition)` for a canvas. `goToDate(date)` updates renCal's selection.

Switching views destroys the plugin engine. Use `saveSession(text)` for a small draft and read `initialSession()` once when mounting. The host keeps up to 65,536 characters per view in memory until the view is removed or renCal exits. Pass `null` to clear the draft.

Use `requestCopy(text)` after a user action to preview up to 65,536 characters of plain text. renCal writes the message only if the user confirms. Views cannot read the clipboard.

## Publish

For multiple views, put a `<view-id>.tsx` entry per bundle beside `nsh.json`. Each bundle needs a distinct `dist/*.js` path. The builder inlines imported SVG, PNG, JPEG, WebP and GIF images. Each script must fit in 2 MiB. Attach the built files by basename to a stable GitHub release with a version tag. The manifest comes from that tag's commit.

To support Tauri too, keep the React project's SDK 0.4.0, `script`, optional `css`, view ID and compatible minimum version. Add `bundle = "dist/count.nsh.js"` to the same view. Run the NSH commands in a new `nsh/` directory under the React project. The CLI finds the parent manifest and writes to its `dist/`. Build React first and NSH second, then attach all three files. Tauri loads the script and NSH loads the bundle.
