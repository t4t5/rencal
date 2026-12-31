import { describe, expect, test as it } from "nsh/test"

import { toViewerZonedDateTime, type EventTime } from "@/models/event-time"

import { parseEventText } from "./magic-parser"

const toWallclock = (et: EventTime) =>
  toViewerZonedDateTime(et).toPlainDateTime().toString({ smallestUnit: "minute" })

describe("parseEventText", () => {
  it("parses a multi-day range: 'Holiday from june 15 to june 18'", () => {
    const referenceDate = new Date(2026, 3, 20) // 2026-04-20
    const result = parseEventText("Holiday from june 15 to june 18", referenceDate)

    expect(result.summary).toBe("Holiday")
    expect(result.recurrence).toBeNull()
    expect(result.location).toBeNull()
    expect(result.chronoMatchText).toBe("june 15 to june 18")

    expect(result.start).not.toBeNull()
    expect(result.start?.kind).toBe("date")
    expect(result.start?.value.toString()).toBe("2026-06-15")

    // End is exclusive (iCal convention): June 18 inclusive → June 19
    expect(result.end).not.toBeNull()
    expect(result.end?.kind).toBe("date")
    expect(result.end?.value.toString()).toBe("2026-06-19")
  })

  const friday = new Date(2026, 0, 2, 18) // 2026-01-02 18:00
  const monday = new Date(2026, 0, 5, 8) // 2026-01-05 08:00

  for (const [text, referenceDate, start, end] of [
    ["lunch friday 1pm-2pm", friday, "2026-01-09T13:00", "2026-01-09T14:00"],
    ["lunch friday 1pm-2pm", monday, "2026-01-09T13:00", "2026-01-09T14:00"],
    ["lunch every friday 1pm-2pm", monday, "2026-01-09T13:00", "2026-01-09T14:00"],
    ["party friday 10pm-1am", monday, "2026-01-09T22:00", "2026-01-10T01:00"],
    // Naming the weekday twice still spans a week.
    ["trip friday 3pm to friday 1pm", monday, "2026-01-09T15:00", "2026-01-16T13:00"],
    ["trip this friday 3pm to friday 1pm", monday, "2026-01-09T15:00", "2026-01-16T13:00"],
    ["trip this weekend 9am to next weekend 5pm", monday, "2026-01-10T09:00", "2026-01-17T17:00"],
    ["trip in 4 days 9am to next friday 5pm", monday, "2026-01-09T09:00", "2026-01-16T17:00"],
  ] as const) {
    it(`parses "${text}" entered on ${referenceDate.toDateString()}`, () => {
      const result = parseEventText(text, referenceDate)

      expect(result.start && toWallclock(result.start)).toBe(start)
      expect(result.end && toWallclock(result.end)).toBe(end)
    })
  }
})
