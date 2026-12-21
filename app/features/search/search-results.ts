import type { CalendarEvent } from "@/models/cal-events"
import { getViewerTzid } from "@/models/event-time"
import { withNearestOccurrence } from "@/models/rrule-utils"
import { Temporal } from "@/platform/temporal"

/** Normalize recurring masters, then rank every result by its displayed date. */
export function prepareSearchResults(
  events: CalendarEvent[],
  now: Temporal.Instant = Temporal.Now.instant(),
): CalendarEvent[] {
  const nowMs = now.epochMilliseconds
  const viewerNow = now.toZonedDateTimeISO(getViewerTzid()).toPlainDateTime()

  return events
    .map((event) => withNearestOccurrence(event, viewerNow))
    .sort((a, b) => Math.abs(a.dateInfo.startMs - nowMs) - Math.abs(b.dateInfo.startMs - nowMs))
}
