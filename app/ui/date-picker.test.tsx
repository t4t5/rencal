import { type App, expect, open, test } from "nsh/test"
import { Caldir, type UpdateEventInput } from "rencal/native"

import { formatMonth } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

const TITLE = "Datepicker lunch"

async function tap(app: App, selector: string) {
  await app.waitFor(selector)
  await app.press(selector)
}

// Reads the app's mock caldir: the event it makes is gone at its end.
test("picks a date from another month through the month select", async () => {
  // Closing the editor saves edits. Confirming a deletion must skip that save.
  let saved = false
  let deleted = false
  const app = await open("../App.tsx", {
    width: 1400,
    height: 900,
    clock: { time: new Date(2026, 10, 5, 10) },
    modules: {
      "rencal/native": {
        "Caldir.updateEvent": (input: UpdateEventInput) => {
          saved = true
          return Caldir.updateEvent(input)
        },
        "Caldir.deleteEvent": async (slug: string, id: string) => {
          await Caldir.deleteEvent(slug, id)
          deleted = true
        },
      },
    },
  })
  await tap(app, "id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  await app.type("id:compose-input", `${TITLE} tomorrow at 1pm`)
  await app.waitUntil(() => app.value("id:event-summary") === TITLE)
  await app.press("text:ADD EVENT")
  await app.waitFor("id:compose-event", { timeout: 3000 })
  await app.wait(500)

  const tomorrow = Temporal.PlainDate.from("2026-11-06")
  // The month select keeps the shown year.
  const target = tomorrow.with({ month: 2, day: 15 })

  await tap(app, `text:${TITLE}`)
  await tap(app, "label:Start date")
  await app.waitFor(`id:date-picker-${tomorrow.toString()}`)
  await tap(app, "label:Month")
  // The month list opens over the calendar, so its row is the month's last match.
  const month = `text:${formatMonth(target, "short")}`
  await app.waitFor(month)
  await app.press(`${month} >> nth=${app.count(month) - 1}`)
  await tap(app, `id:date-picker-${target.toString()}`)
  await app.waitUntil(() => app.count("text:Sun, 15 Feb") === 2)
  await app.waitUntil(() => app.count(`id:date-picker-${target.toString()}`) === 0)

  await tap(app, "label:More options")
  await tap(app, "text:Delete event")
  await app.waitFor("text:DELETE")
  await app.keyboard.press("escape")
  await app.waitUntil(() => app.count("text:DELETE") === 0)
  await app.waitUntil(() => app.count("text:Sun, 15 Feb") === 2)

  await tap(app, "label:More options")
  await tap(app, "text:Delete event")
  await tap(app, "text:DELETE")
  await app.waitUntil(() => app.count("label:More options") === 0)
  await app.waitUntil(() => deleted)
  expect(saved).toBe(false)
})
