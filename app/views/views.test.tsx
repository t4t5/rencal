import { expect, open, test } from "nsh/test"

// Keep the mock calendar's "Drinks at The Albion" in view, even outside November.
const now = new Date(2026, 10, 6, 10, 37)
const desktop = { width: 1400, height: 860, platform: "linux", clock: { time: now } } as const

const openView = async (view: string) => {
  const app = await open("../App.tsx", { ...desktop, storage: { calendarView: view } })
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
})

test("the week view shows today's week, with today marked by the current time", async () => {
  const app = await openView("week")
  await app.waitUntil(() => app.count("id:week-day") >= 7)
  expect(app.texts().join(" ").replace(/\s/g, "")).toContain("10:37")
})

test("the day view shows the active day alone, with a + to add a time zone", async () => {
  const app = await openView("day")
  await app.waitFor("12:00")
  expect(app.texts().join(" ").replace(/\s/g, "")).toContain("10:37")
  expect(app.count("id:week-time-zone")).toBe(1)
  expect(app.count("id:time-zone-add")).toBe(1)
})

test("with the sidebar hidden, the toolbar's + opens a new event on the selected day", async () => {
  // From the week view: the day view mounts before the week view's cleanup.
  const app = await openView("week")
  await app.waitFor("12:00")
  await app.press("text:WEEK")
  await app.press("Day")
  await app.wait(100)
  expect(app.count("id:toolbar-new-event")).toBe(0)
  await app.press("label:Hide sidebar")
  await app.waitFor("id:toolbar-new-event")
  await app.press("id:toolbar-new-event")
  await app.waitFor("ADD EVENT")
  expect(app.shows("label:Show sidebar")).toBe(true)
})

test("the year view shows twelve months and moves a year at a time", async () => {
  const app = await openView("year")
  const year = now.getFullYear()
  await app.waitFor(String(year))
  expect(app.shows("January")).toBe(true)
  expect(app.shows("December")).toBe(true)
  await app.press("id:year-next")
  await app.waitFor(String(year + 1))
  await app.press("id:year-previous")
  await app.waitFor(String(year))
})

// Fingers drag scroll views along their axis, so these go across the month's rows.
test("view: dragging an event across the month previews it, and Escape cancels", async () => {
  const app = await openView("month")
  await app.waitUntil(() => app.count("id:event:Drinks at The Albion") > 0)
  await app.dragAndHold("id:event:Drinks at The Albion", { x: 340 })
  await app.wait(50)
  expect(app.count("id:drag-float")).toBe(1)
  expect(app.count("id:drag-preview")).toBe(1)
  await app.keyboard.press("escape")
  await app.wait(50)
  expect(app.count("id:drag-float")).toBe(0)
  expect(app.count("id:drag-preview")).toBe(0)
  await app.drop()
  await app.wait(50)
  expect(app.count("id:drag-preview")).toBe(0)
})

test("view: dragging across empty days draws a selection, and the release opens the draft", async () => {
  const app = await openView("month")
  await app.waitUntil(() => app.count("id:day") > 0)
  await app.dragAndHold("id:day >> nth=21", { x: 300 })
  await app.wait(50)
  expect(app.count("id:create-selection")).toBeGreaterThan(0)
  await app.drop()
  await app.wait(100)
  expect(app.count("id:create-selection")).toBe(0)
  await app.waitFor("ADD EVENT")
})

test("view: the secondary button offers the event's actions, and creating on a day", async () => {
  const app = await openView("month")
  await app.waitUntil(() => app.count("id:event:Drinks at The Albion") > 0)
  await app.rightClick("id:event:Drinks at The Albion")
  expect(app.menu()?.map((item) => item.label)).toContain("Edit event")
  await app.closeMenu()
  await app.rightClick("id:day >> nth=21")
  expect(app.menu()?.map((item) => item.label)).toEqual(["Create event"])
  await app.chooseMenuItem("Create event")
  await app.waitFor("ADD EVENT")
})
