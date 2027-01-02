import { expect, open, test } from "nsh/test"

// Keep the mock calendar's "Drinks at The Albion" in view, even outside November.
const now = new Date(2026, 10, 6, 10, 37)
const desktop = { width: 1400, height: 860, platform: "linux", clock: { time: now } } as const

const openView = async (view: string) => {
  const app = await open("../App.tsx", { ...desktop, storage: { calendarView: view } })
  await app.waitFor("TODAY")
  return app
}

function expectClockInGutter(app: Awaited<ReturnType<typeof openView>>) {
  const clock = app.layout("text:10:37")
  const gutter = app.layout("id:week-time-zone")
  if (!clock || !gutter) throw new Error("Missing current time or time gutter")
  expect(clock.clipped).toBe(false)
  expect(clock.x >= gutter.x && clock.x + clock.width <= gutter.x + gutter.width).toBe(true)
}

test("the week view shows today's week, with today marked by the current time", async () => {
  const app = await openView("week")
  await app.waitUntil(() => app.count("id:week-day") >= 7)
  expectClockInGutter(app)
})

test("the day view shows the active day alone, with a + to add a time zone", async () => {
  const app = await openView("day")
  await app.waitFor("12:00")
  expectClockInGutter(app)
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

test("view: the line between months steps around the 1st", async () => {
  const app = await openView("month")
  await app.waitUntil(() => app.count("id:month-divider-side") > 0)
  const all = (id: string) =>
    Array.from({ length: app.count(id) }, (_, nth) => app.layout(`${id} >> nth=${nth}`)!)
  const topmost = (id: string) => all(id).sort((a, b) => a.y - b.y)[0]!

  // November 2026 starts on the Sunday of the week at the top.
  const above = topmost("id:month-divider-above")
  const side = topmost("id:month-divider-side")
  const below = topmost("id:month-divider-below")
  const week = all("id:day")
    .filter((day) => day.y === above.y + 1)
    .sort((a, b) => a.x - b.x)
  const [monday, sunday] = [week[0]!, week[6]!]

  expect(above.x).toBe(sunday.x - 1)
  expect(above.x + above.width).toBe(sunday.x + sunday.width)
  expect(side.x).toBe(above.x)
  expect(side.y).toBe(above.y + above.height)
  expect(below.y).toBe(side.y + side.height)
  expect(below.x).toBe(monday.x)
  expect(below.x + below.width).toBe(side.x + side.width)
})

test("view: a opens the draft beside the selected month cell", async () => {
  const app = await openView("month")
  await app.waitFor("id:day")
  await app.keyboard.press("right")
  await app.keyboard.press("right")
  await app.keyboard.press("a")
  await app.waitFor("id:event-summary")
  await app.type("id:event-summary", "Sunday draft")
  await app.waitFor("id:event:Sunday draft")
  const bar = app.layout("id:event:Sunday draft")
  const title = app.layout("id:event-summary")
  if (!bar || !title) throw new Error("Missing draft bar or title")
  const gap = bar.x - (title.x + title.width)
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(60)
  expect(title.y).toBeGreaterThan(40)
})

test("view: a opens the draft beside its block in the week, as an event's popover", async () => {
  const app = await openView("week")
  await app.waitFor("12:00")
  await app.keyboard.press("a")
  await app.waitFor("id:event-summary")
  await app.type("id:event-summary", "Week draft")
  await app.waitFor("id:event:Week draft")
  const block = app.layout("id:event:Week draft")
  const popover = app.layout("id:event-popover")
  if (!block || !popover) throw new Error("Missing draft block or popover")
  // Beside the block, on whichever side has room.
  const gap = Math.max(popover.x - (block.x + block.width), block.x - (popover.x + popover.width))
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(20)
  // Centered on the block, as far as the window's 16pt margin lets it.
  const centered = block.y + block.height / 2 - popover.height / 2
  const fitted = Math.min(Math.max(centered, 16), desktop.height - 16 - popover.height)
  expect(Math.abs(popover.y - fitted)).toBeLessThan(2)
})

test("view: a double click on a draft too wide to go beside opens the popover at the click", async () => {
  const app = await openView("day")
  // The all-day bar shifts the grid down as events load. Wait for it before measuring.
  await app.waitFor("id:event:v2.4 release")
  const column = app.layout("id:week-day")
  if (!column) throw new Error("Missing day column")
  // Two presses in a row are a double click; well below the sticky header.
  const at = { x: 300, y: 600 - column.y }
  await app.press("id:week-day", { position: at })
  await app.press("id:week-day", { position: at })
  await app.waitFor("id:event-summary")
  await app.type("id:event-summary", "Clicked draft")
  await app.waitFor("id:event:Clicked draft")
  const block = app.layout("id:event:Clicked draft")
  const popover = app.layout("id:event-popover")
  if (!block || !popover) throw new Error("Missing draft block or popover")
  expect(Math.abs(popover.x - (column.x + at.x) - 8)).toBeLessThan(2)
  const centered = column.y + at.y - popover.height / 2
  const fitted = Math.min(Math.max(centered, 16), desktop.height - 16 - popover.height)
  expect(Math.abs(popover.y - fitted)).toBeLessThan(2)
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
