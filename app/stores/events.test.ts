import { api } from "@/lib/api"
import { expect, it } from "@/lib/testing/vitest"

import { reloadCalendars } from "./calendar"
import {
  activeRange,
  eventLoadFailed,
  eventsSettled,
  extendActiveRange,
  reloadEvents,
} from "./events"

it("runtime: a failed agenda extension can be retried without blocking navigation", async () => {
  const calendars = api.calendars.list
  const events = api.events.list
  const error = new Error("Unable to read calendar")
  try {
    Object.assign(api.calendars, { list: async () => [{ slug: "work" }] })
    Object.assign(api.events, { list: async () => [] })
    await reloadCalendars()
    await reloadEvents()
    const before = activeRange()
    const extended = { ...before, end: before.end.add({ months: 1 }) }
    Object.assign(api.events, { list: () => Promise.reject(error) })
    const failure = await extendActiveRange(() => extended).catch((e: unknown) => e)
    expect(failure).toBe(error)
    await eventsSettled()
    expect(eventLoadFailed()).toBe(true)
    expect(activeRange().end.equals(before.end)).toBe(true)

    Object.assign(api.events, { list: async () => [] })
    await extendActiveRange(() => extended)
    expect(eventLoadFailed()).toBe(false)
    expect(activeRange().end.equals(extended.end)).toBe(true)
    await reloadEvents()
    await eventsSettled()
  } finally {
    Object.assign(api.calendars, { list: calendars })
    Object.assign(api.events, { list: events })
  }
})
