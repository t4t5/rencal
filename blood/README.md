# renCal in Blood

This Linux desktop port uses Blood 0.0.24, GTK 4, and the Blood implementation of Caldir. It runs without NSH, Rust, a webview, or a separate Caldir CLI. The original NSH app and its release process are unchanged.

## Try it

From the repository root run `just blood-demo` on a graphical desktop. This uses the same five disposable calendars as the NSH demo, generated for the current week by [mock-caldir.py](../scripts/mock-caldir.py). It isolates the configuration and provider storage, disables account setup, and removes its fixtures on exit. The build uses Python 3 and the host's IANA zoneinfo files to embed Caldir's time-zone fallback. The build uses Fontconfig and librsvg’s `rsvg-convert` for the shared font and icons. The Nix shell includes these dependencies.

The scripts use Blood on PATH when available and otherwise enter [the Nix shell](shell.nix). The default checkout is `/home/t4t5/.worktrees/caldir/blood`. Set `CALDIR_BLOOD` to a different checkout of that branch if needed. The build reads commit `77768e07ffc307142c783065dd845939c029410c` with `git archive`. Override `CALDIR_REV` to test a compatible commit. Uncommitted upstream changes are excluded. The first build needs network access to populate the Nix and Blood package caches. The Nix compiler derivation targets x86-64 Linux.

| Command | Result |
| --- | --- |
| `just blood-demo` | Build and launch against disposable ICS files |
| `just blood-test` | Check and lint Blood, run native tests, exercise a local provider, and drive GTK in Xvfb |
| `just blood-test-wayland` | Build the optimized app and test keyboard input and Mako notifications on a private Sway compositor using Nix |
| `just blood-build` | Build an optimized executable, desktop entry and icon in `target/rencal-blood/` |
| `target/rencal-blood/renCal --root /path/to/copy` | Open an existing directory containing one folder per calendar |
| `target/rencal-blood/renCal` | Open the configured Caldir directory, defaulting to `~/caldir` |

**Use a disposable copy while evaluating this port.** An edit or deletion immediately changes the selected calendar on disk. Sync is manual and can change remote events. A copy that includes `.caldir/config.toml` can still point to the original remote. Use the demo for fully local testing. Avoid simultaneous edits from other clients. Blood's lock is shared with the Blood implementation of Caldir only.

The local desktop entry uses the absolute build path. To expose its icon and metadata during a desktop session, include `$PWD/target/rencal-blood/share` in `XDG_DATA_DIRS`. The demo sets this for the app. The Nix-built binary links GTK from the local Nix store. It is not a portable distribution archive.

## Using the calendar

| Input | Action |
| --- | --- |
| D, W, M, Y | Day, week, month and year |
| H / L, K / J or arrows | Move one day or week |
| Ctrl+U / Ctrl+D, Page Up / Page Down | Move a month or one current view period |
| T, period | Today or go to a date |
| C, A | Compose in the sidebar or add on the selected date |
| Tab, Shift+Tab | Select the next or previous agenda event |
| Enter, Shift+D | Open or duplicate the selection |
| Delete, Ctrl+Delete | Request deletion of the selection or the open event. Confirm before deletion |
| Slash, Ctrl+K | Search or open commands. Arrows select and Enter opens |
| Ctrl+B, G | Toggle sidebar or cycle calendar groups |
| Ctrl+comma, Ctrl+Shift+T | Settings or next palette |
| I, S, Ctrl+R | Invitations, review sync, reload from disk |
| Ctrl+S, Escape, ? | Save, close the current form, show shortcuts |

**Create an event** with C or the plus button. Try `Lunch with Sarah tomorrow at 1pm for 45m`, `Run every friday at 4pm to 5pm in Hyde Park` or `Holiday from june 15 to june 18`. Check the preview and press Enter to save. Escape cancels a new draft. When the sidebar is hidden, C opens the same form as A. A starts after the last timed event on the selected day, falling back to the current hour.

**Edit an event** by clicking it or opening a search result. Tab puts the caret at the end of the title. **Escape and clicking outside save changes to an existing event.** To abandon edits use the three-dot menu and choose Discard. This menu also has Duplicate and Delete. Use the calendar button in the date field to pick a date, or choose End date for a multi-day span. All-day end dates are inclusive in the form and exclusive on disk. Existing times display in the local zone and retain their UTC, floating or named-zone representation when edited.

Enter comma-separated reminders such as `15m, 1h`. Type a participant's name or email, use Up and Down to navigate contacts from local events, and press Enter to add one. Click a pending participant to remove them. Adding an attendee writes an ICS property locally. Invitation delivery depends on the calendar provider. Choose a repeat frequency for a new or nonrecurring event. Every sets the interval and Count limits the number of events. For repeating events choose Only this event or All events when saving or deleting. Edit series opens the original meeting. Detached exceptions are independent. Deleting a series with exceptions is blocked to avoid orphaning them.

**Navigate and drag** in the main calendar. Scroll Month by week or use the mini calendar to choose a day. Double-click an empty day to start after the last timed event or at 08:00. Drag across days to create an all-day event. In Day or Week, click to select a day, double-click to create on the hour or drag over quarter hours. Right-click for contextual actions. **Dragging a regular event or resizing its top or bottom edge saves immediately.** A recurring event opens for review. Click the time gutter heading to add up to two extra clocks. Below 768 logical pixels the agenda fills the window.

**Customize** under Settings. Calendars controls visibility, groups and import. Switch saved groups from the toolbar or cycle with G. Use Reminders to set the default delay and enable notifications. Choose a theme from its preview or type `theme` in the command palette. Shortcuts allows rebinding the main actions and restoring defaults.

**Connect an account** from Settings → Accounts. Provider binaries named `caldir-provider-NAME` must be on PATH. Account setup asks for the provider's fields or opens the browser for sign-in. Select the calendars to connect and press S to review changes. The sync worker checks the local and remote revisions against the preview before applying that calendar. A multi-calendar sync can partially succeed. If a provider request is interrupted, inspect Caldir's pending push marker and reconcile before retrying, as described in the Caldir checkout's `blood/README.md`.

## Implementation

- [rencal/](rencal/) holds the Blood application, windows, commands, keyboard handling, event editor, calendar layout and hit regions. It indexes appointments by civil day. The loaded interval covers the selected year and its two neighbors. Search, agenda and in-process reminders use this interval.
- [planner/](planner/) is a standalone MIT Blood package for overlapping events, drag selections, agenda traversal, week numbers and month scrolling.
- [chroma/](chroma/) is a standalone MIT Blood package for sRGB and OKLab color calculations. [themes.py](themes.py) reads the same theme files as the NSH app. The build also shares its Geist Mono font and SVG icons.
- [gtk/](gtk/) is an independent MIT Blood package with a C bridge to GTK, GLib, Cairo and Pango. The GTK loop delivers actions to Blood. Native controls handle focus, IME, text fields, dates, selection, scrolling, file dialogs, notifications and launching links. Blood lays out the calendar surfaces. Individual painted appointments lack separate accessibility nodes.
- [desktop.blood](desktop.blood) and [account.blood](account.blood) extend Caldir inside a generated workspace. [agenda.patch](agenda.patch) exposes the end instant, source revision, time kind and recurrence information and separates document loading from expansion. Only build copies change. A bad file can be skipped for display while writes and sync retain strict checks.
- The main window uses a directory monitor. Separate Blood worker processes handle provider sign-in and sync. Preferences and groups live under `$XDG_CONFIG_HOME/rencal-blood/` or `~/.config/rencal-blood/`, keyed by the calendar root. No NSH settings are rewritten.

[Omashop](https://github.com/ferdousbhai/omashop) informed the Omarchy palette, shortcut-driven navigation and use of desktop notifications. [Bloodhound](https://github.com/SphericalKat/bloodhound) provided an example of drawing dense data directly in a native Blood app. [Blood's own UI example](https://github.com/anomalyco/blood#native-apps) separates state transitions from drawing. This implementation uses GTK's platform controls and drawing areas so it can run on the same Linux toolkit as renCal and on a CPU-only test display.

## Verification and limits

The tests use private directories, a simulated account and a local provider. The GTK suite drives the compiled binary with real X11 keyboard and mouse events. It captures `month.png`, `week.png`, `day.png`, `year.png`, `compose.png`, `search.png`, `editor.png`, `occurrence.png`, `contacts.png`, theme and settings screenshots under `target/rencal-blood/screenshots/`. Testing needs a loopback socket for Caldir's sign-in listener and an Xvfb display. The Wayland test uses its own runtime directory and D-Bus session. It saves an event by keyboard and checks that Mako received a real reminder. No test uses personal credentials.

This is an experimental Linux build. Real provider login and sync still need verification with actual services. The desktop tests use headless compositors and CPU rendering. Reminders run while the app is open. The separate background daemon, NSH view plugins, the remote-control CLI, automatic updates and macOS packaging are outside this port. Natural-language parsing covers common English suffixes. Complex repeat rules, removing existing attendees and moving saved events between calendars are not supported by the form. Caldir's experimental recurrence and provider limitations also apply.
