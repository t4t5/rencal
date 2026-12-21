# Notifications

The reminder loop in `app/native/crates/reminder-core/` scans caldir for events with VALARMs, records delivered reminder keys and sends desktop notifications. Release builds start the loop in `app/native/src/lib.rs` unless the Linux systemd user service is already handling reminders. Development builds leave the installed service alone.

- On macOS, the signed application posts through `UNUserNotificationCenter` in `app/native/src/macos_notifications.rs`.
- On Linux, `rencal-notifierd` and the in-app fallback both use `notify-send`.

To exercise an installed build, `just test-notification` creates an event in the active calendar with a reminder due in one minute.

## Clicking a notification

Every reminder carries a `rencal://event?uid=...` link with a recurrence ID for individual occurrences. NSH handles opening and forwarding links to a running app.

- On macOS NSH owns the notification center's delegate. Reminders are not NSH's own notifications, so their clicks go to the foreign notification handler that `macos_notifications::install` registers from the native module's entry, on the main thread before launch. NSH holds a click that launched the app until the handler exists, and the handler holds the event URL until the backend has loaded, then queues it as a deep link. The URL also identifies the notification, so a later reminder for the same event replaces it.
- On Linux the default action opens the URL with `gio open` or `xdg-open`. Older versions of `notify-send` without action support still display the reminder.

### macOS testing

Notifications require a signed app bundle. With `APPLE_SIGNING_IDENTITY` set, run `SKIP_NOTARIZE=1 just package-macos` and launch `app/target/macos/bundle/macos/renCal.app`. Allow notifications when prompted.

## Why a daemon on Linux

The FreeDesktop Notifications spec only does immediate delivery — there's no OS-level scheduled
notification API like `UNUserNotificationCenter` (macOS) or `ScheduledToastNotification` (Windows).
So if rencal isn't running when a reminder is due, the reminder is lost. The catch-up window
(below) papers over short outages, but for "rencal was never launched today" or "user actually
quit the app on GNOME", you need a long-lived process. That's `rencal-notifierd`.

The daemon is a systemd user service tied to `graphical-session.target` — it starts when the user
logs into their graphical session and stops when they log out. Logs go to journald
(`journalctl --user -u rencal-notifierd -f`).

### Install paths

The deb, RPM and AUR packages install `/usr/bin/rencal-notifierd` and `/usr/lib/systemd/user/rencal-notifierd.service`. See `app/packaging/linux/package.sh`.

Self-installs from a checkout use `just install-notifierd`, which writes to
`~/.local/bin/rencal-notifierd` and `~/.config/systemd/user/...` instead. The
single `rencal-notifierd.service` template ships in deb/rpm as-is (with
`ExecStart=/usr/bin/rencal-notifierd`); the `just` recipe sed-substitutes
the path to `%h/.local/bin/rencal-notifierd` when installing for development.

### First-run enablement

systemd user units in `/usr/lib/systemd/user/` are _available_ but each user
still has to enable them. The packaged app calls
`enable_notifierd_if_needed()` on Linux — if the unit is visible but disabled,
it runs `systemctl --user enable --now rencal-notifierd.service`. So a fresh
package install + first launch of rencal is enough; users never need to touch
`systemctl` themselves. Already-enabled and not-found cases are no-ops.

### Upgrades

Package upgrades replace `/usr/bin/rencal-notifierd` but nothing restarts the
running daemon, which keeps executing the old binary. The daemon checks
`/proc/self/exe` every minute and exits non-zero once it points at a replaced
file, so `Restart=on-failure` starts the new one. Daemons from before that check
existed are restarted by the GUI on launch (`restart_notifierd_if_upgraded()`).
The daemon also reads only `notifications_enabled` from the config
(`ReminderSettings`), so a config written by a newer app still parses.

Uninstall with `just uninstall-notifierd` (self-install) or your package
manager (system install).

## Catch-up window and per-reminder dedup

Each tick scans triggers in `(now - 4h, now]` and fires any not yet recorded in
`~/.cache/rencal/delivered-reminders.json`. The cache key is
`(event.unique_id(), trigger_time_utc)` — fine-grained enough that:

- Repeated ticks within the catch-up window don't refire the same reminder (steady state).
- An event that lands in caldir _after_ a tick has already passed its trigger time still fires
  once — sync, manual create, or the file watcher picking up an external write. The earlier
  global-checkpoint model would have advanced past the trigger and silently dropped the
  notification; the cache is the only thing that can mark a reminder delivered.
- Moving an event produces a new trigger instant → new key → fires once at the new time.
  The stale entry sits in the cache until eviction.

The 4h cap bounds how loud a freshly-launched host gets after a long sleep — older triggers are
considered too stale to surface. The `>` on the left is exclusive so a reminder exactly at the
cap boundary doesn't fire (negligible in practice, just keeps the math clean).

Eviction drops entries whose trigger is older than the cap on every tick. They can never re-fire
(the scan window stops there), so retention is pure bloat.

A missing or corrupt cache file yields an empty cache rather than an error — at worst we re-fire
a few reminders, which is louder and recoverable, vs. silently swallowing them.

The cache file is shared between the GUI's in-process loop (used as a fallback on Linux when the
daemon isn't installed) and the daemon. Only one of them runs at a time on Linux thanks to the
daemon-detection check in `should_run_in_process_reminders()`.

### Notifications-disabled handling

When the user toggles notifications off, ticks still walk the cache and record eligible triggers
as delivered (without calling `notify`). This means re-enabling later doesn't dump the previous
4h of stale reminders — disabled means "I don't want these," not "queue them up for me."

## Supported reminder range

The loop honors reminder offsets from **4 weeks before** to **24 hours after**
the event start. Both bounds drive the `events_in_range` scan: we widen the
event-start scan by these offsets so that any trigger landing in the catch-up
window has its event loaded. Reminders outside the range are skipped with a
debug log — they wouldn't fire reliably anyway because the scan wouldn't cover
their event's start time.

The "after" side covers iCal `TRIGGER:PT...` alarms (e.g. Google's
`TRIGGER:PT8H` default for all-day events, which caldir parses as a negative
`minutes`); 24h is enough for "fire at HH:MM on the day of the event"
patterns. The "before" side matches Google Calendar's UI cap.

## Trigger times

Reminders resolve event start times to a UTC instant via
`EventTime::resolve_instant_in_zone(&Local)`, not `EventTime::to_utc` —
caldir-core documents `to_utc` as an ordering projection, and it gets two
cases wrong for our purposes:

- **All-day `Date`** resolves to local midnight on the host. A "1h before"
  reminder on a "today" all-day event fires at 23:00 yesterday _local_, not
  23:00 UTC.
- **`DateTimeFloating`** is interpreted in the host's local zone (RFC 5545
  floating semantics: "9am wherever you are"). A 09:00 floating event fires
  at 09:00 local on whichever host runs the reminder loop.

`DateTimeUtc` and `DateTimeZoned` already have an unambiguous instant and
pass through to caldir-core's `to_utc`.

## Per-event collapse

When multiple reminders for the same event fall in the same tick's window — typical on catch-up,
e.g. both "1h before" and "30m before" Lunch when the host launched after both fired — only the
one with the latest trigger time fires. In steady state, reminders for the same event fall on
different ticks so this is a no-op; on catch-up it collapses a stale stack into one notification
per event. The collapsed (latest) trigger is what gets recorded in the cache.

## Logs for bug reports

Launch the GUI from a terminal for diagnostics. On Linux, `just notifierd-logs` follows the systemd user service journal.
