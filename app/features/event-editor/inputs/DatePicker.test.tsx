import { expect, open, test } from "nsh/test"

import { type FirstDayOfWeek, startOfWeek } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

// January 2027 starts in ISO week 53 of 2026.
const january = Temporal.PlainDate.from("2027-01-01")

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
  await app.waitFor("label:Date")
  await app.press("label:Date")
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
