import type { CalendarEvent } from "@/models/cal-events"
import { computeEventDateInfo } from "@/models/event-time"

import type { DraftEvent } from "./draft"

// Saved events always have an id, so an empty one marks the draft.
const DRAFT_ID = ""

export function isDraftEvent(event: CalendarEvent): boolean {
  return event.id === DRAFT_ID
}

export function draftToCalendarEvent(draft: DraftEvent): CalendarEvent | null {
  if (draft.calendarId == null) return null
  return {
    id: DRAFT_ID,
    recurringEventId: null,
    summary: draft.summary,
    description: draft.description,
    location: draft.location,
    url: draft.url,
    start: draft.start,
    end: draft.end,
    dateInfo: computeEventDateInfo(draft.start, draft.end),
    status: "confirmed",
    availability: draft.availability,
    recurrence: draft.recurrence,
    masterRecurrence: null,
    reminders: [],
    organizer: null,
    attendees: draft.attendees,
    conference: draft.conference,
    calendarSlug: draft.calendarId,
    color: draft.color,
    updated: null,
  }
}
