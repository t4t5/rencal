import type { Calendar } from "rencal/native"

import type { CalendarEvent, ResponseStatus } from "./cal-events"
import { coversFullDay, isAllDay } from "./event-time"

/**
 * Whether the event is drawn as a bar across days: all-day events, and timed
 * events covering at least one whole day. Shorter timed events crossing midnight,
 * like 23:00 to 01:00, stay at their times.
 */
export function isSpanning(event: CalendarEvent): boolean {
  if (isAllDay(event.start)) return true
  const { dateInfo } = event
  if (dateInfo.lastDay <= dateInfo.firstDay) return false
  // A whole day it covers, if any, is its first or second.
  return (
    coversFullDay(event.start, dateInfo, dateInfo.firstDay) ||
    coversFullDay(event.start, dateInfo, dateInfo.firstDay + 1)
  )
}

export function getUserResponseStatus(
  event: CalendarEvent,
  calendars: Calendar[],
): ResponseStatus | null {
  const calendar = calendars.find((c) => c.slug === event.calendarSlug)
  const email = calendar?.email?.toLowerCase()
  if (!email) return null

  const attendee = event.attendees.find((a) => a.email.toLowerCase() === email)
  return attendee?.responseStatus ?? null
}

export function isUserOrganizer(event: CalendarEvent, calendars: Calendar[]): boolean {
  if (!event.organizer) return true
  if (event.attendees.length === 0) return true
  const calendar = calendars.find((c) => c.slug === event.calendarSlug)
  const email = calendar?.email?.toLowerCase()
  if (!email) return true
  return event.organizer.email.toLowerCase() === email
}

export function isEventReadonly(event: CalendarEvent, calendars: Calendar[]): boolean {
  const calendar = calendars.find((c) => c.slug === event.calendarSlug)
  if (calendar?.readOnly) return true
  return !isUserOrganizer(event, calendars)
}
