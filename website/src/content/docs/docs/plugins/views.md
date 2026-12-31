---
title: View plugins
description: Build a custom calendar view for renCal on Linux and macOS and ship it alongside a Tauri view.
---

A view plugin adds a layout to renCal’s view switcher. The SDK gives your view the selected date, events from visible calendars, themed controls and the built-in event popover.

## Build a view

Follow the [SDK tutorial](https://github.com/t4t5/rencal/blob/main/packages/sdk/README.md#first-view) to build **Count**, a view that shows how many events fall on the selected day. The tutorial includes the manifest, the NSH component and the commands to check and build it.

[Load the checkout locally](/docs/plugins/create/#test-it-locally) and choose **Count** in the view switcher. Change the date or hide a calendar to see the count update. After rebuilding, switch away and back to reload your view.

## Publish

Attach the JavaScript bundle from `dist/` to a [GitHub release](/docs/plugins/publish/). For **Count**, the file is `count.nsh.js`. The SDK embeds imported images in the bundle. Use a unique filename for each view and keep each script within 2 MiB.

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
