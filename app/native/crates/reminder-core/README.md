# Reminders

The [reminder loop](src/lib.rs) checks Caldir at startup and every minute. It skips cancelled events and invitations the calendar account declined. The release app runs the loop unless the Linux user service is active. Debug builds leave the service alone.

## Trigger times

Reminders can fire from **4 weeks before** to **24 hours after** the start. The event scan extends by those offsets to include every trigger in the catch-up window.

`compute_trigger_time` resolves the start with `event.start.to_local_tz(&Local).with_timezone(&Utc)` and subtracts `minutes_before_start`. Negative offsets fire after the start. Floating times follow the host’s clock. All-day events start at local midnight, so a one-hour reminder fires at 23:00 the previous day.

## Catch-up

Each check considers only the latest trigger per occurrence in `(now - 4h, now]`. A late sync can still deliver a reminder within that window.

The app and daemon share a [delivery cache](src/delivered_cache.rs) at `rencal/delivered-reminders.json` under the system cache directory. Each check skips pairs of `event.event_instance_id()` and UTC trigger time already in the cache. Moving an event can produce a new trigger. Losing the cache can cause repeats.

Checks record eligible reminders even when notifications are disabled, so turning them back on won’t replay them.

## Delivery and testing

- **Linux** uses `notify-send`. The [app](../../src/notifications/linux.rs) enables the [systemd user service](../notifierd/rencal-notifierd.service) on first launch if installed and disabled. The [daemon](../notifierd/src/main.rs) runs throughout the graphical session and exits on binary replacement so systemd restarts it after upgrades. Use `just install-notifierd` and `just uninstall-notifierd` for local builds, and `just notifierd-logs` for the journal.
- **macOS** uses [UNUserNotificationCenter](../../src/notifications/macos.rs). NSH forwards clicks to renCal, which queues event links until the backend is ready. With `APPLE_SIGNING_IDENTITY` set, run `SKIP_NOTARIZE=1 just package-macos` and open `app/target/macos/bundle/macos/renCal.app`.
- **Windows** sends [reminders](../../src/notifications/windows.rs) to NSH as native notifications. The event link doubles as the notification ID so a click can open the same occurrence even after a restart. Closing the main window leaves the release build running in the system tray. **Quit renCal** stops reminders until the next launch.

`just test-notification` creates a real event in the active calendar with a reminder due in about a minute. Keep the app open unless the Linux daemon is running.
