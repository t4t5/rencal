import { expect, open, test } from "nsh/test"
import type { UpdateEventInput } from "rencal/native"

import { type FirstDayOfWeek, startOfWeek } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

// January 2027 starts in ISO week 53 of 2026.
const january = Temporal.PlainDate.from("2027-01-01")

test("date picker: extends a timed event to tomorrow without changing either time", async () => {
  let saved: UpdateEventInput | undefined
  const app = await open("../../../App.tsx", {
    width: 1400,
    height: 900,
    clock: { time: new Date(2026, 10, 5, 10) },
    modules: {
      "rencal/native": {
        "Caldir.updateEvent": async (input: UpdateEventInput) => {
          saved = input
        },
      },
    },
  })
  await app.waitFor("text:Coffee with Jordan")
  await app.press("text:Coffee with Jordan")
  await app.waitFor("label:End date")
  expect(app.count("text:Thu, 5 Nov")).toBe(2)
  expect(app.viewStyle("label:Start date")?.opacity).toBe(1)
  expect(app.viewStyle("label:End date")?.opacity).toBeLessThan(1)
  const time = app.layout("label:End time")
  const date = app.layout("label:End date")
  if (!time || !date) throw new Error("Missing end time or date")
  expect(Math.abs(time.x - date.x)).toBeLessThan(2)
  expect(date.y).toBeGreaterThan(time.y)

  await app.press("label:End date")
  await app.waitFor("id:date-picker-2026-11-06")
  await app.press("id:date-picker-2026-11-06")
  await app.waitFor("text:Fri, 6 Nov")
  expect(app.viewStyle("label:End date")?.opacity).toBe(1)
  await app.keyboard.press("escape")
  await app.waitUntil(() => saved !== undefined)
  expect(saved).toMatchObject({
    start: { wallclock: "2026-11-05T16:00:00" },
    end: { wallclock: "2026-11-06T16:30:00" },
  })
})

async function openPicker(firstDayOfWeek: FirstDayOfWeek, showWeekNumbers: boolean) {
  const app = await open("../../../App.tsx", {
    width: 1400,
    height: 900,
    clock: { time: new Date(2027, 0, 1, 10) },
    modules: {
      "rencal/native": {
        "Config.getFirstDayOfWeek": async () => firstDayOfWeek,
        "Config.getShowWeekNumbers": async () => showWeekNumbers,
      },
    },
  })
  await app.waitFor("id:compose-event")
  await app.press("id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  await app.type("id:compose-input", "Picker")
  await app.waitFor("label:Start date")
  await app.press("label:Start date")
  await app.waitFor(`id:date-picker-${january.toString()}`)
  const shows = (day: Temporal.PlainDate) => app.shows(`id:date-picker-${day.toString()}`)
  return { shows, weekNumbers: app.texts("id:date-picker-week-number") }
}

test("date picker: starts its weeks on the user's first day", async () => {
  for (const firstDay of ["monday", "sunday"] as const) {
    const { shows } = await openPicker(firstDay, false)
    const start = startOfWeek(january, firstDay)
    expect(shows(start)).toBe(true)
    expect(shows(start.subtract({ days: 1 }))).toBe(false)
  }
})

test("date picker: numbers its weeks when the user's settings do", async () => {
  const plain = await openPicker("monday", false)
  expect(plain.weekNumbers).toEqual([])
  const numbered = await openPicker("monday", true)
  expect(numbered.weekNumbers).toEqual(["53", "1", "2", "3", "4", "5"])
})
