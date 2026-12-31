/* Calendar events as the backend sends them, to and from the app's own. */
import type {
  CalendarEvent as RpcCalendarEvent,
  EventAttendee as RpcEventAttendee,
  RpcRecurrence,
} from "rencal/native"

import {
  type CalendarEvent,
  type EventAttendee,
  eventKey,
  type Recurrence,
} from "@/models/cal-events"
import { computeEventDateInfo } from "@/models/event-time"

import { rpcToConference } from "./conference"
import { fromRpcEventTime, toRpcEventTime } from "./event-time"

function normalizeAttendee(attendee: RpcEventAttendee): EventAttendee {
  return {
    name: attendee.name ?? null,
    email: attendee.email,
    responseStatus: attendee.responseStatus ?? null,
  }
}

export function rpcToRecurrence(w: RpcRecurrence): Recurrence {
  return {
    rrule: w.rrule,
    exdates: w.exdates.map(fromRpcEventTime),
    rdates: w.rdates.map(fromRpcEventTime),
  }
}

export function recurrenceToRpc(r: Recurrence): RpcRecurrence {
  return {
    rrule: r.rrule,
    exdates: r.exdates.map(toRpcEventTime),
    rdates: r.rdates.map(toRpcEventTime),
  }
}

export function rpcToCalendarEvent(w: RpcCalendarEvent): CalendarEvent {
  const start = fromRpcEventTime(w.start)
  const end = fromRpcEventTime(w.end)
  return {
    id: w.id,
    recurringEventId: w.recurringEventId ?? null,
    summary: w.summary,
    description: w.description ?? null,
    location: w.location ?? null,
    url: w.url ?? null,
    start,
    end,
    dateInfo: computeEventDateInfo(start, end),
    status: w.status,
    availability: w.availability,
    recurrence: w.recurrence ? rpcToRecurrence(w.recurrence) : null,
    masterRecurrence: w.masterRecurrence ? rpcToRecurrence(w.masterRecurrence) : null,
    reminders: w.reminders,
    organizer: w.organizer ? normalizeAttendee(w.organizer) : null,
    attendees: w.attendees.map(normalizeAttendee),
    conference: rpcToConference(w.conference ?? null),
    calendarSlug: w.calendarSlug,
    color: w.color ?? null,
    updated: w.updated ?? null,
  }
}

/**
 * Convert a batch of RPC events, skipping any that fail to parse (e.g. a
 * non-IANA TZID like "GMT+0100" from an external sync) instead of rejecting
 * the whole load.
 */
export function rpcToCalendarEvents(rpcEvents: RpcCalendarEvent[]): CalendarEvent[] {
  const converted: CalendarEvent[] = []
  for (const rpcEvent of rpcEvents) {
    try {
      converted.push(rpcToCalendarEvent(rpcEvent))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`Skipping event "${rpcEvent.summary}" (${eventKey(rpcEvent)}): ${message}`)
    }
  }
  return converted
}
