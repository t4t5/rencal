/*
 * App-side calendar event types. Same shape as the RPC types in
 * `rencal/native`, but with RpcEventTime parsed into EventTime so app code holds
 * Temporal objects rather than strings. `api/wire/cal-events.ts` converts them
 * once, at the RPC boundary.
 *
 * CalendarEvent also carries `dateInfo` — numeric projections of start/end
 * (epoch ms, epoch-day integers, wallclock minutes). These are computed once at
 * construction time so the week/month layout hot loops can sort, group by
 * day, and place events without round-tripping through Temporal on every
 * render.
 */
import type { EventAvailability, EventStatus, ResponseStatus } from "rencal/native"

import type { EventConference } from "./conference"
import { computeEventDateInfo, type EventDateInfo, type EventTime } from "./event-time"

// Identical on the wire and in the app; re-exported so UI code never reads rencal/native.
export type { EventAvailability, EventStatus, ResponseStatus }

export interface EventAttendee {
  name: string | null
  email: string
  responseStatus: ResponseStatus | null
}

export interface Recurrence {
  rrule: string
  exdates: EventTime[]
  rdates: EventTime[]
}

export interface CalendarEvent {
  id: string
  recurringEventId: string | null
  summary: string
  description: string | null
  location: string | null
  url: string | null
  start: EventTime
  end: EventTime
  dateInfo: EventDateInfo
  status: EventStatus
  availability: EventAvailability
  recurrence: Recurrence | null
  masterRecurrence: Recurrence | null
  reminders: number[]
  organizer: EventAttendee | null
  attendees: EventAttendee[]
  conference: EventConference | null
  calendarSlug: string
  color: string | null
  updated: string | null
}

/**
 * Stable, app-wide identity for an event. An event's `id`
 * (`{uid}__{recurrenceId}` from the backend) is only unique *within* one
 * calendar — the same series subscribed via two calendars (e.g. an Outlook
 * account plus a WebCal mirror of it) yields two events with the same `id`.
 * Namespacing by `calendarSlug` keeps identity unique everywhere it's used as a
 * key: list keys, infinite-scroll dedup, and the active-event tracker.
 */
export function eventKey(event: Pick<CalendarEvent, "id" | "calendarSlug">): string {
  return `${event.calendarSlug}::${event.id}`
}

/**
 * Replace an optimistic create with the event returned by the backend.
 *
 * A reload may remove the optimistic row while createEvent is in flight. In
 * that case, append the created event so it is not missing until the next
 * reload. If the reload already fetched the created event, only remove the
 * stale optimistic row instead of introducing a duplicate.
 */
export function reconcileOptimisticCreate(
  events: CalendarEvent[],
  optimisticEvent: Pick<CalendarEvent, "id" | "calendarSlug">,
  createdEvent: CalendarEvent,
): CalendarEvent[] {
  const optimisticKey = eventKey(optimisticEvent)
  const createdKey = eventKey(createdEvent)
  const optimisticIndex = events.findIndex((event) => eventKey(event) === optimisticKey)
  const createdIndex = events.findIndex((event) => eventKey(event) === createdKey)

  if (createdIndex !== -1) {
    if (optimisticIndex === -1 || optimisticIndex === createdIndex) return events
    return events.filter((_, index) => index !== optimisticIndex)
  }

  if (optimisticIndex === -1) return [...events, createdEvent]
  return events.map((event, index) => (index === optimisticIndex ? createdEvent : event))
}

/** Remove an optimistic create after createEvent fails. */
export function rollbackOptimisticCreate(
  events: CalendarEvent[],
  optimisticEvent: Pick<CalendarEvent, "id" | "calendarSlug">,
): CalendarEvent[] {
  const optimisticKey = eventKey(optimisticEvent)
  const optimisticIndex = events.findIndex((event) => eventKey(event) === optimisticKey)
  if (optimisticIndex === -1) return events
  return events.filter((_, index) => index !== optimisticIndex)
}

/**
 * Return a copy of `event` with new start/end, recomputing the `dateInfo`
 * sidecar. Use this anywhere code mutates an event's date range so the cache
 * stays in sync.
 */
export function withDates(event: CalendarEvent, start: EventTime, end: EventTime): CalendarEvent {
  return { ...event, start, end, dateInfo: computeEventDateInfo(start, end) }
}
