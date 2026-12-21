import { expect, open, test } from "nsh/test"

import { type FirstDayOfWeek, formatShortDate, startOfWeek } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

/** Opens a draft's date picker; returns the app and how many texts the picker added. */
async function openPicker(firstDayOfWeek: FirstDayOfWeek, showWeekNumbers: boolean) {
  const app = await open("../../../App.tsx", {
    width: 1400,
    height: 900,
    modules: {
      "rencal/native": {
        "Config.getFirstDayOfWeek": async () => firstDayOfWeek,
        "Config.getShowWeekNumbers": async () => showWeekNumbers,
      },
    },
  })
  const tomorrow = Temporal.Now.plainDateISO().add({ days: 1 })
  await app.waitFor("id:compose-event")
  await app.press("id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  await app.type("id:compose-input", "Picker tomorrow at 1pm")
  await app.waitFor(`text:${formatShortDate(tomorrow)}`)
  await app.wait(500)

  const before = app.texts().length
  await app.press(`text:${formatShortDate(tomorrow)}`)
  await app.waitFor(`id:date-picker-${tomorrow.toString()}`)
  const shows = (day: Temporal.PlainDate) => app.count(`id:date-picker-${day.toString()}`) > 0
  return { shows, month: tomorrow.with({ day: 1 }), added: app.texts().length - before }
}

test("date picker: starts its weeks on the user's first day", async () => {
  for (const firstDay of ["monday", "sunday"] as const) {
    const { shows, month } = await openPicker(firstDay, false)
    const start = startOfWeek(month, firstDay)
    expect(shows(start)).toBe(true)
    expect(shows(start.subtract({ days: 1 }))).toBe(false)
  }
})

test("date picker: numbers its weeks when the user's settings do", async () => {
  const plain = await openPicker("monday", false)
  const numbered = await openPicker("monday", true)
  // One for each of its six rows.
  expect(numbered.added - plain.added).toBe(6)
})
