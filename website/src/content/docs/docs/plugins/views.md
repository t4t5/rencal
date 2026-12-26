---
title: View plugins
description: Build a custom calendar view for renCal on Linux and macOS and ship it alongside a Tauri view.
---

View plugins add a calendar layout to the view switcher. The NSH app runs them on Linux and macOS. The older Tauri app loads React views.

## Build a view

Use Node 22.12 or later, pnpm and the NSH 0.11 CLI. Start a plugin directory with a `rencal-plugin.toml` file. Replace `alice` with your GitHub username in lowercase.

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

Run the SDK in that directory to generate `nsh.json` and `tsconfig.json`. The CLI preserves existing configs. If you used an earlier NSH version, change the `nsh` field in your plugin's `nsh.json` to `"~0.11"`.

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 init
```

Add an `App.tsx` beside the manifest.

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

The view follows the selected date. Its range starts on that date and ends just before the next one. The count includes events from visible calendars and excludes drafts and drag previews.

```sh
pnpm dlx @rencomputer/rencal-sdk@0.5.0 check
pnpm dlx @rencomputer/rencal-sdk@0.5.0 build
```

[Load the checkout locally](/docs/plugins/create/#test-it-locally) and choose **Count** from the view switcher. After rebuilding, switch away and back to reload it. The [SDK](https://www.npmjs.com/package/@rencomputer/rencal-sdk) also provides time zone helpers, navigation, event popovers and themed controls.

## Publish

Attach `count.nsh.js` from `dist/` to a [GitHub release](/docs/plugins/publish/). The SDK embeds imported images in the bundle. Use a unique filename for each view and keep each script within 2 MiB.

## Support Tauri during the transition

Keep the existing plugin and view IDs, compatible minimum version and React SDK 0.4.0. Add the NSH bundle to the same view.

```toml
[[contributes.views]]
id = "count"
name = "Count"
script = "dist/count.js"
css = "dist/count.css"
bundle = "dist/count.nsh.js"
```

Run the NSH commands from a new `nsh/` subdirectory. The SDK finds the parent manifest. Keep the React TypeScript project limited to its own source. Build React first, then NSH, and attach all the files in `dist/` to one release. Users keep their key bindings and saved view.
