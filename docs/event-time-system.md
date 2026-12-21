# renCal event time system

renCal stores calendar event times in the shape calendar formats actually use, instead of forcing everything into UTC.

## Model

Frontend app code uses `EventTime` from `@/models/event-time`:

```ts
type EventTime =
  | { kind: "date"; value: Temporal.PlainDate }
  | { kind: "datetime_utc"; value: Temporal.Instant }
  | { kind: "datetime_floating"; value: Temporal.PlainDateTime }
  | { kind: "datetime_zoned"; value: Temporal.ZonedDateTime }
```

Meanings:

- `date`: all-day date, no clock, no timezone.
- `datetime_floating`: wall-clock date/time with no timezone.
- `datetime_zoned`: wall-clock date/time plus an IANA timezone, e.g. `09:00 Europe/Stockholm`.
- `datetime_utc`: a true UTC instant.

Most scheduled events should be treated as wall-clock time. A recurring 09:00 meeting in `Europe/Stockholm` should remain 09:00 across DST changes; the UTC instant is only a derived projection.

## Data flow

The same model crosses the stack:

1. Rust/caldir event times on disk.
2. `RpcEventTime` through the typed NSH native module.
3. Frontend `EventTime` in app code.

Conversion happens at the frontend boundary in `app/api/wire/`: `cal-events.ts` converts whole events using `event-time.ts`. Normal UI code should use `CalendarEvent`, `Recurrence`, and `EventTime`, not raw RPC event time strings.

## Viewer timezone

The app gets the viewer's IANA zone from the native timezone module. `app/native/src/watchers/tz.rs` watches for changes. `app/stores/clock.ts` updates the reactive `viewerTzid()` and `currentDay()` values. Use `getViewerTzid()` and `today()` outside reactive code, and `dateInViewerZone(et)` to project an event onto the viewer's calendar.

## Rules

Calendar days in app state, props and helpers are `Temporal.PlainDate` from `@/platform/temporal`. Use an ISO `YYYY-MM-DD` date key for lookups. Use helpers from `@/models/event-time` for construction, display, arithmetic, edits, ranges, and ordering.

Use JS `Date` only at third-party boundaries such as chrono-node and rrule. Convert calendar days from those APIs with `jsDateToPlainDate` in `event-time/js-date.ts`.

Never use these on event start/end values:

- `.toISOString()`
- `.toLocaleString()`
- `parseISO(...)`
- `new Date(string)`

Do not add an `allDay: boolean`; `kind: "date"` already encodes all-day events.

Ordering projections such as `instantForOrdering(et)` stay internal to event-time. Do not use them as the source of truth for edits or recurrence.

When changing an event range, use `withDates(...)` from `app/models/cal-events.ts` so the cached `dateInfo` projection is recomputed.

## Event timezone

`eventTzid(et)` is the zone an event's wallclock is stored in: the event's own zone for `datetime_zoned`, otherwise the viewer's zone (floating and UTC values are edited in the viewer's clock). The timezone row in the event editor only appears when that zone differs from the viewer's, or after the user asks for it via "Add timezone".

An event stored in another zone opens showing the viewer's clock (`withRangeViewerZone`: same instants, viewer's zone) with the time, date, and zone inputs locked, so an edit can't land in a zone the user isn't looking at. The zone row names the viewer's zone while locked, since that is the zone the shown times are in. Its switch button ("Switch to event's time zone to edit") flips the inputs to the stored wallclock and zone and unlocks them; the same button switches back. `DateTimeSelect` keeps this as the unlocked zone rather than a boolean so another event's zone starts locked even when the editor stays mounted between events.

Picking a zone calls `withEventTimeZone` / `withRangeTimeZone`, which keep the entered wallclock and change the instant: `09:00 Europe/Stockholm` becomes `09:00 Europe/London`, as on a Google/Apple Calendar form. A zone the user just picked is unlocked. `withViewerZone` / `withRangeViewerZone` are the opposite conversion (same instant, viewer's clock), used for seeding drafts and for the locked display above. Zone labels come from `timeZoneCity` and `timeZoneOffsetLabel`, e.g. `GMT+1 London`, with the offset evaluated at the event's date so DST is right.
