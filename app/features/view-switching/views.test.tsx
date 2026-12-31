import { expect, open, test } from "nsh/test"

import { BUILTIN_VIEWS } from "@/views/manifest"

const openView = async (calendarView: string) => {
  const app = await open("../../App.tsx", {
    width: 1400,
    height: 860,
    platform: "linux",
    storage: { calendarView },
  })
  await app.waitFor("TODAY")
  return app
}

test("the view switcher lists the views and switches between them", async () => {
  const app = await openView("month")
  await app.press("text:MONTH")
  await app.waitFor("Week")
  expect(app.shows("Year")).toBe(true)
  await app.press("Week")
  await app.waitFor("12:00")
  expect(app.shows("23:00")).toBe(true)
  expect(app.storage().calendarView).toBe("week")
})

test("a saved view from a missing plugin falls back to the month view", async () => {
  const app = await openView("uninstalled-plugin/board")
  await app.waitUntil(() => app.count("id:day") > 0)
  expect(app.shows("text:MONTH")).toBe(true)
  expect(app.storage().calendarView).toBe("uninstalled-plugin/board")
})

test("view shortcuts switch and remember the selection", async () => {
  const app = await openView("month")
  for (const { shortcut, id, name } of BUILTIN_VIEWS) {
    if (!shortcut) continue
    await app.keyboard.press(shortcut)
    await app.waitFor("text:" + name.toUpperCase())
    expect(app.storage().calendarView).toBe(id)
  }
})
