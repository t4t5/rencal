---
title: Install plugins
description: Add community views, themes and calendar providers to renCal.
---

Plugins add [views](/docs/plugins/views/), **themes** and **calendar providers** to renCal. Find them in the [plugin directory](/plugins/).

The NSH app supports plugin views on Linux and macOS. If an installed view disappears after moving from Tauri, check **Settings → Plugins** for an update. A React-only release needs an NSH bundle before it can appear in the view switcher.

## In your config

Your installed plugins are stored in `~/.config/rencal/plugins.toml`, which makes them easy to keep in your dotfiles:

```toml
plugins = [
  "t4t5/rencal-theme-gruvbox",
  "t4t5/caldir-provider-tuta",
]
```

On Linux, you can also install plugins from the terminal:

```sh
rencal plugin install t4t5/rencal-theme-gruvbox
```
