import { describe, expect, test as it } from "nsh/test"

import type { CalendarEvent } from "@/models/cal-events"
import {
  computeEventDateInfo,
  fromDate,
  getViewerTzid,
  setViewerTzid,
  toViewerZonedDateTime,
} from "@/models/event-time"
import { isSpanning } from "@/models/event-utils"
import { Temporal } from "@/platform/temporal"

import { getLastEventEndTime } from "./active-day-draft"

function eventBetween(startDate: Date, endDate: Date): CalendarEvent {
  const start = fromDate(startDate)
  const end = fromDate(endDate)
  return {
    id: "event",
    recurringEventId: null,
    summary: "Late event",
    description: null,
    location: null,
    url: null,
    start,
    end,
    status: "confirmed",
    availability: "busy",
    recurrence: null,
    masterRecurrence: null,
    reminders: [],
    organizer: null,
    attendees: [],
    conference: null,
    calendarSlug: "calendar",
    color: null,
    updated: null,
    dateInfo: computeEventDateInfo(start, end),
  }
}

describe("getLastEventEndTime", () => {
  it("falls back to 08:00 on the selected day when the last event ends at midnight", () => {
    const selectedDay = Temporal.PlainDate.from("2025-07-18")
    const event = eventBetween(new Date(2025, 6, 18, 22), new Date(2025, 6, 19, 0))

    const suggestedStart = getLastEventEndTime(selectedDay, [event])
    expect(suggestedStart).not.toBeNull()

    const wallclock = toViewerZonedDateTime(suggestedStart!)
    expect([
      wallclock.year,
      wallclock.month,
      wallclock.day,
      wallclock.hour,
      wallclock.minute,
    ]).toEqual([2025, 7, 18, 8, 0])
  })

  it("recognizes a timed event covering the spring-forward day as spanning", () => {
    const originalViewerTz = getViewerTzid()
    try {
      setViewerTzid("Europe/London")
      const overnight = eventBetween(new Date(2026, 2, 28, 22), new Date(2026, 2, 29, 2))
      const covering = eventBetween(new Date(2026, 2, 28, 22), new Date(2026, 2, 30, 2))
      expect(isSpanning(overnight)).toBe(false)
      expect(isSpanning(covering)).toBe(true)
    } finally {
      setViewerTzid(originalViewerTz)
    }
  })
})
